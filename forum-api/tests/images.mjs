// Checks pictures in posts: uploads and refusals, posts that show them, deleting them with their
// posts, spam clean-up, limits and the daily clean-up. Needs the demo users from seed.mjs.
import { API, ORIGIN, pic, sql } from './env.mjs';

let failed = 0, passed = 0;
const ok = (cond, label, extra) => {
  if (cond) passed++; else { failed++; console.log('FAIL', label, extra !== undefined ? JSON.stringify(extra) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, { token, body, type, origin = ORIGIN } = {}) {
  const headers = {};
  if (origin) headers.Origin = origin;
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = type || 'application/json';
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : type ? body : JSON.stringify(body) });
  const ct = res.headers.get('Content-Type') || '';
  const data = ct.includes('json') ? await res.json() : new Uint8Array(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}
const login = async (username) => (await call('POST', '/login', { body: { username, password: 'demo-password-1' } })).data;
const upload = (token, name, type) => call('POST', '/images', { token, body: pic(name), type });
const served = async (id) => (await call('GET', '/images/' + id, { origin: null })).status;
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const att = (id) => `[attach]${id}[/attach]`;

const owl = await login('nightowl');
const larry = await login('lofi_larry');
const mod = await login('tapehiss');
const admin = await login('admin_demo');
const gulp = await login('GULPfan99');
const kid = await login('cassette kid');
const threads = (await call('GET', '/sections/music', { origin: null })).data.threads;
const T = threads.find((t) => !t.locked).id;

// uploads
let r = await upload(owl.token, 'post.webp', 'image/webp');
ok(r.status === 201 && /^[a-f0-9]{16}$/.test(r.data.image?.id) && r.data.image.width === 1600, 'upload webp', r.data);
const A = r.data.image.id;
let g = await call('GET', '/images/' + A, { origin: null });
ok(g.status === 200 && g.headers.get('Content-Type') === 'image/webp' && same(g.data, pic('post.webp')), 'serve webp bytes');
ok(/immutable/.test(g.headers.get('Cache-Control')) && g.headers.get('X-Content-Type-Options') === 'nosniff' && /sandbox/.test(g.headers.get('Content-Security-Policy')), 'serve headers');
r = await upload(owl.token, 'moving.gif', 'image/gif');
ok(r.status === 201 && r.data.image.type === 'image/gif', 'upload moving gif', r.data);
const B = r.data.image.id;
g = await call('GET', '/images/' + B, { origin: null });
ok(g.headers.get('Content-Type') === 'image/gif' && same(g.data, pic('moving.gif')), 'gif served unchanged (keeps moving)');
ok((await upload(owl.token, 'good.jpg', 'image/jpeg')).status === 201, 'upload jpeg');

// refusals
const refuse = async (name, type, status, label, token = larry.token) => {
  const x = await upload(token, name, type);
  ok(x.status === status, label, [x.status, x.data.error]);
};
await refuse('pic.png', 'image/png', 415, 'png refused (page converts it)');
await refuse('notapic.jpg', 'image/jpeg', 415, 'svg posing as jpeg refused');
await refuse('wide.gif', 'image/gif', 400, '3000 px wide gif refused');
await refuse('huge.gif', 'image/gif', 413, '8.9 MB gif refused');
ok((await call('POST', '/images', { body: pic('post.webp'), type: 'image/webp' })).status === 401, 'logged out refused');
ok((await call('POST', '/images', { token: larry.token, body: pic('post.webp'), type: 'image/webp', origin: 'https://evil.example' })).status === 403, 'other site refused');
await call('POST', `/users/${kid.me.id}/ban`, { token: admin.token, body: { days: 1 } });
await refuse('post.webp', 'image/webp', 403, 'banned refused', kid.token);
await call('POST', `/users/${kid.me.id}/unban`, { token: admin.token, body: {} });
ok((await call('GET', '/images/0123456789abcdef', { origin: null })).status === 404, 'unknown picture 404');
ok((await call('GET', '/images/../avatars', { origin: null })).status === 404, 'odd address 404');

// a reply with two pictures, and a quote of one of them
r = await call('POST', `/threads/${T}/posts`, { token: owl.token, body: { body: `Look:\n${att(A)}\n${att(B)}` } });
ok(r.status === 201, 'reply with pictures', r.data);
const P1 = r.data.post_id;
let links = sql(`SELECT image_id FROM post_images WHERE post_id = ${P1} ORDER BY image_id`).map((x) => x.image_id);
ok(links.length === 2 && links.includes(A) && links.includes(B), 'post linked to both pictures', links);
r = await call('POST', `/threads/${T}/posts`, { token: larry.token, body: { body: `[quote="nightowl, post: ${P1}"]\n${att(B)}\n[/quote]\nnice` } });
ok(r.status === 201, 'quote reply', r.data);
const P2 = r.data.post_id;
const page = (await call('GET', `/threads/${T}?page=last`, { origin: null })).data;
ok(JSON.stringify(page).includes(att(A)), 'thread shows the [attach] tag');

// editing out a picture deletes it straight away; one still shown stays
r = await call('PATCH', `/posts/${P1}`, { token: owl.token, body: { body: `Look:\n${att(B)}` } });
ok(r.status === 200, 'edit', r.data);
ok(await served(A) === 404, 'edited-out picture deleted');
ok(await served(B) === 200, 'kept picture still there');
ok(sql(`SELECT COUNT(*) AS n FROM images WHERE id = '${A}'`)[0].n === 0, 'its row is gone too');

// deleting posts: the picture lives while a quote shows it
ok((await call('DELETE', `/posts/${P1}`, { token: owl.token })).status === 200, 'delete original post');
ok(await served(B) === 200, 'quoted picture survives');
ok((await call('DELETE', `/posts/${P2}`, { token: larry.token })).status === 200, 'delete the quote');
ok(await served(B) === 404, 'picture goes with its last post');

// a whole thread
r = await upload(mod.token, 'good.jpg', 'image/jpeg');
const C = r.data.image.id;
r = await call('POST', '/threads', { token: mod.token, body: { section: 'music', title: 'Picture thread', body: `hi ${att(C)}` } });
ok(r.status === 201, 'thread with picture', r.data);
ok((await call('DELETE', `/threads/${r.data.thread_id}`, { token: mod.token })).status === 200, 'delete thread');
ok(await served(C) === 404, 'thread picture deleted');

// too many pictures in one post; unknown ids are harmless
r = await call('POST', `/threads/${T}/posts`, { token: owl.token, body: { body: Array.from({ length: 21 }, (_, i) => att(i.toString(16).padStart(16, '0'))).join('\n') } });
ok(r.status === 400, '21 pictures refused', r.data);

// daily clean-up: old uploads no post uses go, fresh ones stay
const D = (await upload(owl.token, 'post.webp', 'image/webp')).data.image.id;
const E = (await upload(owl.token, 'post.webp', 'image/webp')).data.image.id;
sql(`UPDATE images SET created_at = created_at - 2 * 86400000 WHERE id = '${D}'`);
const cron = await fetch(API + '/__scheduled?cron=23+4+*+*+*');
ok(cron.status === 200, 'cron ran', cron.status);
await sleep(1500);
ok(await served(D) === 404, 'day-old unused upload cleaned');
ok(await served(E) === 200, 'fresh unused upload kept');

// spam clean-up takes every picture they uploaded, even quoted ones
await sleep(10_500); // larry's posting gap
const F = (await upload(gulp.token, 'good.jpg', 'image/jpeg')).data.image.id;
r = await call('POST', `/threads/${T}/posts`, { token: gulp.token, body: { body: `spam ${att(F)}` } });
ok(r.status === 201, 'spammer posts picture', r.data);
r = await call('POST', `/threads/${T}/posts`, { token: larry.token, body: { body: `[quote]${att(F)}[/quote] lol` } });
ok(r.status === 201, 'someone quotes it', r.data);
const P3 = r.data.post_id;
r = await call('POST', `/users/${gulp.me.id}/purge`, { token: admin.token, body: {} });
ok(r.status === 200 && r.data.pictures_deleted === 1, 'purge', r.data);
ok(await served(F) === 404, 'spam picture deleted');
ok(sql(`SELECT COUNT(*) AS n FROM post_images WHERE post_id = ${P3}`)[0].n === 0, 'quote no longer linked to it');

// 30 uploads an hour (staff aren't limited)
let last;
for (let i = 0; i < 31; i++) last = await upload(larry.token, 'post.webp', 'image/webp');
ok(last.status === 429, '31st upload in an hour refused', [last.status, last.data.error]);
for (let i = 0; i < 31; i++) last = await upload(mod.token, 'post.webp', 'image/webp');
ok(last.status === 201, 'staff not limited', [last.status, last.data.error]);

// profile pictures still refuse GIFs
r = await call('POST', '/me/avatar', { token: owl.token, body: pic('moving.gif'), type: 'image/gif' });
ok(r.status === 415, 'gif refused as profile picture', [r.status, r.data.error]);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
