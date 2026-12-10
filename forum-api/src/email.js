/* Email: an optional address on your account, confirmed by a link, and resetting a forgotten
   password with a link sent to it. Emails go out through Resend (resend.com). */

import {
  DAY, HOUR, MINUTE, fail, readJson, randomToken, sha256hex, ipHash,
  iterations, hashPassword, checkPassword, turnstileOn, passesTurnstile,
} from './lib.js';
import { requireUser, selfUser, nameKey, checkNewPassword, newSession } from './accounts.js';

const CONFIRM_HOURS = 24;
const RESET_MINUTES = 60;
const EMAIL_MAX = 254;
const MAILS_PER_PERSON_PER_HOUR = 3;
const MAILS_PER_IP_PER_HOUR = 10;
const MAILS_PER_DAY_ALL = 90;        // Resend's free plan sends 100 a day
const FORGOT_PER_IP_PER_HOUR = 10;   // "Forgot your password?" asks, sent or not

// Letters, numbers and the usual symbols before the @; a dotted domain after it.
const EMAIL_RE = /^[^\s@"<>(),;:\\[\]]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

// On once the Resend key (a secret), the From address and the forum's address are all set.
export const mailOn = (env) => Boolean(env.RESEND_API_KEY && env.MAIL_FROM && env.SITE_URL);

export function checkEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!email) fail(400, 'Enter your email address.');
  if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) fail(400, 'That doesn’t look like an email address.');
  return email;
}

/* ---------------- sending ---------------- */

