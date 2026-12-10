// Checks profile picture uploads: what's taken, what's turned away, serving, removing, staff
// tools. Needs the demo users from seed.mjs.
import { API, ORIGIN, pic } from './env.mjs';

let failed = 0, passed = 0;
const ok = (cond, label, extra) => {
  if (cond) passed++; else { failed++; console.log('FAIL', label, extra !== undefined ? JSON.stringify(extra) : ''); }
};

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
const upload = (token, name, type) => call('POST', '/me/avatar', { token, body: pic(name), type });
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const owl = await login('nightowl');
const larry = await login('lofi_larry');
const mod = await login('tapehiss');
const admin = await login('admin_demo');
const gulp = await login('GULPfan99');
const kid = await login('cassette kid');

// a good WebP
let r = await upload(owl.token, 'good.webp', 'image/webp');
ok(r.status === 200 && /^\/avatars\/\d+\/[a-z0-9]+$/.test(r.data.me?.avatar_url), 'upload webp', r.data);
let path = r.data.me.avatar_url;
let g = await call('GET', path, { origin: null });
ok(g.status === 200 && g.headers.get('Content-Type') === 'image/webp' && same(g.data, pic('good.webp')), 'serve webp bytes');
ok(/immutable/.test(g.headers.get('Cache-Control')), 'immutable cache', g.headers.get('Cache-Control'));
ok(g.headers.get('X-Content-Type-Options') === 'nosniff' && /sandbox/.test(g.headers.get('Content-Security-Policy')), 'safety headers');
const stale = await call('GET', path.replace(/[a-z0-9]+$/, 'old1'), { origin: null });
ok(stale.status === 200 && /max-age=300/.test(stale.headers.get('Cache-Control')), 'old version: short cache');

// JPEG, lossless and transparent WebP
r = await upload(owl.token, 'good.jpg', 'image/jpeg');
ok(r.status === 200, 'upload jpeg', r.data);
g = await call('GET', r.data.me.avatar_url, { origin: null });
ok(g.headers.get('Content-Type') === 'image/jpeg' && same(g.data, pic('good.jpg')), 'serve jpeg bytes');
ok((await upload(owl.token, 'lossless.webp', 'image/webp')).status === 200, 'lossless webp');
r = await upload(owl.token, 'alpha.webp', 'image/webp');
ok(r.status === 200, 'transparent webp', r.data);
path = r.data.me.avatar_url;

// refusals
const refuse = async (name, type, status, label, token = larry.token) => {
  const x = await upload(token, name, type);
  ok(x.status === status, label, [x.status, x.data.error]);
};
await refuse('anim.webp', 'image/webp', 415, 'animated webp refused');
await refuse('toobig-side.jpg', 'image/jpeg', 400, '600x600 jpeg refused');
await refuse('wide.webp', 'image/webp', 400, '600x8 webp refused');
await refuse('pic.png', 'image/png', 415, 'png refused (page converts)');
await refuse('notapic.jpg', 'image/jpeg', 415, 'svg posing as jpeg refused');
await refuse('huge.bin', 'image/jpeg', 413, '150 KB refused');
r = await fetch(API + '/me/avatar', {
  method: 'POST', duplex: 'half',
  headers: { Origin: ORIGIN, Authorization: 'Bearer ' + larry.token, 'Content-Type': 'image/jpeg' },
  body: new ReadableStream({ start(c) { const b = pic('huge.bin'); for (let i = 0; i < b.length; i += 16384) c.enqueue(b.subarray(i, i + 16384)); c.close(); } }),
});
ok(r.status === 413, '150 KB without a length refused', r.status);
ok((await call('POST', '/me/avatar', { token: larry.token, body: new Uint8Array(0), type: 'image/jpeg' })).status === 415, 'empty refused');
ok((await call('POST', '/me/avatar', { body: pic('good.webp'), type: 'image/webp' })).status === 401, 'logged out refused');
ok((await call('POST', '/me/avatar', { token: larry.token, body: pic('good.webp'), type: 'image/webp', origin: 'https://evil.example' })).status === 403, 'other site refused');

// PATCH /me keeps an upload when its own address comes back, and drops it for a link
r = await call('PATCH', '/me', { token: owl.token, body: { title: 'Making noise since 2009', avatar_url: path } });
ok(r.status === 200 && r.data.me.avatar_url === path, 'save profile keeps upload', r.data);
ok((await call('GET', path, { origin: null })).status === 200, 'upload still served');
r = await call('PATCH', '/me', { token: owl.token, body: { avatar_url: 'https://example.com/me.png' } });
ok(r.status === 200 && r.data.me.avatar_url === 'https://example.com/me.png', 'link replaces upload', r.data);
ok((await call('GET', path, { origin: null })).status === 404, 'replaced upload gone');
r = await call('PATCH', '/me', { token: owl.token, body: { avatar_url: '/avatars/1/abc' } });
ok(r.status === 400, 'can’t point at someone else’s upload', r.data);

// remove your own
r = await upload(owl.token, 'good.webp', 'image/webp');
path = r.data.me.avatar_url;
r = await call('DELETE', '/me/avatar', { token: owl.token });
ok(r.status === 200 && r.data.me.avatar_url === null, 'remove own', r.data);
ok((await call('GET', path, { origin: null })).status === 404, 'removed upload gone');

// staff removal
r = await upload(owl.token, 'good.webp', 'image/webp');
path = r.data.me.avatar_url;
const thread = await call('GET', '/threads/1', { origin: null });
ok(JSON.stringify(thread.data).includes(path), 'thread shows the upload path');
ok((await call('DELETE', `/users/${owl.me.id}/avatar`, { token: larry.token })).status === 403, 'member can’t remove others');
ok((await call('DELETE', `/users/${admin.me.id}/avatar`, { token: mod.token })).status === 403, 'mod can’t touch admin');
r = await call('DELETE', `/users/${owl.me.id}/avatar`, { token: mod.token });
ok(r.status === 200, 'mod removes member picture', r.data);
ok((await call('GET', path, { origin: null })).status === 404, 'staff-removed upload gone');
ok((await call('GET', '/users/nightowl', { origin: null })).data.user.avatar_url === null, 'profile has no picture');

// purge takes the picture too
r = await upload(gulp.token, 'good.jpg', 'image/jpeg');
path = r.data.me.avatar_url;
ok((await call('POST', `/users/${gulp.me.id}/purge`, { token: admin.token, body: {} })).status === 200, 'purge');
ok((await call('GET', path, { origin: null })).status === 404, 'purged upload gone');

// banned people can't upload
await call('POST', `/users/${kid.me.id}/ban`, { token: admin.token, body: { days: 1, reason: 'test' } });
r = await upload(kid.token, 'good.webp', 'image/webp');
ok(r.status === 403 && r.data.code === 'banned', 'banned refused', r.data);
await call('POST', `/users/${kid.me.id}/unban`, { token: admin.token, body: {} });

// 10 changes an hour
let last;
for (let i = 0; i < 11; i++) last = await upload(larry.token, 'good.webp', 'image/webp');
ok(last.status === 429, '11th change in an hour refused', [last.status, last.data.error]);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
