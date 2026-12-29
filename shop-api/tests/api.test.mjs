// The shop API as a running Worker (`wrangler dev` on port 8791), with a stand-in for
// the site (items.json), Stripe and Printful on port 8798, so no real keys are needed
// and nothing reaches Stripe or Printful. Run with `npm test` in shop-api/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
import { CATALOG, paidSession } from './fixture.mjs';

const API_DIR = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8791;
const API = `http://localhost:${PORT}`;
const STANDIN = 8798;
const ORIGIN = 'http://localhost:8095';

const calls = []; // what the Worker sent to the stand-in Stripe
let stripeFails = false;
const WEBHOOK_SECRET = 'whsec_standin';
const drafts = new Map(); // orders the stand-in Printful holds, by external_id
const printfulCalls = [];
let printfulDown = false;

const standin = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/merch/items.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(CATALOG));
    return;
  }
  if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      calls.push({ headers: req.headers, form: new URLSearchParams(body) });
      res.writeHead(stripeFails ? 400 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(stripeFails
        ? { error: { type: 'invalid_request_error', message: 'Made-up failure' } }
        : { id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' }));
    });
    return;
  }
  if (req.url.startsWith('/orders')) {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      printfulCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization });
      const answer = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (printfulDown) return answer(500, { error: { message: 'Made-up outage' } });
      if (req.method === 'GET') return answer(drafts.has(decodeURIComponent(req.url.split('@')[1])) ? 200 : 404, {});
      const order = JSON.parse(body);
      drafts.set(order.external_id, order);
      return answer(200, { result: { status: 'draft' } });
    });
    return;
  }
  res.writeHead(404).end();
});

let worker = null;
const up = () => fetch(API + '/').then((r) => r.ok, () => false);

function stopWorker() {
  if (!worker) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(worker.pid), '/T', '/F'], { stdio: 'ignore' });
  else try { process.kill(-worker.pid, 'SIGTERM'); } catch { /* already gone */ }
  worker = null;
}

