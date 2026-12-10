/* Accounts: signing up, logging in, profiles, and the staff tools for people (ban, roles, resets). */

import {
  DAY, HOUR, MINUTE, fail, readJson, readBytes, imageInfo, clean, oneLine, safeUrl, int,
  randomToken, sha256hex, iterations, hashPassword, checkPassword, tempPassword,
  ipHash, turnstileOn, passesTurnstile,
} from './lib.js';
import { recount } from './board.js';
import { remove as removeImages, dropUnused } from './images.js';
import { mailOn, checkEmail, sendLink, budget } from './email.js';

const SESSION_DAYS = 60;
const NAME_MIN = 3;
const NAME_MAX = 20;
const PASS_MIN = 8;
const PASS_MAX = 200;
const TITLE_MAX = 40;
const BIO_MAX = 800;
const FOREVER = 253402300799000; // 31 Dec 9999: a permanent ban

const SIGNUPS_PER_IP_PER_DAY = 3;
const SIGNUPS_PER_HOUR_ALL = 30;
const LOGIN_FAILS_PER_IP = 30;     // per 15 minutes
const LOGIN_FAILS_PER_NAME = 10;   // per 15 minutes
const LOGIN_WINDOW = 15 * MINUTE;
const AVATAR_MAX_BYTES = 100_000; // the page sends 256 × 256, usually 10–30 KB
const AVATAR_MAX_SIDE = 512;
const AVATARS_PER_HOUR = 10;

// Letters, numbers, spaces and _ . ! - (ASCII only, so nobody can pass as someone else with look-alike letters).
const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9 _.!-]*[A-Za-z0-9_.!-])?$/;
const RESERVED = new Set([
  'admin', 'administrator', 'mod', 'moderator', 'staff', 'hitclub', 'hitclub records', 'hitclubrecords',
  'hitclub forum', 'system', 'anonymous', 'deleted', 'guest', 'root', 'support', 'hq', 'official',
]);

export const isStaff = (u) => Boolean(u) && (u.role === 'mod' || u.role === 'admin');
export const isAdmin = (u) => Boolean(u) && u.role === 'admin';
export const isBanned = (u, now) => Boolean(u) && u.banned_until != null && u.banned_until > now;

// An uploaded picture (stored here) rather than a link to one elsewhere.
const isUpload = (url) => typeof url === 'string' && url.startsWith('/avatars/');
export const nameKey = (name) => String(name).trim().replace(/\s+/g, ' ').toLowerCase();

/* ---------------- who is asking ---------------- */

export async function sessionUser(c) {
  const auth = c.request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  if (token.length > 100) return null;
  const hash = await sha256hex(token);
  const user = await c.env.DB.prepare(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2'
  ).bind(hash, c.now).first();
  if (!user) return null;
  user.session_hash = hash;
  if (!user.last_seen_at || c.now - user.last_seen_at > 5 * MINUTE) {
    c.ctx.waitUntil(c.env.DB.prepare('UPDATE users SET last_seen_at = ?1 WHERE id = ?2').bind(c.now, user.id).run());
  }
  return user;
}

export function requireUser(c) {
  if (!c.user) fail(401, 'Log in first.', 'login');
  return c.user;
}

// Logged in, not banned, forum open.
export function requirePoster(c) {
  const user = requireUser(c);
  if (c.env.READ_ONLY === 'true') fail(403, 'The forum is read-only right now.');
  if (isBanned(user, c.now)) fail(403, 'You’re banned, so you can’t post.', 'banned');
  return user;
}

export function requireStaff(c) {
  const user = requirePoster(c);
  if (!isStaff(user)) fail(403, 'Only moderators can do that.');
  return user;
}

// What everyone may see about a person (next to their posts, on their profile).
export function publicUser(u, now) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    artist: Boolean(u.artist),
    title: u.title || null,
    avatar_url: u.avatar_url || null,
    post_count: u.post_count,
    created_at: u.created_at,
    banned: isBanned(u, now),
  };
}