export async function sendMail(env, { to, subject, text, html }) {
  const base = (env.MAIL_API || 'https://api.resend.com').replace(/\/+$/, ''); // MAIL_API: a stand-in, for testing
  const res = await fetch(base + '/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'User-Agent': 'hitclub-forum', // Resend turns away requests without one
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [to],
      subject,
      text,
      html,
      ...(env.MAIL_REPLY_TO ? { reply_to: env.MAIL_REPLY_TO } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function letter({ subject, intro, button, link, outro }) {
  const text = `${intro}\n\n${button}:\n${link}\n\n${outro}\n\nHitclub Forum · hitclubrecords.com/forum\n`;
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f2f2f2;font:15px/1.5 Arial,Helvetica,sans-serif;color:#111">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #ddd;padding:24px">
<p style="margin:0 0 18px">${esc(intro)}</p>
<p style="margin:0 0 18px"><a href="${esc(link)}" style="display:inline-block;background:#c8242b;color:#fff;font-weight:bold;text-decoration:none;padding:10px 18px">${esc(button)}</a></p>
<p style="margin:0 0 18px;font-size:13px;color:#555">Or copy this into your browser:<br><span style="word-break:break-all">${esc(link)}</span></p>
<p style="margin:0;font-size:13px;color:#555">${esc(outro)}</p>
</div>
<p style="max-width:520px;margin:12px auto 0;font-size:12px;color:#888">Hitclub Forum · hitclubrecords.com/forum</p>
</body></html>`;
  return { subject, text, html };
}

const LETTERS = {
  confirm: (name, link) => letter({
    subject: 'Confirm your email for the Hitclub Forum',
    intro: `Click below to confirm this address for “${name}” on the Hitclub Forum. Then you can use it to reset your password if you ever forget it.`,
    button: 'Confirm email',
    link,
    outro: `The link works for ${CONFIRM_HOURS} hours. Didn’t ask for this? Ignore this email and the address won’t be used.`,
  }),
  reset: (name, link) => letter({
    subject: 'Reset your Hitclub Forum password',
    intro: `Someone (hopefully you) asked to reset the password for “${name}” on the Hitclub Forum.`,
    button: 'Choose a new password',
    link,
    outro: 'The link works once, for an hour. Didn’t ask for this? Ignore this email: your password stays as it is.',
  }),
};

// How many emails went out lately: a few an hour per person and per connection, and under
// Resend's free 100 a day for the whole forum.
export async function budget(c, userId, ip) {
  const r = await c.env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM hits WHERE kind = 'mail-user' AND key = ?1 AND at > ?3) AS mine,
      (SELECT COUNT(*) FROM hits WHERE kind = 'mail-ip' AND key = ?2 AND at > ?3) AS here,
      (SELECT COUNT(*) FROM hits WHERE kind = 'mail' AND key = '' AND at > ?4) AS everyone`)
    .bind(String(userId), ip, c.now - HOUR, c.now - DAY).first();
  return {
    mine: r.mine < MAILS_PER_PERSON_PER_HOUR,
    here: r.here < MAILS_PER_IP_PER_HOUR,
    everyone: r.everyone < MAILS_PER_DAY_ALL,
  };
}

const TOO_MANY_TODAY = 'The forum has sent a lot of email today. Try again tomorrow.';

function needBudget(b) {
  if (!b.everyone) fail(429, TOO_MANY_TODAY);
  if (!b.mine || !b.here) fail(429, 'That’s a few emails in the last hour. Wait a bit and try again.');
}

// Makes a link (only the newest of each kind works) and emails it. `wait`: report a failed send
// to the person; otherwise it goes out in the background.
export async function sendLink(c, user, kind, email, ip, { wait, also = [] }) {
  const DB = c.env.DB;
  const token = randomToken();
  const ttl = kind === 'reset' ? RESET_MINUTES * MINUTE : CONFIRM_HOURS * HOUR;
  await DB.batch([
    ...also,
    DB.prepare('DELETE FROM email_links WHERE user_id = ?1 AND kind = ?2').bind(user.id, kind),
    DB.prepare('INSERT INTO email_links (token_hash, user_id, kind, email, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(await sha256hex(token), user.id, kind, email, c.now, c.now + ttl),
    DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('mail-user', ?1, ?3), ('mail-ip', ?2, ?3), ('mail', '', ?3)")
      .bind(String(user.id), ip, c.now),
  ]);
  // The token goes after the #, so it never reaches a server log or another site.
  const link = new URL(c.env.SITE_URL);
  link.search = '?' + kind;
  link.hash = token;
  const sending = sendMail(c.env, { to: email, ...LETTERS[kind](user.username, link.href) });
  if (!wait) {
    c.ctx.waitUntil(sending.catch((err) => console.error('email not sent', err)));
    return;
  }
  try { await sending; } catch (err) {
    console.error('email not sent', err);
    fail(502, 'Couldn’t send the email just now. Try again in a bit.');
  }
}

/* ---------------- your address ---------------- */

// Add or change your email. It's kept once you click the link sent to it.
export async function setEmail(c) {
  const user = requireUser(c);
  if (!mailOn(c.env)) fail(503, 'Email isn’t set up on the forum yet.');
  const data = await readJson(c.request);
  const email = checkEmail(data.email);
  const password = typeof data.password === 'string' ? data.password : '';
  if (!(await checkPassword(password, user.pass_hash)).ok) fail(400, 'Your password is wrong.');
  if (email === user.email) fail(400, 'That’s already your email.');
  const ip = await ipHash(c.env, c.request);
  needBudget(await budget(c, user.id, ip));
  const DB = c.env.DB;
  await sendLink(c, user, 'confirm', email, ip, {
    wait: true,
    also: [DB.prepare('UPDATE users SET email_pending = ?1 WHERE id = ?2').bind(email, user.id)],
  });
  return { me: selfUser({ ...user, email_pending: email }, c.now) };
}

export async function resendConfirm(c) {
  const user = requireUser(c);
  if (!mailOn(c.env)) fail(503, 'Email isn’t set up on the forum yet.');
  if (!user.email_pending) fail(400, 'There’s no email waiting to be confirmed.');
  const ip = await ipHash(c.env, c.request);
  needBudget(await budget(c, user.id, ip));
  await sendLink(c, user, 'confirm', user.email_pending, ip, { wait: true });
  return { ok: true };
}

// Takes your email off (and one waiting to be confirmed), and stops any links already sent.
export async function removeEmail(c) {
  const user = requireUser(c);
  const DB = c.env.DB;
  const [res] = await DB.batch([
    DB.prepare('UPDATE users SET email = NULL, email_pending = NULL WHERE id = ?1 RETURNING *').bind(user.id),
    DB.prepare('DELETE FROM email_links WHERE user_id = ?1').bind(user.id),
  ]);
  return { me: selfUser(res.results[0], c.now) };
}

/* ---------------- the links ---------------- */

async function openLink(c, kind) {
  const data = await readJson(c.request);
  const token = typeof data.token === 'string' ? data.token.trim() : '';
  const link = token && token.length <= 100
    ? await c.env.DB.prepare('SELECT * FROM email_links WHERE token_hash = ?1 AND kind = ?2 AND expires_at > ?3')
      .bind(await sha256hex(token), kind, c.now).first()
    : null;
  if (!link) {
    fail(400, kind === 'reset'
      ? 'That link has expired or was already used. Ask for a new one.'
      : 'That link has expired or was already used. Send a new one from your account page.', 'link');
  }
  return { data, link };
}

// The link in a "Confirm your email" message. Works without logging in.
export async function confirmEmail(c) {
  const { link } = await openLink(c, 'confirm');
  const DB = c.env.DB;
  const taken = () => fail(409, 'That email is already on another account. Take it off that one first.');
  const other = await DB.prepare('SELECT username FROM users WHERE email = ?1 AND id != ?2').bind(link.email, link.user_id).first();
  if (other) {
    // Whoever clicked owns the address, so they may know which account has it.
    fail(409, `That email is already on the account “${other.username}”. Take it off that one first.`);
  }
  let res;
  try {
    [res] = await DB.batch([
      DB.prepare('UPDATE users SET email = ?1, email_pending = NULL WHERE id = ?2 RETURNING *').bind(link.email, link.user_id),
      // Every other link stops working, a reset sent to the old address too.
      DB.prepare('DELETE FROM email_links WHERE user_id = ?1').bind(link.user_id),
    ]);
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) taken();
    throw err;
  }
  const u = res.results[0];
  const out = { email: u.email, username: u.username };
  if (c.user && c.user.id === u.id) out.me = selfUser(u, c.now);
  return out;
}

// "Forgot your password?": takes a username or an email. The answer is the same whether or not
// the account exists or has an email on it, so nobody can use this to find out.
export async function forgotPassword(c) {
  if (!mailOn(c.env)) fail(503, 'Resetting passwords by email isn’t set up on the forum yet.');
  const DB = c.env.DB;
  const data = await readJson(c.request);
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) fail(400, 'Enter your username or email.');
  if (name.length > EMAIL_MAX) fail(400, 'That’s too long for a username or email.');

  const ip = await ipHash(c.env, c.request);
  const seen = await DB.prepare(`SELECT
      (SELECT COUNT(*) FROM hits WHERE kind = 'forgot' AND key = ?1 AND at > ?2) AS here,
      (SELECT COUNT(*) FROM hits WHERE kind = 'mail' AND key = '' AND at > ?3) AS everyone`)
    .bind(ip, c.now - HOUR, c.now - DAY).first();
  if (seen.here >= FORGOT_PER_IP_PER_HOUR) fail(429, 'You’ve asked a few times already. Wait an hour and try again.');
  if (seen.everyone >= MAILS_PER_DAY_ALL) fail(429, TOO_MANY_TODAY);
  if (turnstileOn(c.env) && !(await passesTurnstile(c.env, data.turnstile, c.request))) {
    fail(403, 'The bot check didn’t pass. Try again.');
  }
  await DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('forgot', ?1, ?2)").bind(ip, c.now).run();

  const user = name.includes('@')
    ? await DB.prepare('SELECT * FROM users WHERE email = ?1').bind(name.toLowerCase()).first()
    : await DB.prepare('SELECT * FROM users WHERE username_key = ?1').bind(nameKey(name)).first();
  if (user && user.email && (await budget(c, user.id, ip)).mine) {
    await sendLink(c, user, 'reset', user.email, ip, { wait: false });
  }
  return { ok: true };
}

// The link in a "Reset your password" message: sets the new password, logs out every other
// device, and logs in here.
export async function resetWithLink(c) {
  const { data, link } = await openLink(c, 'reset');
  const DB = c.env.DB;
  const user = await DB.prepare('SELECT * FROM users WHERE id = ?1').bind(link.user_id).first();
  if (!user || user.email !== link.email) fail(400, 'That link has expired or was already used. Ask for a new one.', 'link');
  const password = checkNewPassword(data.password, user.username);
  const hash = await hashPassword(password, iterations(c.env));
  const { token, stmt } = await newSession(c, user.id);
  const rows = await DB.batch([
    DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(user.id),
    DB.prepare("DELETE FROM email_links WHERE user_id = ?1 AND kind = 'reset'").bind(user.id),
    DB.prepare("DELETE FROM hits WHERE kind = 'login-user' AND key = ?1").bind(user.username_key),
    DB.prepare('UPDATE users SET pass_hash = ?1, last_seen_at = ?2 WHERE id = ?3 RETURNING *').bind(hash, c.now, user.id),
    stmt,
  ]);
  return { token, me: selfUser(rows[3].results[0], c.now) };
}
