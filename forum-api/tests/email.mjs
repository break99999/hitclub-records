// Checks email addresses and password resets, catching the emails with mail-standin.mjs.
// Needs the API set up as run.mjs does it (SITE_URL, RESEND_API_KEY=test-key,
// MAIL_API=http://localhost:8799, Turnstile's always-pass test keys) and the demo users from seed.mjs.
import { API, ORIGIN, sql } from './env.mjs';
import { startStandin } from './mail-standin.mjs';

const PASS = 'demo-password-1';
const DUMMY = 'XXXX.DUMMY.TOKEN.XXXX';
let failed = 0, passed = 0;
const ok = (cond, label, extra) => {
  if (cond) passed++; else { failed++; console.log('FAIL', label, extra !== undefined ? JSON.stringify(extra) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ipn = 1;
async function call(method, path, { token, body, ip } = {}) {
  const headers = { Origin: ORIGIN, 'CF-Connecting-IP': ip || '192.0.2.' + ipn };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}
const login = async (username, password = PASS) => (await call('POST', '/login', { body: { username, password } })).data;

const mail = await startStandin();
const inbox = (to) => mail.sent.filter((m) => m.to.includes(to));
const lastLink = (to) => {
  const m = inbox(to).at(-1);
  const found = m && m.text.match(/http:\/\/localhost:8096\/forum\/\?(confirm|reset)#([A-Za-z0-9_-]+)/);
  return found ? { kind: found[1], token: found[2] } : null;
};
const settle = () => sleep(700); // background sends

try {
  sql("DELETE FROM hits; DELETE FROM users WHERE username_key LIKE 'mailtest%'");

  // set-up shows up in config
  let r = await call('GET', '/me');
  ok(r.data.config.email === true, 'config.email on', r.data.config);

  // sign-up with an email
  r = await call('POST', '/register', { body: { username: 'mailtest-bad', password: PASS, email: 'nope', turnstile: DUMMY } });
  ok(r.status === 400 && /email address/.test(r.data.error), 'bad email refused at sign-up', r.data);
  ok(sql("SELECT COUNT(*) AS n FROM users WHERE username_key = 'mailtest-bad'")[0].n === 0, '...and no account made');
  r = await call('POST', '/register', { body: { username: 'mailtest1', password: PASS, email: ' One@Example.com ', turnstile: DUMMY } });
  ok(r.status === 201 && r.data.me.email === null && r.data.me.email_pending === 'one@example.com', 'sign-up with email', r.data);
  let t1 = r.data.token;
  await settle();
  const first = inbox('one@example.com')[0];
  ok(first && first.subject === 'Confirm your email for the Hitclub Forum', 'confirm email sent', mail.sent);
  ok(first && first.from === 'Hitclub Forum <forum@hitclubrecords.com>' && first.reply_to === 'HQ@hitclubrecords.com', 'from and reply-to', first);
  ok(first && first.auth === 'Bearer test-key' && first.ua === 'hitclub-forum', 'key and user agent sent', [first?.auth, first?.ua]);
  ok(first && first.text.includes('“mailtest1”') && first.html.includes('&#39;') === false && first.html.includes('href="http://localhost:8096/forum/?confirm#'), 'text and html', first?.html?.slice(0, 200));
  let link = lastLink('one@example.com');
  ok(link && link.kind === 'confirm', 'confirm link', link);

  // nobody else sees the address
  const owl = await login('nightowl');
  for (const [label, tok] of [['logged out', null], ['someone else', owl.token]]) {
    const p = await call('GET', '/users/mailtest1', { token: tok });
    ok(p.status === 200 && !JSON.stringify(p.data).includes('example.com'), 'profile hides email: ' + label, p.data.user);
  }

  // confirming
  r = await call('POST', '/email/confirm', { body: { token: 'garbage' } });
  ok(r.status === 400 && r.data.code === 'link', 'garbage link refused', r.data);
  r = await call('POST', '/email/confirm', { body: { token: link.token } });
  ok(r.status === 200 && r.data.email === 'one@example.com' && r.data.username === 'mailtest1', 'confirm works logged out', r.data);
  r = await call('GET', '/me', { token: t1 });
  ok(r.data.me.email === 'one@example.com' && r.data.me.email_pending === null, 'email now on the account', r.data.me);
  r = await call('POST', '/email/confirm', { body: { token: link.token } });
  ok(r.status === 400, 'confirm link works once', r.data);

  // forgot password: by name, by email, unknown, no email, no bot check
  ipn = 2;
  r = await call('POST', '/password/forgot', { body: { name: 'MAILTEST1', turnstile: DUMMY } });
  ok(r.status === 200 && r.data.ok, 'forgot by username', r.data);
  await settle();
  const resetA = lastLink('one@example.com');
  ok(resetA && resetA.kind === 'reset' && inbox('one@example.com').at(-1).subject === 'Reset your Hitclub Forum password', 'reset email sent', resetA);
  r = await call('POST', '/password/forgot', { body: { name: 'ONE@example.com', turnstile: DUMMY } });
  await settle();
  const resetB = lastLink('one@example.com');
  ok(r.status === 200 && resetB.token !== resetA.token, 'forgot by email', r.data);
  const before = mail.sent.length;
  r = await call('POST', '/password/forgot', { body: { name: 'nobody-here', turnstile: DUMMY } });
  const r2 = await call('POST', '/password/forgot', { body: { name: 'nightowl', turnstile: DUMMY } });
  await settle();
  ok(r.status === 200 && r2.status === 200 && JSON.stringify(r.data.ok) === JSON.stringify(r2.data.ok) && mail.sent.length === before, 'unknown / no-email: same answer, nothing sent', [r.data, r2.data]);
  r = await call('POST', '/password/forgot', { body: { name: 'mailtest1' } });
  ok(r.status === 403, 'forgot needs the bot check', r.data);

  // resetting
  r = await call('POST', '/password/reset', { body: { token: resetA.token, password: 'brand-new-pass-1' } });
  ok(r.status === 400 && r.data.code === 'link', 'older reset link no longer works', r.data);
  r = await call('POST', '/password/reset', { body: { token: resetB.token, password: 'short' } });
  ok(r.status === 400 && r.data.code !== 'link', 'too-short password refused', r.data);
  r = await call('POST', '/password/reset', { body: { token: resetB.token, password: 'brand-new-pass-1' } });
  ok(r.status === 200 && r.data.token && r.data.me.username === 'mailtest1', 'reset works and logs in', r.data);
  const t2 = r.data.token;
  ok((await call('GET', '/me', { token: t1 })).data.me === null, 'old log-in ended');
  ok((await call('GET', '/me', { token: t2 })).data.me?.username === 'mailtest1', 'new log-in works');
  ok((await login('mailtest1', PASS)).error, 'old password refused');
  ok((await login('mailtest1', 'brand-new-pass-1')).token, 'new password works');
  r = await call('POST', '/password/reset', { body: { token: resetB.token, password: 'another-pass-22' } });
  ok(r.status === 400, 'reset link works once', r.data);

  // a few emails an hour per person: the 4th is quietly not sent
  const n = mail.sent.length;
  ipn = 3;
  r = await call('POST', '/password/forgot', { body: { name: 'mailtest1', turnstile: DUMMY } });
  await settle();
  ok(r.status === 200 && mail.sent.length === n, '4th email in an hour not sent', mail.sent.length - n);

  // your own email: add, resend, change, taken, same, remove
  sql("DELETE FROM hits WHERE kind LIKE 'mail%'");
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'owl@example.com', password: 'wrong-password' } });
  ok(r.status === 400 && /password/.test(r.data.error), 'needs your password', r.data);
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'owl@', password: PASS } });
  ok(r.status === 400, 'bad address refused', r.data);
  r = await call('POST', '/me/email', { body: { email: 'owl@example.com', password: PASS } });
  ok(r.status === 401, 'needs a log-in', r.data);
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'owl@example.com', password: PASS } });
  ok(r.status === 200 && r.data.me.email_pending === 'owl@example.com' && inbox('owl@example.com').length === 1, 'add email', r.data);
  const owlFirst = lastLink('owl@example.com');
  r = await call('POST', '/me/email/resend', { token: owl.token, body: {} });
  ok(r.status === 200 && inbox('owl@example.com').length === 2, 'send again', r.data);
  r = await call('POST', '/email/confirm', { body: { token: owlFirst.token } });
  ok(r.status === 400, 'only the newest confirm link works', r.data);
  r = await call('POST', '/email/confirm', { token: owl.token, body: { token: lastLink('owl@example.com').token } });
  ok(r.status === 200 && r.data.me?.email === 'owl@example.com', 'confirm while logged in updates me', r.data);
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'OWL@example.com', password: PASS } });
  ok(r.status === 400 && /already your email/.test(r.data.error), 'same address refused', r.data);
  sql("DELETE FROM hits WHERE kind LIKE 'mail%'");
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'one@example.com', password: PASS } });
  const takenLink = lastLink('one@example.com');
  r = await call('POST', '/email/confirm', { body: { token: takenLink.token } });
  ok(r.status === 409 && /mailtest1/.test(r.data.error), 'address on another account refused', r.data);
  ok((await call('GET', '/me', { token: owl.token })).data.me.email === 'owl@example.com', 'kept the old address');

  // a reset link stops working when the address changes, or the password is changed
  sql("DELETE FROM hits WHERE kind LIKE 'mail%'");
  await call('POST', '/password/forgot', { body: { name: 'nightowl', turnstile: DUMMY } });
  await settle();
  const owlReset = lastLink('owl@example.com');
  await call('POST', '/me/email', { token: owl.token, body: { email: 'owl2@example.com', password: PASS } });
  await call('POST', '/email/confirm', { body: { token: lastLink('owl2@example.com').token } });
  r = await call('POST', '/password/reset', { body: { token: owlReset.token, password: 'brand-new-pass-1' } });
  ok(owlReset.kind === 'reset' && r.status === 400, 'reset link dies with an address change', r.data);
  sql("DELETE FROM hits WHERE kind LIKE 'mail%'");
  await call('POST', '/password/forgot', { body: { name: 'nightowl', turnstile: DUMMY } });
  await settle();
  const owlReset2 = lastLink('owl2@example.com');
  r = await call('POST', '/me/password', { token: owl.token, body: { current: PASS, password: PASS } });
  ok(r.status === 200, 'password change', r.data);
  r = await call('POST', '/password/reset', { body: { token: owlReset2.token, password: 'brand-new-pass-1' } });
  ok(owlReset2.kind === 'reset' && r.status === 400, 'reset link dies with a password change', r.data);

  // a send that fails is reported
  sql("DELETE FROM hits WHERE kind LIKE 'mail%'");
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'fail@example.com', password: PASS } });
  ok(r.status === 502 && /Couldn’t send/.test(r.data.error), 'failed send reported', r.data);

  // removing
  r = await call('DELETE', '/me/email', { token: owl.token });
  ok(r.status === 200 && r.data.me.email === null && r.data.me.email_pending === null, 'take email off', r.data);
  const n2 = mail.sent.length;
  await call('POST', '/password/forgot', { body: { name: 'owl2@example.com', turnstile: DUMMY } });
  await settle();
  ok(mail.sent.length === n2, 'removed address gets nothing');

  // limits for everyone and per connection
  sql("DELETE FROM hits; INSERT INTO hits (kind, key, at) SELECT 'mail', '', " + Date.now() + " FROM (WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < 90) SELECT x FROM c)");
  r = await call('POST', '/password/forgot', { body: { name: 'mailtest1', turnstile: DUMMY } });
  ok(r.status === 429 && /a lot of email today/.test(r.data.error), 'daily cap for everyone', r.data);
  r = await call('POST', '/me/email', { token: owl.token, body: { email: 'owl3@example.com', password: PASS } });
  ok(r.status === 429, 'daily cap on adding too', r.data);
  sql('DELETE FROM hits');
  ipn = 9;
  for (let i = 0; i < 10; i++) await call('POST', '/password/forgot', { body: { name: 'nobody-' + i, turnstile: DUMMY } });
  r = await call('POST', '/password/forgot', { body: { name: 'nobody-x', turnstile: DUMMY } });
  ok(r.status === 429, '11th ask in an hour from one connection refused', r.data);
  sql('DELETE FROM hits');

  // expired links are cleared by the daily clean-up
  sql(`INSERT INTO email_links (token_hash, user_id, kind, email, created_at, expires_at) VALUES ('old-one', ${owl.me.id}, 'reset', 'x@example.com', 1, 2)`);
  const cron = await fetch(API + '/__scheduled?cron=23+4+*+*+*');
  await sleep(1500);
  ok(cron.status === 200 && sql("SELECT COUNT(*) AS n FROM email_links WHERE token_hash = 'old-one'")[0].n === 0, 'expired link cleaned up');

  // only the hash of a token is stored
  ok(sql('SELECT token_hash FROM email_links').every((x) => /^[0-9a-f]{64}$/.test(x.token_hash)), 'links stored as hashes');
} finally {
  mail.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