// What people see about themselves.
export function selfUser(u, now) {
  if (!u) return null;
  return {
    ...publicUser(u, now),
    bio: u.bio || '',
    email: u.email || null,                 // only for resetting a password; nobody else sees it
    email_pending: u.email_pending || null, // waiting for its confirm link to be clicked
    banned_until: isBanned(u, now) ? u.banned_until : null,
    ban_reason: isBanned(u, now) ? u.ban_reason : null,
  };
}

/* ---------------- signing up and logging in ---------------- */

function checkName(value) {
  const name = oneLine(value);
  if (!name) fail(400, 'Pick a username.');
  if (name.length < NAME_MIN) fail(400, `Usernames need at least ${NAME_MIN} characters.`);
  if (name.length > NAME_MAX) fail(400, `Usernames can be ${NAME_MAX} characters at most.`);
  if (!NAME_RE.test(name)) fail(400, 'Usernames can use letters, numbers, spaces and _ . ! - (starting with a letter or number).');
  if (RESERVED.has(nameKey(name))) fail(400, 'That username is taken.');
  return name;
}

export function checkNewPassword(value, username) {
  if (typeof value !== 'string' || value.length < PASS_MIN) fail(400, `Passwords need at least ${PASS_MIN} characters.`);
  if (value.length > PASS_MAX) fail(400, 'That password is too long.');
  if (username && value.toLowerCase() === username.toLowerCase()) fail(400, 'Your password can’t be your username.');
  return value;
}

export async function newSession(c, userId) {
  const token = randomToken();
  const stmt = c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(await sha256hex(token), userId, c.now, c.now + SESSION_DAYS * DAY);
  return { token, stmt };
}

