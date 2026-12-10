/* The forum itself: sections, threads and posts. */

import { HOUR, fail, readJson, clean, oneLine, int } from './lib.js';
import { requirePoster, requireUser, isStaff, publicUser } from './accounts.js';
import { imagesIn, linkImages, imagesOfPosts, dropUnused } from './images.js';

export const THREADS_PER_PAGE = 25;
export const POSTS_PER_PAGE = 20;

const TITLE_MIN = 3;
const TITLE_MAX = 100;
const BLURB_MAX = 140;
const BODY_MAX = 10_000;
const BODY_LINES = 300;

const POST_GAP_MS = 10_000;       // one post every 10 seconds per person
const POSTS_PER_HOUR = 40;        // per person (staff aren't limited)
const THREADS_PER_HOUR = 6;       // per person
const POSTS_PER_HOUR_ALL = 600;   // the whole forum: a brake on floods

// The person columns that come with every post, prefixed u_ so they don't clash.
const USER_COLS = `u.id AS u_id, u.username AS u_username, u.role AS u_role, u.artist AS u_artist, u.title AS u_title,
  u.avatar_url AS u_avatar_url, u.post_count AS u_post_count, u.created_at AS u_created_at, u.banned_until AS u_banned_until`;

function userFrom(row, prefix, now) {
  if (row[prefix + 'id'] == null) return null;
  const u = {};
  for (const key of Object.keys(row)) {
    if (key.startsWith(prefix)) { u[key.slice(prefix.length)] = row[key]; delete row[key]; }
  }
  return publicUser(u, now);
}

const tagsQuery = (DB) => DB.prepare('SELECT id, slug, label, color FROM tags ORDER BY position, id');

/* ---------------- reading ---------------- */

export async function index(c) {
  const DB = c.env.DB;
  const [sections, tags, members, newest] = await DB.batch([
    DB.prepare(`SELECT s.id, s.slug, s.category, s.name, s.description, s.staff_only, s.thread_count, s.post_count,
        t.id AS last_thread_id, t.title AS last_title, t.last_post_id, t.last_post_at,
        u.username AS last_username, u.avatar_url AS last_avatar_url
      FROM sections s
      LEFT JOIN threads t ON t.id = (SELECT id FROM threads WHERE section_id = s.id ORDER BY last_post_at DESC LIMIT 1)
      LEFT JOIN users u ON u.id = t.last_user_id
      ORDER BY s.position, s.id`),
    tagsQuery(DB),
    DB.prepare('SELECT COUNT(*) AS n FROM users'),
    DB.prepare('SELECT username FROM users ORDER BY id DESC LIMIT 1'),
  ]);
  const list = sections.results;
  return {
    sections: list,
    tags: tags.results,
    stats: {
      threads: list.reduce((n, s) => n + s.thread_count, 0),
      posts: list.reduce((n, s) => n + s.post_count, 0),
      members: members.results[0].n,
      newest: newest.results[0]?.username || null,
    },
  };
}

export async function section(c) {
  const DB = c.env.DB;
  const [secRows, tagRows] = await DB.batch([
    DB.prepare('SELECT id, slug, category, name, description, staff_only, thread_count, post_count FROM sections WHERE slug = ?1')
      .bind(c.params[0]),
    tagsQuery(DB),
  ]);
  const sec = secRows.results[0];
  if (!sec) fail(404, 'That section doesn’t exist.');
  const tags = tagRows.results;
  const out = { section: sec, tags };
  if (c.url.searchParams.has('head')) return out; // the new-thread page only needs the section

  const tagSlug = c.url.searchParams.get('tag');
  const tag = tagSlug ? tags.find((t) => t.slug === tagSlug) : null;
  const total = tag
    ? await DB.prepare('SELECT COUNT(*) AS n FROM threads WHERE section_id = ?1 AND tag_id = ?2').bind(sec.id, tag.id).first('n')
    : sec.thread_count;
  const pages = Math.max(1, Math.ceil(total / THREADS_PER_PAGE));
  const page = Math.min(Math.max(1, int(c.url.searchParams.get('page'), 1)), pages);

  const { results } = await DB.prepare(`SELECT t.id, t.title, t.blurb, t.tag_id, t.created_at, t.pinned, t.locked,
        t.post_count, t.view_count, t.last_post_id, t.last_post_at,
        a.id AS a_id, a.username AS a_username, a.avatar_url AS a_avatar_url,
        l.id AS l_id, l.username AS l_username, l.avatar_url AS l_avatar_url
      FROM threads t JOIN users a ON a.id = t.user_id LEFT JOIN users l ON l.id = t.last_user_id
      WHERE t.section_id = ?1 ${tag ? 'AND t.tag_id = ?4' : ''}
      ORDER BY t.pinned DESC, t.last_post_at DESC LIMIT ?2 OFFSET ?3`)
    .bind(sec.id, THREADS_PER_PAGE, (page - 1) * THREADS_PER_PAGE, ...(tag ? [tag.id] : [])).all();

  const threads = results.map((t) => {
    const pick = (p) => (t[p + 'id'] == null ? null : { id: t[p + 'id'], username: t[p + 'username'], avatar_url: t[p + 'avatar_url'] });
    const row = { ...t, author: pick('a_'), last_user: pick('l_') };
    for (const k of Object.keys(row)) if (/^[al]_/.test(k)) delete row[k];
    return row;
  });

  return { ...out, tag: tag ? tag.slug : null, threads, page, pages, total, per_page: THREADS_PER_PAGE };
}

