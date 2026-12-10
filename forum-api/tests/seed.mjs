// Fills a LOCAL forum database with made-up demo people, threads and posts (never the live one).
// run.mjs uses it before the picture and email tests. To fill the `npm run dev` database for
// trying the pages by hand: node tests/seed.mjs (on an empty database). Every password is
// demo-password-1.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API, ORIGIN, wrangler } from './env.mjs';

const now = Date.now();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

const people = [
  ['admin_demo', 'admin', 0, 'Runs the place'],
  ['tapehiss', 'mod', 0, 'Keeper of the board'],
  ['nightowl', 'member', 1, 'Making noise since 2009'],
  ['cassette kid', 'member', 0, null],
  ['lofi_larry', 'member', 0, 'Causing mild mayhem'],
  ['GULPfan99', 'member', 0, null],
];
const ids = {};
let ipn = 10;
for (const [name] of people) {
  const res = await fetch(API + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': '10.0.0.' + ipn++ },
    // The token is for Cloudflare's always-pass test keys; ignored when Turnstile is off.
    body: JSON.stringify({ username: name, password: 'demo-password-1', turnstile: 'XXXX.DUMMY.TOKEN.XXXX' }),
  });
  let data = await res.json();
  if (res.status === 409 || /taken/.test(data.error || '')) {
    const again = await fetch(API + '/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: name, password: 'demo-password-1' }),
    });
    data = await again.json();
    if (!again.ok) throw new Error(name + ': ' + JSON.stringify(data));
  } else if (!res.ok) throw new Error(name + ': ' + JSON.stringify(data));
  ids[name] = data.me.id;
}

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sql = [];
for (const [name, role, artist, title] of people) {
  sql.push(`UPDATE users SET role = ${q(role)}, artist = ${artist}, title = ${title ? q(title) : 'NULL'}, created_at = ${now - 40 * DAY + ids[name] * DAY} WHERE id = ${ids[name]};`);
}

let threadId = 0;
let postId = 0;
function thread(section, tag, title, blurb, posts, opts = {}) {
  threadId++;
  const first = posts[0];
  sql.push(`INSERT INTO threads (id, section_id, user_id, tag_id, title, blurb, created_at, pinned, locked, view_count, last_post_at)
    VALUES (${threadId}, (SELECT id FROM sections WHERE slug = ${q(section)}), ${ids[first[0]]}, ${tag ? `(SELECT id FROM tags WHERE slug = ${q(tag)})` : 'NULL'},
    ${q(title)}, ${blurb ? q(blurb) : 'NULL'}, ${now - first[1]}, ${opts.pinned ? 1 : 0}, ${opts.locked ? 1 : 0}, ${opts.views || 0}, ${now - first[1]});`);
  for (const [who, ago, body] of posts) {
    postId++;
    sql.push(`INSERT INTO posts (id, thread_id, user_id, body, created_at) VALUES (${postId}, ${threadId}, ${ids[who]}, ${q(body)}, ${now - ago});`);
  }
}

thread('announcements', 'news', 'Welcome to the Hitclub forum', 'Read this first', [
  ['admin_demo', 6 * DAY, '[b]Welcome![/b]\n\nThis is the place to talk about Hitclub releases, the artists, and whatever you\'re making.\n\nA few rules:\n[quote]Be decent. No spam. No leaks of unreleased music.[/quote]\nFormatting works like old forums: [b]bold[/b], [i]italic[/i], [url=https://hitclubrecords.com]links[/url], quotes and [spoiler=surprise]spoilers[/spoiler].'],
  ['nightowl', 6 * DAY - 3 * HOUR, 'Finally, a forum. Feels like 2006 in here and I mean that as a compliment.'],
  ['cassette kid', 5 * DAY, 'first!!\n\n(not first)'],
], { pinned: true, views: 412 });

thread('releases', 'news', 'HCR001: How the Hitclub Stole Christmas — listening thread', 'Out December 18. Post your favourite track.', [
  ['tapehiss', 3 * DAY, 'Fourteen artists, one naughty list. Drop your first impressions here once it\'s out.\n\nNo leaks before the 18th please.'],
  ['lofi_larry', 2 * DAY, 'Counting down. The cover alone is worth it.'],
  ['nightowl', 2 * DAY - 5 * HOUR, '[quote="lofi_larry, post: 5"]\nThe cover alone is worth it.\n[/quote]\nThe angel with the gold star is so good. Somebody frame it.'],
  ['GULPfan99', 20 * HOUR, 'GULP! track better be loud. That is all.'],
  ['cassette kid', 3 * HOUR, '[spoiler=my guess for the opener]Healer, calling it now[/spoiler]'],
], { views: 1830 });