export async function register(c) {
  if (c.env.READ_ONLY === 'true') fail(403, 'Sign-ups are closed right now.');
  const data = await readJson(c.request);
  if (data.website) fail(400, 'Couldn’t sign you up.'); // trap field: only bots fill it in

  const ip = await ipHash(c.env, c.request);
  const seen = await c.env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM hits WHERE kind = 'register' AND key = ?1 AND at > ?2) AS mine,
      (SELECT COUNT(*) FROM hits WHERE kind = 'register' AND at > ?3) AS everyone`)
    .bind(ip, c.now - DAY, c.now - DAY / 24).first();
  if (seen.mine >= SIGNUPS_PER_IP_PER_DAY) fail(429, 'You’ve made a few accounts today already. Try again tomorrow.');
  if (seen.everyone >= SIGNUPS_PER_HOUR_ALL) fail(429, 'Lots of sign-ups right now. Try again in a bit.');

  if (turnstileOn(c.env) && !(await passesTurnstile(c.env, data.turnstile, c.request))) {
    fail(403, 'The bot check didn’t pass. Try again.');
  }

  const username = checkName(data.username);
  const password = checkNewPassword(data.password, username);
  // Optional: a confirm link goes to it, and once clicked it's there for password resets.
  const email = mailOn(c.env) && typeof data.email === 'string' && data.email.trim() ? checkEmail(data.email) : null;
  const key = nameKey(username);
  if (await c.env.DB.prepare('SELECT 1 FROM users WHERE username_key = ?1').bind(key).first()) {
    fail(409, 'That username is taken.');
  }

  const hash = await hashPassword(password, iterations(c.env));
  const token = randomToken();
  const tokenHash = await sha256hex(token);
  let rows;
  try {
    rows = await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users (username, username_key, pass_hash, created_at, last_seen_at, email_pending) VALUES (?1, ?2, ?3, ?4, ?4, ?5)')
        .bind(username, key, hash, c.now, email),
      c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, last_insert_rowid(), ?2, ?3)')
        .bind(tokenHash, c.now, c.now + SESSION_DAYS * DAY),
      c.env.DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('register', ?1, ?2)").bind(ip, c.now),
      c.env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1').bind(tokenHash),
    ]);
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) fail(409, 'That username is taken.');
    throw err;
  }
  const user = rows[3].results[0];
  // Sent in the background; if it can't go now, the account page has "Send again".
  if (email) {
    const b = await budget(c, user.id, ip);
    if (b.mine && b.here && b.everyone) await sendLink(c, user, 'confirm', email, ip, { wait: false });
  }
  return { status: 201, body: { token, me: selfUser(user, c.now) } };
}

export async function login(c) {
  const data = await readJson(c.request);
  const key = nameKey(typeof data.username === 'string' ? data.username : '');
  const password = typeof data.password === 'string' ? data.password : '';
  if (!key || !password) fail(400, 'Enter your username and password.');
  if (password.length > PASS_MAX || key.length > 60) fail(401, 'Wrong username or password.');

  const ip = await ipHash(c.env, c.request);
  const since = c.now - LOGIN_WINDOW;
  const tries = await c.env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM hits WHERE kind = 'login-ip' AND key = ?1 AND at > ?3) AS ip,
      (SELECT COUNT(*) FROM hits WHERE kind = 'login-user' AND key = ?2 AND at > ?3) AS name`)
    .bind(ip, key, since).first();
  if (tries.ip >= LOGIN_FAILS_PER_IP || tries.name >= LOGIN_FAILS_PER_NAME) {
    fail(429, 'Too many wrong tries. Wait 15 minutes and try again.');
  }

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE username_key = ?1').bind(key).first();
  let check = { ok: false, rounds: 0 };
  if (user) check = await checkPassword(password, user.pass_hash);
  else await hashPassword(password, iterations(c.env)); // same work either way, so timing doesn't reveal who exists

  if (!check.ok) {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('login-ip', ?1, ?2)").bind(ip, c.now),
      c.env.DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('login-user', ?1, ?2)").bind(key, c.now),
    ]);
    fail(401, 'Wrong username or password.');
  }

  const { token, stmt } = await newSession(c, user.id);
  const writes = [stmt, c.env.DB.prepare('UPDATE users SET last_seen_at = ?1 WHERE id = ?2').bind(c.now, user.id)];
  if (check.rounds !== iterations(c.env)) {
    writes.push(c.env.DB.prepare('UPDATE users SET pass_hash = ?1 WHERE id = ?2').bind(await hashPassword(password, iterations(c.env)), user.id));
  }
  await c.env.DB.batch(writes);
  return { token, me: selfUser(user, c.now) };
}

export async function logout(c) {
  if (c.user) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(c.user.session_hash).run();
  return { ok: true, me: null };
}

export async function logoutAll(c) {
  const user = requireUser(c);
  await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(user.id).run();
  return { ok: true, me: null };
}

/* ---------------- your own account ---------------- */

export async function getMe(c) {
  return { me: selfUser(c.user, c.now) };
}

export async function editMe(c) {
  const user = requirePoster(c);
  const data = await readJson(c.request);
  const next = { title: user.title, avatar_url: user.avatar_url, bio: user.bio };

  if ('title' in data) {
    const title = oneLine(data.title);
    if (title.length > TITLE_MAX) fail(400, `Your title can be ${TITLE_MAX} characters at most.`);
    next.title = title || null;
  }
  if ('avatar_url' in data) {
    const raw = typeof data.avatar_url === 'string' ? data.avatar_url.trim() : '';
    if (raw && raw === user.avatar_url) { /* unchanged, e.g. an uploaded picture's own address */ }
    else if (!raw) next.avatar_url = null;
    else {
      next.avatar_url = safeUrl(raw, { httpsOnly: true });
      if (!next.avatar_url) fail(400, 'The picture needs to be an https:// address.');
    }
  }
  if ('bio' in data) {
    const bio = clean(data.bio);
    if (bio.length > BIO_MAX) fail(400, `Your bio can be ${BIO_MAX} characters at most.`);
    if (bio.split('\n').length > 30) fail(400, 'Your bio has too many lines.');
    next.bio = bio || null;
  }

  const DB = c.env.DB;
  const [res] = await DB.batch([
    DB.prepare('UPDATE users SET title = ?1, avatar_url = ?2, bio = ?3 WHERE id = ?4 RETURNING *')
      .bind(next.title, next.avatar_url, next.bio, user.id),
    // A link replaced an uploaded picture: the file isn't needed any more.
    ...(isUpload(user.avatar_url) && next.avatar_url !== user.avatar_url
      ? [DB.prepare('DELETE FROM avatars WHERE user_id = ?1').bind(user.id)] : []),
  ]);
  return { me: selfUser(res.results[0], c.now) };
}