export async function thread(c) {
  const DB = c.env.DB;
  const id = int(c.params[0], 0);
  const t = await DB.prepare(`SELECT t.id, t.title, t.blurb, t.tag_id, t.created_at, t.pinned, t.locked, t.post_count,
        t.view_count, t.user_id, a.username AS author,
        s.slug AS section_slug, s.name AS section_name, s.category AS section_category
      FROM threads t JOIN sections s ON s.id = t.section_id JOIN users a ON a.id = t.user_id
      WHERE t.id = ?1`).bind(id).first();
  if (!t) fail(404, 'That thread doesn’t exist. It may have been deleted.');

  const pages = Math.max(1, Math.ceil(t.post_count / POSTS_PER_PAGE));
  const asked = c.url.searchParams.get('page');
  const page = asked === 'last' ? pages : Math.min(Math.max(1, int(asked, 1)), pages);

  const reads = [
    DB.prepare(`SELECT p.id, p.body, p.created_at, p.edited_at, ${USER_COLS}
        FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.thread_id = ?1 ORDER BY p.id LIMIT ?2 OFFSET ?3`).bind(id, POSTS_PER_PAGE, (page - 1) * POSTS_PER_PAGE),
    DB.prepare('SELECT id FROM posts WHERE thread_id = ?1 ORDER BY id LIMIT 1').bind(id),
    tagsQuery(DB),
  ];
  // Staff get the section list for "Move thread".
  if (isStaff(c.user)) reads.push(DB.prepare('SELECT slug, name, category FROM sections ORDER BY position, id'));
  const [posts, first, tags, sections] = await DB.batch(reads);

  // Count the view after answering, once per visit: the page sends seen=1 when this browser
  // tab already counted it (another page of the thread, a reload, the redraw after a reply).
  const counted = c.url.searchParams.get('seen') !== '1';
  if (counted) c.ctx.waitUntil(DB.prepare('UPDATE threads SET view_count = view_count + 1 WHERE id = ?1').bind(id).run());

  return {
    thread: { ...t, view_count: t.view_count + (counted ? 1 : 0) },
    posts: posts.results.map((p) => ({ ...p, user: userFrom(p, 'u_', c.now) })),
    first_post_id: first.results[0]?.id ?? null,
    page,
    pages,
    per_page: POSTS_PER_PAGE,
    tags: tags.results,
    ...(sections ? { sections: sections.results } : {}),
  };
}

// Where a post is: its thread and the page it's on.
export async function wherePost(c) {
  const row = await c.env.DB.prepare(`SELECT p.thread_id,
      (SELECT COUNT(*) FROM posts q WHERE q.thread_id = p.thread_id AND q.id <= p.id) AS n
      FROM posts p WHERE p.id = ?1`).bind(int(c.params[0], 0)).first();
  if (!row) fail(404, 'That post doesn’t exist. It may have been deleted.');
  return { thread_id: row.thread_id, page: Math.max(1, Math.ceil(row.n / POSTS_PER_PAGE)) };
}

/* ---------------- writing ---------------- */

function checkBody(value) {
  const body = clean(value);
  if (!body) fail(400, 'Write something first.');
  if (body.length > BODY_MAX) fail(400, `That’s too long (${BODY_MAX.toLocaleString('en-US')} characters max).`);
  if (body.split('\n').length > BODY_LINES) fail(400, 'That has too many lines.');
  return body;
}

