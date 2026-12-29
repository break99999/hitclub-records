// The shop's rules on their own (src/shop.js): prices, shipping, and what goes to Stripe.
// Run with `npm test` in shop-api/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceCart, sessionParams, formEncode, shippingCountries, MAX_QTY, MAX_LINES } from '../src/shop.js';
import { CATALOG } from './fixture.mjs';

const cart = (items, country = 'US') => ({ country, items });
const fails = (c, pattern, opts) => assert.throws(() => priceCart(CATALOG, c, opts), pattern);

test('prices a mixed cart and charges shipping per package', () => {
  const p = priceCart(CATALOG, cart([
    { id: 'cd', size: '', qty: 2 },
    { id: 'tee', size: 'L', qty: 1 },
    { id: 'tape', size: '', qty: 1 },
  ]));
  assert.equal(p.subtotal, 2 * 1200 + 2500 + 850);
  // Shipped by us: 3 things = 6 + 1 + 1. Printed to order: 1 shirt = 6.
  assert.equal(p.shipping, 800 + 600);
  assert.equal(p.country, 'US');
  assert.deepEqual(p.lines.map((l) => [l.label, l.qty, l.unit]), [
    ['Test Comp (CD)', 2, 1200],
    ['Logo tee (T-shirt) — L', 1, 2500],
    ['Tape (Cassette)', 1, 850],
  ]);
});

test('extra shirts cost the extra rate, including half dollars', () => {
  const p = priceCart(CATALOG, cart([{ id: 'tee', size: 'S', qty: 1 }, { id: 'tee', size: 'M', qty: 2 }]));
  assert.equal(p.shipping, 600 + 250 * 2);
});

test('the same thing twice becomes one line', () => {
  const p = priceCart(CATALOG, cart([{ id: 'cd', size: '', qty: 1 }, { id: 'cd', size: '', qty: 3 }]));
  assert.equal(p.lines.length, 1);
  assert.equal(p.lines[0].qty, 4);
});