/* ---------------- profile pictures ---------------- */

// A picture from the account page, which has already cropped it square and shrunk it.
// Checked again here from its own bytes: JPEG or WebP, still, 512 × 512 at most.
export async function uploadAvatar(c) {
  const user = requirePoster(c);
  const bytes = await readBytes(c.request, AVATAR_MAX_BYTES);
  const info = imageInfo(bytes);
  if (!info || info.type === 'image/gif') fail(415, 'That picture couldn’t be used. Try a JPEG or PNG.');
  if (info.animated) fail(415, 'Moving pictures can’t be profile pictures.');
  if (!info.width || !info.height || info.width > AVATAR_MAX_SIDE || info.height > AVATAR_MAX_SIDE) {
    fail(400, `Pictures can be ${AVATAR_MAX_SIDE} × ${AVATAR_MAX_SIDE} pixels at most.`);
  }
  const DB = c.env.DB;
  const recent = await DB.prepare("SELECT COUNT(*) AS n FROM hits WHERE kind = 'avatar' AND key = ?1 AND at > ?2")
    .bind(String(user.id), c.now - HOUR).first();
  if (recent.n >= AVATARS_PER_HOUR) fail(429, 'You’ve changed your picture a lot this hour. Try again later.');

  const path = `/avatars/${user.id}/${c.now.toString(36)}`;
  const [, res] = await DB.batch([
    DB.prepare(`INSERT INTO avatars (user_id, type, data, created_at) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT (user_id) DO UPDATE SET type = excluded.type, data = excluded.data, created_at = excluded.created_at`)
      .bind(user.id, info.type, bytes.buffer, c.now),
    DB.prepare('UPDATE users SET avatar_url = ?1 WHERE id = ?2 RETURNING *').bind(path, user.id),
    DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('avatar', ?1, ?2)").bind(String(user.id), c.now),
  ]);
  return { me: selfUser(res.results[0], c.now) };
}