function checkTitle(value) {
  const title = oneLine(value);
  if (title.length < TITLE_MIN) fail(400, 'Give the thread a title.');
  if (title.length > TITLE_MAX) fail(400, `Titles can be ${TITLE_MAX} characters at most.`);
  return title;
}

function checkBlurb(value) {
  const blurb = oneLine(value || '');
  if (blurb.length > BLURB_MAX) fail(400, `The description can be ${BLURB_MAX} characters at most.`);
  return blurb || null;
}

async function tagId(c, slug) {
  if (slug == null || slug === '') return null;
  const id = await c.env.DB.prepare('SELECT id FROM tags WHERE slug = ?1').bind(String(slug)).first('id');
  if (id == null) fail(400, 'That tag doesn’t exist.');
  return id;
}

async function checkRate(c, user, body, newThread) {
  const row = await c.env.DB.prepare(`SELECT
      (SELECT MAX(created_at) FROM posts WHERE user_id = ?1) AS last,
      (SELECT COUNT(*) FROM posts WHERE user_id = ?1 AND created_at > ?2) AS mine,
      (SELECT COUNT(*) FROM threads WHERE user_id = ?1 AND created_at > ?2) AS my_threads,
      (SELECT COUNT(*) FROM posts WHERE created_at > ?2) AS everyone,
      EXISTS (SELECT 1 FROM posts WHERE user_id = ?1 AND created_at > ?2 AND body = ?3) AS dupe`)
    .bind(user.id, c.now - HOUR, body).first();
  if (row.last && c.now - row.last < POST_GAP_MS) {
    const wait = Math.ceil((POST_GAP_MS - (c.now - row.last)) / 1000);
    fail(429, `Slow down: wait ${wait} second${wait === 1 ? '' : 's'}.`, null, { 'Retry-After': String(wait) });
  }
  if (row.dupe) fail(409, 'You already posted that.');
  if (isStaff(user)) return;
  if (row.mine >= POSTS_PER_HOUR) fail(429, 'You’ve posted a lot this hour. Try again later.');
  if (newThread && row.my_threads >= THREADS_PER_HOUR) fail(429, 'You’ve started a lot of threads this hour. Try again later.');
  if (row.everyone >= POSTS_PER_HOUR_ALL) fail(429, 'The forum is busy. Try again in a bit.');
}

export async function createThread(c) {
  const user = requirePoster(c);
  const data = await readJson(c.request);
  const sec = await c.env.DB.prepare('SELECT id, staff_only FROM sections WHERE slug = ?1').bind(String(data.section || '')).first();
  if (!sec) fail(404, 'That section doesn’t exist.');
  if (sec.staff_only && !isStaff(user)) fail(403, 'Only staff start threads here.');
  const title = checkTitle(data.title);
  const blurb = checkBlurb(data.blurb);
  const tag = await tagId(c, data.tag);
  const body = checkBody(data.body);
  const pics = imagesIn(body);
  await checkRate(c, user, body, true);

  const DB = c.env.DB;
  const rows = await DB.batch([
    DB.prepare(`INSERT INTO threads (section_id, user_id, tag_id, title, blurb, created_at, post_count, last_post_at, last_user_id)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?6, ?2)`).bind(sec.id, user.id, tag, title, blurb, c.now),
    DB.prepare('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (last_insert_rowid(), ?1, ?2, ?3)')
      .bind(user.id, body, c.now),
    DB.prepare('UPDATE threads SET last_post_id = last_insert_rowid() WHERE id = (SELECT thread_id FROM posts WHERE id = last_insert_rowid())'),
    DB.prepare('UPDATE sections SET thread_count = thread_count + 1, post_count = post_count + 1 WHERE id = ?1').bind(sec.id),
    DB.prepare('UPDATE users SET post_count = post_count + 1 WHERE id = ?1').bind(user.id),
    DB.prepare('SELECT thread_id, id FROM posts WHERE id = last_insert_rowid()'),
    ...(pics.length ? [linkImages(DB, pics)] : []),
  ]);
  const made = rows[5].results[0];
  return { status: 201, body: { thread_id: made.thread_id, post_id: made.id } };
}