thread('music', 'feedback', 'Rate my first beat (be honest)', null, [
  ['cassette kid', 30 * HOUR, 'Made this over the weekend on a laptop and a cracked copy of nothing. Be nice but be honest.\n\nhttps://example.com/my-first-beat'],
  ['tapehiss', 28 * HOUR, 'Drums are solid. The low end is muddy, try cutting below 30 Hz on everything that isn\'t the kick.'],
  ['nightowl', 26 * HOUR, 'Agree with tapehiss. Also the hi-hats are doing a lot, maybe let them breathe.'],
], { views: 96 });

thread('irl', 'show', 'Release show on the 18th?', 'Anyone doing a listening party?', [
  ['lofi_larry', 50 * HOUR, 'Is anyone doing a listening party for HCR001? I\'d drive two hours for it.'],
], { views: 44 });

thread('off-topic', null, 'Post your desk setup', null, [
  ['GULPfan99', 9 * DAY, 'Two monitors, one is held up by a stack of CDs. Your turn.'],
  ['lofi_larry', 8 * DAY, 'One laptop. On the floor. It\'s fine.'],
], { views: 120, locked: true });

// A long thread, so the page numbers show.
const chat = [['nightowl', 12 * DAY, 'Post whatever you\'ve had on repeat this week. One rule: say why.']];
const lines = [
  'Old shoegaze records, all week. Something about the winter.',
  'The a clean break demos. No notes.',
  'Mostly ambient stuff while working.',
  'Revisiting a 2004 emo album I won\'t name.',
  '[i]Kid A[/i], like every December.',
  'Christmas music, unironically. Fight me.',
  'Whatever my roommate plays through the wall.',
  'Field recordings of trains. Very relaxing.',
  'Nothing but SOVLBIRD.',
  'A lot of drum and bass on the commute.',
  'Live bootlegs from the 90s.',
];
const cast = ['cassette kid', 'lofi_larry', 'GULPfan99', 'tapehiss', 'admin_demo', 'nightowl'];
for (let i = 0; i < 46; i++) chat.push([cast[i % cast.length], 12 * DAY - (i + 1) * 5 * HOUR, lines[i % lines.length]]);
chat.push(['GULPfan99', 25 * MIN, 'Still GULP!. Still loud.']);
thread('scene', 'lore', 'What are you listening to this week?', 'The forever thread', chat, { views: 5230 });

thread('music', 'collab', 'Looking for someone to sing on a track', null, [
  ['nightowl', 4 * DAY, 'Got an instrumental that needs a voice. Dreamy, slow, kind of sad. DM… well, there are no DMs yet. Reply here.'],
], { views: 61 });

thread('music', null, 'Who should Hitclub sign next?', null, [
  ['lofi_larry', 7 * DAY, 'Fantasy league time. Who\'s the 15th artist?'],
  ['cassette kid', 6 * DAY, 'Me. Obviously.'],
], { views: 210 });

// Make every count right (same as the API's recount).
sql.push(`UPDATE threads SET
  post_count = (SELECT COUNT(*) FROM posts p WHERE p.thread_id = threads.id),
  last_post_id = (SELECT MAX(id) FROM posts p WHERE p.thread_id = threads.id),
  last_post_at = (SELECT created_at FROM posts p WHERE p.thread_id = threads.id ORDER BY id DESC LIMIT 1),
  last_user_id = (SELECT user_id FROM posts p WHERE p.thread_id = threads.id ORDER BY id DESC LIMIT 1);`);
sql.push(`UPDATE sections SET
  thread_count = (SELECT COUNT(*) FROM threads t WHERE t.section_id = sections.id),
  post_count = (SELECT COALESCE(SUM(post_count), 0) FROM threads t WHERE t.section_id = sections.id);`);
sql.push('UPDATE users SET post_count = (SELECT COUNT(*) FROM posts p WHERE p.user_id = users.id);');

const file = join(mkdtempSync(join(tmpdir(), 'forum-seed-')), 'seed.sql');
writeFileSync(file, sql.join('\n'));
wrangler(`d1 execute DB --local --file "${file}"`, { stdio: ['ignore', 'pipe', 'pipe'] });
console.log('seeded', Object.keys(ids).length, 'people,', threadId, 'threads,', postId, 'posts');