// The picture itself. Its address changes with every upload, so browsers may keep it for good.
export async function serveAvatar(c) {
  const row = await c.env.DB.prepare('SELECT type, data, created_at FROM avatars WHERE user_id = ?1')
    .bind(int(c.params[0], 0)).first();
  if (!row) {
    return new Response('Not found.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  const current = row.created_at.toString(36) === c.params[1];
  return new Response(new Uint8Array(row.data), {
    headers: {
      'Content-Type': row.type,
      'Cache-Control': current ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

// Your own picture, uploaded or linked.
export async function removeAvatar(c) {
  const user = requireUser(c);
  const DB = c.env.DB;
  const [, res] = await DB.batch([
    DB.prepare('DELETE FROM avatars WHERE user_id = ?1').bind(user.id),
    DB.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?1 RETURNING *').bind(user.id),
  ]);
  return { me: selfUser(res.results[0], c.now) };
}

export async function changePassword(c) {
  const user = requireUser(c);
  const data = await readJson(c.request);
  const current = typeof data.current === 'string' ? data.current : '';
  if (!(await checkPassword(current, user.pass_hash)).ok) fail(400, 'Your current password is wrong.');
  const password = checkNewPassword(data.password, user.username);
  const hash = await hashPassword(password, iterations(c.env));
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET pass_hash = ?1 WHERE id = ?2').bind(hash, user.id),
    // Log out everywhere else, and a reset link already sent stops working.
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND token_hash != ?2').bind(user.id, user.session_hash),
    c.env.DB.prepare("DELETE FROM email_links WHERE user_id = ?1 AND kind = 'reset'").bind(user.id),
  ]);
  return { ok: true };
}

/* ---------------- profiles ---------------- */

export async function profile(c) {
  let name;
  try { name = decodeURIComponent(c.params[0]); } catch { fail(404, 'No one by that name.'); }
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE username_key = ?1').bind(nameKey(name)).first();
  if (!u) fail(404, 'No one by that name.');

  const [threads, recent] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM threads WHERE user_id = ?1').bind(u.id),
    c.env.DB.prepare(`SELECT p.id, substr(p.body, 1, 400) AS body, p.created_at, t.id AS thread_id, t.title AS thread_title
        FROM posts p JOIN threads t ON t.id = p.thread_id
        WHERE p.user_id = ?1 ORDER BY p.created_at DESC LIMIT 10`).bind(u.id),
  ]);

  const out = {
    user: { ...publicUser(u, c.now), bio: u.bio || '', last_seen_at: u.last_seen_at, thread_count: threads.results[0].n },
    recent: recent.results,
  };
  if (isStaff(c.user)) {
    out.user.banned_until = isBanned(u, c.now) ? u.banned_until : null;
    out.user.ban_reason = isBanned(u, c.now) ? u.ban_reason : null;
  }
  return out;
}

/* ---------------- staff tools for people ---------------- */

async function target(c) {
  const id = int(c.params[0], 0);
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(id).first();
  if (!u) fail(404, 'No one by that name.');
  return u;
}

// Moderators can act on members; admins on members and moderators. Nobody acts on admins or themselves here.
function mayModerate(actor, u) {
  if (actor.id === u.id) fail(400, 'You can’t do that to yourself.');
  if (u.role === 'admin') fail(403, 'Admins can’t be banned or cleaned out.');
  if (u.role === 'mod' && !isAdmin(actor)) fail(403, 'Only admins can do that to a moderator.');
}

export async function ban(c) {
  const actor = requireStaff(c);
  const u = await target(c);
  mayModerate(actor, u);
  const data = await readJson(c.request);
  let until = FOREVER;
  if (data.days != null) {
    const days = int(data.days, 0);
    if (days < 1 || days > 3650) fail(400, 'Ban for 1 to 3650 days, or for good.');
    until = c.now + days * DAY;
  }
  const reason = oneLine(data.reason || '').slice(0, 200) || null;
  await c.env.DB.prepare('UPDATE users SET banned_until = ?1, ban_reason = ?2 WHERE id = ?3').bind(until, reason, u.id).run();
  return { ok: true, banned_until: until };
}

// A picture that breaks the rules.
export async function clearAvatar(c) {
  const actor = requireStaff(c);
  const u = await target(c);
  mayModerate(actor, u);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM avatars WHERE user_id = ?1').bind(u.id),
    c.env.DB.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?1').bind(u.id),
  ]);
  return { ok: true };
}

export async function unban(c) {
  requireStaff(c);
  const u = await target(c);
  await c.env.DB.prepare('UPDATE users SET banned_until = NULL, ban_reason = NULL WHERE id = ?1').bind(u.id).run();
  return { ok: true };
}