export async function reply(c) {
  const user = requirePoster(c);
  const id = int(c.params[0], 0);
  const t = await c.env.DB.prepare('SELECT id, section_id, locked FROM threads WHERE id = ?1').bind(id).first();
  if (!t) fail(404, 'That thread was deleted.');
  if (t.locked && !isStaff(user)) fail(403, 'This thread is locked.');
  const data = await readJson(c.request);
  const body = checkBody(data.body);
  const pics = imagesIn(body);
  await checkRate(c, user, body, false);

  const DB = c.env.DB;
  const [post, counts] = await DB.batch([
    DB.prepare('INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4) RETURNING id')
      .bind(id, user.id, body, c.now),
    DB.prepare(`UPDATE threads SET post_count = post_count + 1, last_post_id = last_insert_rowid(), last_post_at = ?2, last_user_id = ?3
        WHERE id = ?1 RETURNING post_count`).bind(id, c.now, user.id),
    DB.prepare('UPDATE sections SET post_count = post_count + 1 WHERE id = ?1').bind(t.section_id),
    DB.prepare('UPDATE users SET post_count = post_count + 1 WHERE id = ?1').bind(user.id),
    ...(pics.length ? [linkImages(DB, pics)] : []),
  ]);
  const n = counts.results[0].post_count;
  return { status: 201, body: { thread_id: id, post_id: post.results[0].id, page: Math.ceil(n / POSTS_PER_PAGE) } };
}

export async function editPost(c) {
  const user = requirePoster(c);
  const p = await c.env.DB.prepare('SELECT p.id, p.user_id, t.locked FROM posts p JOIN threads t ON t.id = p.thread_id WHERE p.id = ?1')
    .bind(int(c.params[0], 0)).first();
  if (!p) fail(404, 'That post was deleted.');
  if (p.user_id !== user.id && !isStaff(user)) fail(403, 'You can only edit your own posts.');
  if (p.locked && !isStaff(user)) fail(403, 'This thread is locked.');
  const data = await readJson(c.request);
  const body = checkBody(data.body);
  const pics = imagesIn(body);
  const DB = c.env.DB;
  const before = await imagesOfPosts(DB, [p.id]);
  const [res] = await DB.batch([
    DB.prepare('UPDATE posts SET body = ?1, edited_at = ?2 WHERE id = ?3 RETURNING id, body, edited_at').bind(body, c.now, p.id),
    DB.prepare('DELETE FROM post_images WHERE post_id = ?1').bind(p.id),
    ...(pics.length ? [linkImages(DB, pics, p.id)] : []),
  ]);
  await dropUnused(c.env, before.filter((id) => !pics.includes(id)));
  return { post: res.results[0] };
}

export async function deletePost(c) {
  const user = requirePoster(c);
  const DB = c.env.DB;
  const p = await DB.prepare(`SELECT p.id, p.user_id, p.thread_id, t.section_id,
      (SELECT MIN(id) FROM posts WHERE thread_id = p.thread_id) AS first_id
      FROM posts p JOIN threads t ON t.id = p.thread_id WHERE p.id = ?1`).bind(int(c.params[0], 0)).first();
  if (!p) fail(404, 'That post was already deleted.');
  if (p.user_id !== user.id && !isStaff(user)) fail(403, 'You can only delete your own posts.');
  if (p.id === p.first_id) fail(400, 'That’s the first post: delete the thread instead.');
  const pics = await imagesOfPosts(DB, [p.id]);
  await DB.batch([
    DB.prepare('DELETE FROM post_images WHERE post_id = ?1').bind(p.id),
    DB.prepare('DELETE FROM posts WHERE id = ?1').bind(p.id),
    ...recount(DB, { threads: [p.thread_id], sections: [p.section_id], users: [p.user_id] }),
  ]);
  await dropUnused(c.env, pics);
  return { ok: true };
}

