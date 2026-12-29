// Paid orders → Printful drafts (src/printful.js), with a made-up Printful.
// Run with `npm test` in shop-api/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyStripe, podNotes, readPodNotes, draftOrder, sendDraft } from '../src/printful.js';
import { priceCart } from '../src/shop.js';
import { CATALOG, paidSession } from './fixture.mjs';

const SECRET = 'whsec_test';
const NOW = 1_800_000_000_000;
const sign = (body, secret = SECRET, t = NOW / 1000) =>
  `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

test('Stripe signatures: good ones pass; forged, changed, old and missing ones do not', async () => {
  const ok = (body, header) => verifyStripe(body, header, SECRET, NOW);
  assert.equal(await ok('{}', sign('{}')), true);
  assert.equal(await ok('{}', sign('{}', 'other').replace(',', `,v1=${'0'.repeat(64)},`) + ',' + sign('{}').split(',')[1]), true);
  assert.equal(await ok('{"a":1}', sign('{}')), false);
  assert.equal(await ok('{}', sign('{}', 'whsec_wrong')), false);
  assert.equal(await ok('{}', sign('{}', SECRET, NOW / 1000 - 301)), false);
  for (const h of [null, '', 'nonsense', 't=,v1=', `t=${NOW / 1000}`]) assert.equal(await ok('{}', h), false);
});

test('shirts are noted on the session and read back; CDs are not', () => {
  const { lines } = priceCart(CATALOG, { country: 'US', items: [
    { id: 'cd', size: '', qty: 1 }, { id: 'tee', size: 'M', qty: 2 }, { id: 'tee', size: 'L', qty: 1 },
  ] });
  const notes = podNotes(lines);
  assert.deepEqual(notes, { pod_1: 'tee|M|2', pod_2: 'tee|L|1' });
  assert.deepEqual(readPodNotes({ print_on_demand: 'x', ...notes }), [
    { id: 'tee', size: 'M', qty: 2 }, { id: 'tee', size: 'L', qty: 1 },
  ]);
});

test('the draft has the right variants, address and the payment ID', () => {
  assert.deepEqual(draftOrder(paidSession(), CATALOG), {
    external_id: 'pi_3TestTestTestTestTestTes',
    recipient: {
      name: 'Test Buyer', address1: '1 Test St', address2: 'Apt 2', city: 'Testville',
      country_code: 'US', zip: '06510', email: 'buyer@example.com', state_code: 'CT',
    },
    items: [{ sync_variant_id: 102, quantity: 2 }],
  });
});

test('outside the state-code countries, the state goes as text and blanks are left out', () => {
  const s = paidSession();
  s.collected_information.shipping_details.address = { line1: '1 Rd', line2: null, city: 'Cork', state: 'County Cork', postal_code: '', country: 'IE' };
  const { recipient } = draftOrder(s, CATALOG);
  assert.equal(recipient.state_name, 'County Cork');
  for (const k of ['state_code', 'address2', 'zip']) assert.equal(k in recipient, false);
});

test('an order that cannot be made says why', () => {
  const broken = (change, pattern) => {
    const s = paidSession();
    change(s);
    assert.throws(() => draftOrder(s, CATALOG), pattern);
  };
  broken((s) => { s.metadata.pod_1 = 'tee|S|1'; }, /no Printful variant ID.*"tee" S/);
  broken((s) => { s.metadata.pod_1 = 'nope|M|1'; }, /no Printful variant ID.*"nope"/);
  broken((s) => { delete s.metadata.pod_1; }, /no pod_ notes/);
  broken((s) => { s.collected_information = null; }, /no shipping address/);
  broken((s) => { s.payment_intent = null; }, /payment ID/);
});

test('two messages at once: the refused second one counts as already there', async () => {
  const answers = [404, 400, 200];
  const fetcher = async () => new Response('{}', { status: answers.shift() });
  assert.equal(await sendDraft({ external_id: 'pi_1' }, { token: 't', fetcher }), 'already there');
  assert.equal(answers.length, 0);
});