// Admins only: role and the Artist badge.
export async function editUser(c) {
  const actor = requirePoster(c);
  if (!isAdmin(actor)) fail(403, 'Only admins can do that.');
  const u = await target(c);
  const data = await readJson(c.request);
  let role = u.role;
  let artist = u.artist;
  if ('role' in data) {
    if (!['member', 'mod', 'admin'].includes(data.role)) fail(400, 'That role doesn’t exist.');
    if (u.id === actor.id && data.role !== u.role) fail(400, 'You can’t change your own role.');
    role = data.role;
  }
  if ('artist' in data) artist = data.artist ? 1 : 0;
  const row = await c.env.DB.prepare('UPDATE users SET role = ?1, artist = ?2 WHERE id = ?3 RETURNING *').bind(role, artist, u.id).first();
  return { user: publicUser(row, c.now) };
}

// Admins only: a forgotten password. Makes a temporary one to pass on; the person changes it under Account.
export async function resetPassword(c) {
  const actor = requirePoster(c);
  if (!isAdmin(actor)) fail(403, 'Only admins can do that.');
  const u = await target(c);
  if (u.id === actor.id) fail(400, 'Change your own password under Account.');
  const password = tempPassword();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET pass_hash = ?1 WHERE id = ?2').bind(await hashPassword(password, iterations(c.env)), u.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(u.id),
    c.env.DB.prepare("DELETE FROM email_links WHERE user_id = ?1 AND kind = 'reset'").bind(u.id),
  ]);
  return { password };
}

// Spam clean-up: deletes every thread someone started, every post they wrote, their profile picture
// and every picture they uploaded.
export async function purge(c) {
  const actor = requireStaff(c);
  const u = await target(c);
  mayModerate(actor, u);
  const DB = c.env.DB;
  // Every post that goes: their own, and every reply in threads they started.
  const doomed = 'SELECT id FROM posts WHERE user_id = ?1 OR thread_id IN (SELECT id FROM threads WHERE user_id = ?1)';
  const [own, others, people, shown, uploaded] = await DB.batch([
    DB.prepare('SELECT id, section_id FROM threads WHERE user_id = ?1').bind(u.id),
    DB.prepare(`SELECT DISTINCT p.thread_id, t.section_id FROM posts p JOIN threads t ON t.id = p.thread_id
        WHERE p.user_id = ?1 AND t.user_id != ?1`).bind(u.id),
    DB.prepare(`SELECT DISTINCT p.user_id FROM posts p JOIN threads t ON t.id = p.thread_id WHERE t.user_id = ?1`).bind(u.id),
    DB.prepare(`SELECT DISTINCT image_id FROM post_images WHERE post_id IN (${doomed})`).bind(u.id),
    DB.prepare('SELECT id FROM images WHERE user_id = ?1').bind(u.id),
  ]);
  const ownIds = own.results.map((r) => r.id);
  const sections = [...new Set([...own.results, ...others.results].map((r) => r.section_id))];
  const users = [...new Set([u.id, ...people.results.map((r) => r.user_id)])];
  const ids = JSON.stringify(ownIds);
  const [, , , gone] = await DB.batch([
    DB.prepare(`DELETE FROM post_images WHERE post_id IN (${doomed})`).bind(u.id),
    DB.prepare('DELETE FROM posts WHERE thread_id IN (SELECT value FROM json_each(?1))').bind(ids),
    DB.prepare('DELETE FROM threads WHERE user_id = ?1').bind(u.id),
    DB.prepare('DELETE FROM posts WHERE user_id = ?1').bind(u.id),
    ...recount(DB, { threads: others.results.map((r) => r.thread_id), sections, users }),
    DB.prepare('DELETE FROM avatars WHERE user_id = ?1').bind(u.id),
    DB.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?1').bind(u.id),
  ]);
  // Every picture they uploaded goes, even where someone quoted it; others' pictures only if nothing shows them now.
  const theirs = uploaded.results.map((r) => r.id);
  const pictures = await removeImages(c.env, theirs);
  await dropUnused(c.env, shown.results.map((r) => r.image_id).filter((id) => !theirs.includes(id)));
  return { ok: true, threads_deleted: ownIds.length, replies_deleted: gone.meta.changes, pictures_deleted: pictures };
}