// Title, description and tag: the person who started it, or staff. Pin, lock and move: staff.
export async function editThread(c) {
  const user = requirePoster(c);
  const DB = c.env.DB;
  const t = await DB.prepare('SELECT * FROM threads WHERE id = ?1').bind(int(c.params[0], 0)).first();
  if (!t) fail(404, 'That thread was deleted.');
  const staff = isStaff(user);
  if (t.user_id !== user.id && !staff) fail(403, 'You can only edit your own threads.');
  if (t.locked && !staff) fail(403, 'This thread is locked.');
  const data = await readJson(c.request);
  if (!staff && ['pinned', 'locked', 'section'].some((k) => k in data)) fail(403, 'Only moderators can do that.');

  const next = { title: t.title, blurb: t.blurb, tag_id: t.tag_id, pinned: t.pinned, locked: t.locked, section_id: t.section_id };
  if ('title' in data) next.title = checkTitle(data.title);
  if ('blurb' in data) next.blurb = checkBlurb(data.blurb);
  if ('tag' in data) next.tag_id = await tagId(c, data.tag);
  if ('pinned' in data) next.pinned = data.pinned ? 1 : 0;
  if ('locked' in data) next.locked = data.locked ? 1 : 0;
  if ('section' in data) {
    const id = await DB.prepare('SELECT id FROM sections WHERE slug = ?1').bind(String(data.section)).first('id');
    if (id == null) fail(400, 'That section doesn’t exist.');
    next.section_id = id;
  }

  const moved = next.section_id !== t.section_id;
  await DB.batch([
    DB.prepare('UPDATE threads SET title = ?1, blurb = ?2, tag_id = ?3, pinned = ?4, locked = ?5, section_id = ?6 WHERE id = ?7')
      .bind(next.title, next.blurb, next.tag_id, next.pinned, next.locked, next.section_id, t.id),
    ...(moved ? recount(DB, { sections: [t.section_id, next.section_id] }) : []),
  ]);
  return { ok: true };
}

// Staff, or the person who started it while nobody has replied yet.
export async function deleteThread(c) {
  const user = requireUser(c);
  const DB = c.env.DB;
  const t = await DB.prepare('SELECT id, section_id, user_id, post_count FROM threads WHERE id = ?1').bind(int(c.params[0], 0)).first();
  if (!t) fail(404, 'That thread was already deleted.');
  if (!isStaff(user)) {
    requirePoster(c);
    if (t.user_id !== user.id) fail(403, 'Only moderators can do that.');
    if (t.post_count > 1) fail(403, 'People have replied, so only a moderator can delete it now.');
  }
  const people = await DB.prepare('SELECT DISTINCT user_id FROM posts WHERE thread_id = ?1').bind(t.id).all();
  const pics = (await DB.prepare(`SELECT DISTINCT image_id FROM post_images
      WHERE post_id IN (SELECT id FROM posts WHERE thread_id = ?1)`).bind(t.id).all()).results.map((r) => r.image_id);
  await DB.batch([
    DB.prepare('DELETE FROM post_images WHERE post_id IN (SELECT id FROM posts WHERE thread_id = ?1)').bind(t.id),
    DB.prepare('DELETE FROM posts WHERE thread_id = ?1').bind(t.id),
    DB.prepare('DELETE FROM threads WHERE id = ?1').bind(t.id),
    ...recount(DB, { sections: [t.section_id], users: people.results.map((r) => r.user_id) }),
  ]);
  await dropUnused(c.env, pics);
  return { ok: true, section: await DB.prepare('SELECT slug FROM sections WHERE id = ?1').bind(t.section_id).first('slug') };
}

/* ---------------- keeping the counts right ---------------- */

// After deleting or moving things, count again from scratch for what was touched.
// Threads first, then sections (which add up their threads), then people.
export function recount(DB, { threads = [], sections = [], users = [] }) {
  const out = [];
  if (threads.length) {
    out.push(DB.prepare(`UPDATE threads SET
        post_count   = (SELECT COUNT(*) FROM posts p WHERE p.thread_id = threads.id),
        last_post_id = (SELECT MAX(id) FROM posts p WHERE p.thread_id = threads.id),
        last_post_at = COALESCE((SELECT created_at FROM posts p WHERE p.thread_id = threads.id ORDER BY id DESC LIMIT 1), created_at),
        last_user_id = (SELECT user_id FROM posts p WHERE p.thread_id = threads.id ORDER BY id DESC LIMIT 1)
      WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(threads)));
  }
  if (sections.length) {
    out.push(DB.prepare(`UPDATE sections SET
        thread_count = (SELECT COUNT(*) FROM threads t WHERE t.section_id = sections.id),
        post_count   = (SELECT COALESCE(SUM(post_count), 0) FROM threads t WHERE t.section_id = sections.id)
      WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(sections)));
  }
  if (users.length) {
    out.push(DB.prepare(`UPDATE users SET post_count = (SELECT COUNT(*) FROM posts p WHERE p.user_id = users.id)
      WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(users)));
  }
  return out;
}
