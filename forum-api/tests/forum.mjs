// End-to-end checks of the forum API: sign-up, log-in, permissions, posting, moderation and the
// spam limits. Needs an empty database: run it with `npm test` (see run.mjs).
import { API, ORIGIN, wrangler } from './env.mjs';

let fails = 0, passes = 0;

async function call(method, path, body, token, extra = {}) {
  const headers = { Origin: ORIGIN, 'CF-Connecting-IP': extra.ip || '203.0.113.7' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}
function check(name, cond, info) {
  if (cond) passes++;
  else { fails++; console.log('FAIL ' + name, info !== undefined ? JSON.stringify(info).slice(0, 500) : ''); }
}
function sql(command) {
  return wrangler(`d1 execute DB --local --json --command "${command}"`, { stdio: ['ignore', 'pipe', 'ignore'] });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stamp = Date.now().toString(36).slice(-4);
const ip1 = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
const alice = 'alice' + stamp, bob = 'Bob ' + stamp, mal = 'spam' + stamp;

let r = await call('GET', '/forum');
check('index loads', r.status === 200 && r.data.sections.length === 6 && r.data.tags.length >= 8, r.data);
check('index me null + config', r.data.me === null && r.data.config && r.data.config.read_only === false, r.data);

r = await call('POST', '/register', { username: 'ab', password: 'x' }, null, { ip: ip1 });
check('short name refused', r.status === 400, r.data);
r = await call('POST', '/register', { username: 'Admin', password: 'password123' }, null, { ip: ip1 });
check('reserved name refused', r.status === 400, r.data);
r = await call('POST', '/register', { username: '<b>x</b>', password: 'password123' }, null, { ip: ip1 });
check('html in name refused', r.status === 400, r.data);
r = await call('POST', '/register', { username: alice, password: 'short' }, null, { ip: ip1 });
check('short password refused', r.status === 400, r.data);
r = await call('POST', '/register', { username: alice, password: 'hunter2hunter2', website: 'x' }, null, { ip: ip1 });
check('honeypot refused', r.status === 400, r.data);

r = await call('POST', '/register', { username: alice, password: 'hunter2hunter2' }, null, { ip: ip1 });
check('register alice', r.status === 201 && r.data.token && r.data.me.username === alice, r.data);
const ta = r.data.token;
r = await call('POST', '/register', { username: alice.toUpperCase(), password: 'hunter2hunter2' }, null, { ip: ip1 });
check('duplicate name refused (any case)', r.status === 409, r.data);
r = await call('POST', '/register', { username: bob, password: 'bobpassword1' }, null, { ip: ip1 });
check('register bob (with a space)', r.status === 201, r.data);
let tb = r.data.token;
r = await call('POST', '/register', { username: mal, password: 'spampassword' }, null, { ip: ip1 });
check('register spammer', r.status === 201, r.data);
const tm = r.data.token;
r = await call('POST', '/register', { username: 'fourth' + stamp, password: 'whatever123' }, null, { ip: ip1 });
check('4th sign-up from one IP refused', r.status === 429, r.data);

r = await call('GET', '/me', undefined, ta);
check('me with token', r.data.me && r.data.me.username === alice && r.data.me.role === 'member', r.data);
r = await call('GET', '/me', undefined, 'garbage');
check('bad token -> me null', r.status === 200 && r.data.me === null, r.data);

// Writes need the site's Origin.
r = await fetch(API + '/threads', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ta, Origin: 'https://evil.example' }, body: '{}' });
check('foreign origin refused', r.status === 403);

// Make alice an admin, the README's way.
sql(`UPDATE users SET role = 'admin' WHERE username_key = '${alice}'`);
r = await call('GET', '/me', undefined, ta);
check('alice is admin', r.data.me.role === 'admin', r.data);

// Staff-only section.
r = await call('POST', '/threads', { section: 'announcements', title: 'Hello', body: 'hi' }, tb);
check('member cannot start announcement', r.status === 403, r.data);
r = await call('POST', '/threads', { section: 'announcements', title: 'Welcome to the forum', blurb: 'Read this first', tag: 'news', body: '[b]Welcome![/b] Be nice.' }, ta);
check('admin starts announcement', r.status === 201 && r.data.thread_id && r.data.post_id, r.data);
const ann = r.data.thread_id;

r = await call('POST', '/threads', { section: 'scene', title: 'x', body: 'hi' }, tb);
check('too-short title refused', r.status === 400, r.data);
r = await call('POST', '/threads', { section: 'scene', title: 'First thread', tag: 'nope', body: 'hi' }, tb);
check('unknown tag refused', r.status === 400, r.data);
r = await call('POST', '/threads', { section: 'scene', title: 'What are you listening to?', tag: 'question', body: 'Post your current rotation.' }, tb);
check('bob starts a thread', r.status === 201, r.data);
const gen = r.data.thread_id;
r = await call('POST', '/threads', { section: 'scene', title: 'Another one right away', body: 'quick' }, tb);
check('10-second gap enforced', r.status === 429 && /wait/i.test(r.data.error), r.data);