before(async () => {
  if (await up()) throw new Error(`Something is already answering on port ${PORT}. Stop it and run the tests again.`);
  await new Promise((resolve) => standin.listen(STANDIN, resolve));
  // --var settings win over .dev.vars, so your own local settings don't change the tests.
  const vars = {
    SITE_URL: `http://localhost:${STANDIN}`,
    STRIPE_API: `http://localhost:${STANDIN}`,
    STRIPE_SECRET_KEY: 'sk_test_standin',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    PRINTFUL_API: `http://localhost:${STANDIN}`,
    PRINTFUL_TOKEN: 'printful_standin',
    ALLOWED_ORIGINS: ORIGIN,
    ALLOW_DRAFTS: 'false',
    SHOW_ERRORS: 'false',
  };
  const command = [`npx wrangler dev --port ${PORT} --show-interactive-dev-session=false`,
    ...Object.entries(vars).map(([k, v]) => `--var ${k}:${v}`)].join(' ');
  let log = '';
  worker = spawn(command, {
    cwd: API_DIR, shell: true, env: { ...process.env, CI: '1' },
    stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32',
  });
  worker.stdout.on('data', (d) => { log += d; });
  worker.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 180; i++) {
    if (await up()) return;
    if (worker.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  stopWorker();
  throw new Error('The test API didn’t start:\n' + log.slice(-3000));
});

after(() => {
  stopWorker();
  standin.close();
});

const post = (body, origin = ORIGIN) => fetch(API + '/checkout', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('a good cart gets a Stripe checkout address', async () => {
  calls.length = 0;
  const res = await post({ country: 'US', items: [{ id: 'cd', size: '', qty: 2 }, { id: 'tee', size: 'M', qty: 1 }] });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.deepEqual(await res.json(), { url: 'https://checkout.stripe.com/c/pay/cs_test_123' });

  assert.equal(calls.length, 1);
  const { headers, form } = calls[0];
  assert.equal(headers.authorization, 'Bearer sk_test_standin');
  assert.match(headers['stripe-version'], /^\d{4}-\d\d-\d\d\.\w+$/);
  assert.equal(form.get('mode'), 'payment');
  assert.equal(form.get('success_url'), `http://localhost:${STANDIN}/merch/thanks/?session_id={CHECKOUT_SESSION_ID}`);
  assert.equal(form.get('line_items[0][quantity]'), '2');
  assert.equal(form.get('line_items[0][price_data][unit_amount]'), '1200');
  assert.equal(form.get('line_items[1][price_data][product_data][name]'), 'Logo tee (T-shirt) — M');
  assert.equal(form.get('line_items[1][price_data][product_data][metadata][size]'), 'M');
  assert.equal(form.get('shipping_address_collection[allowed_countries][0]'), 'US');
  assert.equal(form.get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'), String(700 + 600));
  assert.equal(form.get('metadata[print_on_demand]'), '1× Logo tee (T-shirt) — M');
  assert.equal(form.has('automatic_tax[enabled]'), false);
});

test('prices come from items.json, not from the browser', async () => {
  calls.length = 0;
  const res = await post({ country: 'US', items: [{ id: 'cd', size: '', qty: 1, price: 0.01, unit: 1 }] });
  assert.equal(res.status, 200);
  assert.equal(calls[0].form.get('line_items[0][price_data][unit_amount]'), '1200');
});

test('bad carts get a message for the buyer and never reach Stripe', async () => {
  calls.length = 0;
  const cases = [
    [{ country: 'US', items: [] }, /empty/],
    [{ country: 'FR', items: [{ id: 'cd', size: '', qty: 1 }] }, /don't ship to that country/],
    [{ country: 'US', items: [{ id: 'tee', size: '', qty: 1 }] }, /Pick a size/],
    [{ country: 'US', items: [{ id: 'gone', size: 'M', qty: 1 }] }, /sold out/],
    [{ country: 'US', items: [{ id: 'draft', size: '', qty: 1 }] }, /isn't for sale anymore/],
    [{ country: 'CA', items: [{ id: 'tee', size: 'S', qty: 1 }] }, /can't ship "Logo tee" to Canada/],
    ['not json', /Reload the page/],
  ];
  for (const [body, pattern] of cases) {
    const res = await post(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match((await res.json()).error, pattern);
  }
  assert.equal(calls.length, 0);
});

test('only the site itself can start a checkout', async () => {
  const good = { country: 'US', items: [{ id: 'cd', size: '', qty: 1 }] };
  const other = await post(good, 'https://example.com');
  assert.equal(other.status, 403);
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  assert.equal((await post(good, null)).status, 403);

  const pre = await fetch(API + '/checkout', { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
});

test('when Stripe refuses, the buyer gets a plain message', async () => {
  stripeFails = true;
  try {
    const res = await post({ country: 'US', items: [{ id: 'cd', size: '', qty: 1 }] });
    assert.equal(res.status, 500);
    const { error } = await res.json();
    assert.match(error, /Checkout isn't working right now/);
    assert.doesNotMatch(error, /Made-up failure/);
  } finally {
    stripeFails = false;
  }
});

test('other addresses and methods are not found', async () => {
  assert.equal((await fetch(API + '/nope')).status, 404);
  assert.equal((await fetch(API + '/checkout')).status, 404);
});

// Send the Worker a message the way Stripe does.
function stripeSays(session, { type = 'checkout.session.completed', secret = WEBHOOK_SECRET } = {}) {
  const body = JSON.stringify({ type, data: { object: session } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return fetch(API + '/stripe-webhook', { method: 'POST', headers: { 'Stripe-Signature': `t=${t},v1=${v1}` }, body });
}
const freshPrintful = () => { drafts.clear(); printfulCalls.length = 0; };

test('a paid shirt order becomes one Printful draft, never confirmed, even when Stripe repeats itself', async () => {
  freshPrintful();
  const first = await stripeSays(paidSession());
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { draft: 'created' });
  assert.deepEqual(await (await stripeSays(paidSession())).json(), { draft: 'already there' });

  assert.equal(drafts.size, 1);
  assert.deepEqual([...drafts.values()][0].items, [{ sync_variant_id: 102, quantity: 2 }]);
  const posts = printfulCalls.filter((c) => c.method === 'POST');
  assert.deepEqual(posts.map((c) => c.url), ['/orders?confirm=false']);
  assert.ok(printfulCalls.every((c) => c.auth === 'Bearer printful_standin' && !/confirm(?!=false)/.test(c.url)));
});

test('forged messages, unpaid checkouts, CD-only orders and other events never reach Printful', async () => {
  freshPrintful();
  assert.equal((await stripeSays(paidSession(), { secret: 'whsec_wrong' })).status, 400);
  assert.equal((await fetch(API + '/stripe-webhook', { method: 'POST', body: '{}' })).status, 400);
  const cdOnly = { ...paidSession(), metadata: { mail_from_usa: '1× Test Comp (CD)' } };
  for (const res of [
    await stripeSays({ ...paidSession(), payment_status: 'unpaid' }),
    await stripeSays(cdOnly),
    await stripeSays(paidSession(), { type: 'checkout.session.expired' }),
  ]) assert.equal(res.status, 200);
  assert.equal(printfulCalls.length, 0);
});

test('when Printful is down Stripe is told to try again, and the retry works', async () => {
  freshPrintful();
  printfulDown = true;
  try {
    assert.equal((await stripeSays(paidSession())).status, 500);
  } finally {
    printfulDown = false;
  }
  assert.equal(drafts.size, 0);
  assert.deepEqual(await (await stripeSays(paidSession(), { type: 'checkout.session.async_payment_succeeded' })).json(), { draft: 'created' });
});