test('country codes are case-insensitive; unknown countries are refused', () => {
  assert.equal(priceCart(CATALOG, cart([{ id: 'cd', size: '', qty: 1 }], 'us')).country, 'US');
  fails(cart([{ id: 'cd', size: '', qty: 1 }], 'FR'), /don't ship to that country/);
  fails(cart([{ id: 'cd', size: '', qty: 1 }], ''), /don't ship to that country/);
  fails(cart([{ id: 'cd', size: '', qty: 1 }], 'USA'), /don't ship to that country/);
});

test('a country without a rate for something names it', () => {
  const p = priceCart(CATALOG, cart([{ id: 'cd', size: '', qty: 2 }], 'CA'));
  assert.equal(p.shipping, 1500 + 300);
  fails(cart([{ id: 'cd', size: '', qty: 1 }, { id: 'tee', size: 'M', qty: 1 }], 'CA'), /can't ship "Logo tee" to Canada/);
});

test('sizes: required where there are sizes, refused where there are none', () => {
  fails(cart([{ id: 'tee', size: '', qty: 1 }]), /Pick a size for "Logo tee"/);
  fails(cart([{ id: 'tee', size: 'XXL', qty: 1 }]), /Pick a size/);
  fails(cart([{ id: 'cd', size: 'L', qty: 1 }]), /doesn't come in sizes/);
});

test('quantities must be whole numbers from 1 up to the limit', () => {
  for (const qty of [0, -1, 1.5, 'two', null, undefined]) fails(cart([{ id: 'cd', size: '', qty }]), /how many/);
  fails(cart([{ id: 'cd', size: '', qty: MAX_QTY + 1 }]), /up to 10/);
  fails(cart([{ id: 'cd', size: '', qty: MAX_QTY }, { id: 'cd', size: '', qty: 1 }]), /up to 10/);
});

test('refuses things that are not for sale', () => {
  fails(cart([{ id: 'nope', size: '', qty: 1 }]), /isn't for sale anymore/);
  fails(cart([{ id: 'draft', size: '', qty: 1 }]), /isn't for sale anymore/);
  fails(cart([{ id: 'gone', size: 'M', qty: 1 }]), /"Old shirt" is sold out/);
  fails(cart([{ id: 'soon', size: '', qty: 1 }]), /"Vinyl" isn't for sale yet/);
  assert.equal(priceCart(CATALOG, cart([{ id: 'draft', size: '', qty: 1 }]), { allowDrafts: true }).subtotal, 500);
});

test('refuses empty and oversized carts', () => {
  fails(cart([]), /empty/);
  fails({}, /empty/);
  fails(null, /empty/);
  fails(cart(Array.from({ length: MAX_LINES + 1 }, () => ({ id: 'cd', size: '', qty: 1 }))), /more than 20/);
});

test('the Stripe session: line items, one shipping rate, address in that country', () => {
  const priced = priceCart(CATALOG, cart([{ id: 'cd', size: '', qty: 2 }, { id: 'tee', size: 'L', qty: 1 }]));
  const s = sessionParams(priced, { siteUrl: 'https://hitclubrecords.com/' });
  assert.equal(s.mode, 'payment');
  assert.equal(s.success_url, 'https://hitclubrecords.com/merch/thanks/?session_id={CHECKOUT_SESSION_ID}');
  assert.equal(s.cancel_url, 'https://hitclubrecords.com/merch/#cart');
  assert.deepEqual(s.shipping_address_collection, { allowed_countries: ['US'] });
  assert.equal(s.shipping_options.length, 1);
  assert.deepEqual(s.shipping_options[0].shipping_rate_data, {
    display_name: 'Shipping to the US',
    type: 'fixed_amount',
    fixed_amount: { amount: 700 + 600, currency: 'usd' },
  });
  assert.deepEqual(s.line_items[0], {
    quantity: 2,
    price_data: {
      currency: 'usd',
      unit_amount: 1200,
      product_data: {
        name: 'Test Comp (CD)',
        metadata: { item: 'cd' },
        images: ['https://hitclubrecords.com/assets/merch/cd.webp'],
      },
    },
  });
  assert.deepEqual(s.line_items[1].price_data.product_data, { name: 'Logo tee (T-shirt) — L', metadata: { item: 'tee', size: 'L' } });
  assert.equal(s.metadata.mail_from_usa, '2× Test Comp (CD)');
  assert.equal(s.metadata.mail_from_canada, undefined);
  assert.equal(s.metadata.print_on_demand, '1× Logo tee (T-shirt) — L');
  assert.equal(s.payment_intent_data.description, 'Hitclub merch (mail from the US): 2× Test Comp (CD), 1× Logo tee (T-shirt) — L');
  assert.equal(s.automatic_tax, undefined);
});

test('a region with mailFrom "CA" says the CDs mail from Canada', () => {
  const priced = priceCart(CATALOG, { country: 'CA', items: [{ id: 'cd', size: '', qty: 2 }, { id: 'tape', size: '', qty: 1 }] });
  assert.equal(priced.mailFrom, 'CA');
  assert.equal(priced.shipping, 1500 + 300 + 300);
  const s = sessionParams(priced, { siteUrl: 'https://hitclubrecords.com' });
  assert.equal(s.metadata.mail_from_canada, '2× Test Comp (CD), 1× Tape (Cassette)');
  assert.equal(s.metadata.mail_from_usa, undefined);
  assert.equal(s.payment_intent_data.metadata.mail_from_canada, s.metadata.mail_from_canada);
  assert.match(s.payment_intent_data.description, /^Hitclub merch \(mail from Canada\): 2× Test Comp/);
});

test('no mail-from note when nothing in the order is mailed by us', () => {
  const s = sessionParams(priceCart(CATALOG, cart([{ id: 'tee', size: 'M', qty: 1 }])), { siteUrl: 'https://hitclubrecords.com' });
  assert.deepEqual(Object.keys(s.metadata), ['print_on_demand', 'pod_1']);
  assert.deepEqual(Object.keys(s.payment_intent_data.metadata), ['print_on_demand']);
  assert.equal(s.payment_intent_data.description, 'Hitclub merch: 1× Logo tee (T-shirt) — M');
});

test('no pictures for Stripe when the site is this computer; tax only when asked', () => {
  const priced = priceCart(CATALOG, cart([{ id: 'cd', size: '', qty: 1 }]));
  const s = sessionParams(priced, { siteUrl: 'http://localhost:8095', tax: true });
  assert.equal(s.line_items[0].price_data.product_data.images, undefined);
  assert.deepEqual(s.automatic_tax, { enabled: true });
});

test('form encoding uses Stripe-style brackets', () => {
  const body = formEncode({ a: 1, b: { c: 'x y', d: [{ e: true }, { e: false }] }, skip: undefined, none: null });
  assert.equal(body.toString(), 'a=1&b%5Bc%5D=x+y&b%5Bd%5D%5B0%5D%5Be%5D=true&b%5Bd%5D%5B1%5D%5Be%5D=false');
});

test('lists every country in the shipping table', () => {
  assert.deepEqual(shippingCountries(CATALOG), ['US', 'CA']);
});