r = await call('GET', `/threads/${gen}`);
check('thread loads', r.status === 200 && r.data.posts.length === 1 && r.data.posts[0].user.username === bob && r.data.first_post_id === r.data.posts[0].id, r.data);
check('post user has no private fields', r.data.posts[0].user.pass_hash === undefined && r.data.posts[0].user.banned_until === undefined, r.data.posts[0].user);

// Replies: alice (admin, not rate-limited per hour, but the 10 s gap applies).
await sleep(10_500);
r = await call('POST', `/threads/${gen}/posts`, { body: '[quote=' + bob + ']Post your current rotation.[/quote]\nThe whole HCR001 comp, obviously.' }, ta);
check('alice replies', r.status === 201 && r.data.page === 1, r.data);
const aliceReply = r.data.post_id;
r = await call('POST', `/threads/${gen}/posts`, { body: 'buy cheap pills' }, tm);
check('spammer replies', r.status === 201, r.data);
const spamReply = r.data.post_id;
await sleep(10_500);
r = await call('POST', `/threads/${ann}/posts`, { body: 'great forum' }, tm);
check('anyone may reply in announcements', r.status === 201, r.data);

r = await call('GET', '/sections/scene');
check('section lists thread with counts', r.status === 200 && r.data.threads[0].id === gen && r.data.threads[0].post_count === 3 && r.data.threads[0].last_user.username === mal, r.data);
r = await call('GET', '/sections/scene?tag=question');
check('tag filter', r.data.threads.length === 1 && r.data.tag === 'question', r.data);
r = await call('GET', '/sections/scene?tag=show');
check('tag filter empty', r.data.threads.length === 0 && r.data.pages === 1, r.data);
r = await call('GET', '/forum');
const g = r.data.sections.find((s) => s.slug === 'scene');
check('index counts + last post', g.thread_count === 1 && g.post_count === 3 && g.last_username === mal && g.last_thread_id === gen, g);
check('stats', r.data.stats.members >= 3 && r.data.stats.posts >= 5, r.data.stats);

// Editing.
r = await call('PATCH', `/posts/${aliceReply}`, { body: 'edited by bob?' }, tb);
check('cannot edit someone else\'s post', r.status === 403, r.data);
r = await call('PATCH', `/posts/${aliceReply}`, { body: 'The whole HCR001 comp. [i]Obviously.[/i]' }, ta);
check('edit own post', r.status === 200 && r.data.post.edited_at, r.data);
r = await call('PATCH', `/threads/${gen}`, { title: 'What are you listening to? (Dec)' }, tb);
check('starter renames thread', r.status === 200, r.data);
r = await call('PATCH', `/threads/${gen}`, { pinned: true }, tb);
check('member cannot pin', r.status === 403, r.data);
r = await call('PATCH', `/threads/${gen}`, { pinned: true, locked: true }, ta);
check('admin pins + locks', r.status === 200, r.data);
await sleep(10_500);
r = await call('POST', `/threads/${gen}/posts`, { body: 'can I still post?' }, tb);
check('locked thread refuses members', r.status === 403 && /locked/i.test(r.data.error), r.data);
r = await call('PATCH', `/threads/${gen}`, { locked: false }, ta);

// Where is a post.
r = await call('GET', `/posts/${spamReply}/where`);
check('locate post', r.data.thread_id === gen && r.data.page === 1, r.data);

// Moving.
r = await call('PATCH', `/threads/${gen}`, { section: 'off-topic' }, ta);
r = await call('GET', '/forum');
check('move updates both sections', r.data.sections.find((s) => s.slug === 'scene').thread_count === 0 && r.data.sections.find((s) => s.slug === 'off-topic').thread_count === 1, r.data.sections);
await call('PATCH', `/threads/${gen}`, { section: 'scene' }, ta);

// Deleting a reply.
r = await call('DELETE', `/posts/${spamReply}`, undefined, tb);
check('cannot delete others\' posts', r.status === 403, r.data);
r = await call('DELETE', `/posts/${r.data && 0 || (await call('GET', `/threads/${gen}`)).data.first_post_id}`, undefined, tb);
check('cannot delete first post', r.status === 400, r.data);

// Ban + purge the spammer.
const malId = (await call('GET', '/users/' + mal)).data.user.id;
r = await call('POST', `/users/${malId}/ban`, { days: 7, reason: 'spam' }, tb);
check('member cannot ban', r.status === 403, r.data);
r = await call('POST', `/users/${malId}/ban`, { reason: 'spam' }, ta);
check('admin bans for good', r.status === 200, r.data);
r = await call('POST', `/threads/${gen}/posts`, { body: 'more spam' }, tm);
check('banned user cannot post', r.status === 403 && r.data.code === 'banned', r.data);
r = await call('GET', '/me', undefined, tm);
check('banned user sees reason', r.data.me.banned === true && r.data.me.ban_reason === 'spam', r.data.me);
r = await call('POST', `/users/${malId}/purge`, {}, ta);
check('purge spammer', r.status === 200 && r.data.replies_deleted === 2, r.data);
r = await call('GET', `/threads/${gen}`);
check('thread counts after purge', r.data.thread.post_count === 2 && r.data.posts.length === 2, r.data.thread);
r = await call('GET', '/users/' + mal);
check('spammer post count 0', r.data.user.post_count === 0 && r.data.user.banned === true && r.data.user.ban_reason === undefined, r.data.user);
r = await call('GET', '/users/' + mal, undefined, ta);
check('staff see ban reason', r.data.user.ban_reason === 'spam', r.data.user);
r = await call('GET', '/forum');
check('last post moves back after purge', r.data.sections.find((s) => s.slug === 'scene').last_username === alice, r.data.sections.find((s) => s.slug === 'scene'));

// Pagination: 21 posts -> 2 pages (bypass the gap by writing straight to the DB).
const bobId = (await call('GET', '/users/' + encodeURIComponent(bob))).data.user.id;
r = await call('GET', '/users/' + encodeURIComponent(bob.toLowerCase()));
check('profile lookup ignores case', r.status === 200 && r.data.user.username === bob, r.data);
sql(`INSERT INTO posts (thread_id, user_id, body, created_at) SELECT ${gen}, ${bobId}, 'filler ' || value, ${Date.now() - 3600_000} + value FROM json_each('[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19]')`);
sql(`UPDATE threads SET post_count = (SELECT COUNT(*) FROM posts WHERE thread_id = ${gen}) WHERE id = ${gen}`);
r = await call('GET', `/threads/${gen}?page=last`);
check('page=last', r.data.page === 2 && r.data.pages === 2 && r.data.posts.length === 1, { page: r.data.page, pages: r.data.pages, n: r.data.posts.length });
r = await call('GET', `/threads/${gen}?page=99`);
check('page clamps', r.data.page === 2, r.data.page);

// Login.
r = await call('POST', '/login', { username: alice.toUpperCase(), password: 'hunter2hunter2' }, null, { ip: ip1 });
check('login (case-insensitive name)', r.status === 200 && r.data.token && r.data.me.role === 'admin', r.data);
const ta2 = r.data.token;
r = await call('POST', '/login', { username: alice, password: 'wrong-password' }, null, { ip: ip1 });
check('wrong password', r.status === 401 && !r.data.code, r.data);
r = await call('POST', '/login', { username: 'nobody' + stamp, password: 'wrong-password' }, null, { ip: ip1 });
check('unknown user, same message', r.status === 401 && r.data.error === 'Wrong username or password.', r.data);

// Password change logs out other sessions.
r = await call('POST', '/me/password', { current: 'hunter2hunter2', password: 'newpassword99' }, ta2);
check('change password', r.status === 200, r.data);
r = await call('GET', '/me', undefined, ta);
check('old session ended', r.data.me === null, r.data);
r = await call('GET', '/me', undefined, ta2);
check('current session kept', r.data.me && r.data.me.username === alice, r.data);

// Admin reset of bob's password.
r = await call('POST', `/users/${bobId}/password`, {}, ta2);
check('admin reset password', r.status === 200 && r.data.password && r.data.password.length === 12, r.data);
const temp = r.data.password;
r = await call('GET', '/me', undefined, tb);
check('reset ends bob\'s sessions', r.data.me === null, r.data);
r = await call('POST', '/login', { username: bob, password: temp }, null, { ip: '203.0.113.99' });
check('bob logs in with temp password', r.status === 200, r.data);
tb = r.data.token;

// Profile edits.
r = await call('PATCH', '/me', { title: 'Causing mild mayhem', avatar_url: 'javascript:alert(1)' }, tb);
check('javascript: avatar refused', r.status === 400, r.data);
r = await call('PATCH', '/me', { title: 'Causing mild mayhem', avatar_url: 'https://example.com/a.png', bio: 'hi\nthere' }, tb);
check('profile saved', r.status === 200 && r.data.me.title === 'Causing mild mayhem' && r.data.me.avatar_url === 'https://example.com/a.png', r.data);

// Roles.
r = await call('PATCH', `/users/${bobId}`, { role: 'mod', artist: true }, ta2);
check('admin makes bob a mod + artist', r.status === 200 && r.data.user.role === 'mod' && r.data.user.artist === true, r.data);
r = await call('POST', `/users/${(await call('GET', '/users/' + alice)).data.user.id}/ban`, {}, tb);
check('mod cannot ban admin', r.status === 403, r.data);

// Thread delete by staff.
r = await call('DELETE', `/threads/${ann}`, undefined, tb);
check('mod deletes thread', r.status === 200 && r.data.section === 'announcements', r.data);
r = await call('GET', `/threads/${ann}`);
check('deleted thread 404', r.status === 404, r.data);

// Logout.
r = await call('POST', '/logout', {}, tb);
check('logout -> me null', r.status === 200 && r.data.me === null, r.data);
r = await call('GET', '/me', undefined, tb);
check('token dead after logout', r.data.me === null, r.data);

// Login brute force limit (per username).
for (let i = 0; i < 10; i++) await call('POST', '/login', { username: bob, password: 'nope' + i }, null, { ip: '192.0.2.' + (i + 1) });
r = await call('POST', '/login', { username: bob, password: temp }, null, { ip: '192.0.2.200' });
check('too many wrong tries locks the name', r.status === 429, r.data);

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
