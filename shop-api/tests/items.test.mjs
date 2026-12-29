// Checks the real merch list (merch/items.json), so a typo there shows up here and not at
// someone's checkout. Run with `npm test` in shop-api/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceCart } from '../src/shop.js';
import { variantId } from '../src/printful.js';
import { STRIPE_COUNTRIES } from './stripe-countries.mjs';

const file = new URL('../../merch/items.json', import.meta.url);
let catalog;

test('items.json is valid JSON', () => {
  catalog = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(Array.isArray(catalog.items), 'it needs an "items" list');
  assert.ok(Array.isArray(catalog.shipping), 'it needs a "shipping" list');
});

test('every item has what the page and checkout need', () => {
  const ids = new Set();
  for (const item of catalog.items) {
    assert.match(item.id || '', /^[a-z0-9-]+$/, `id "${item.id}": lowercase letters, numbers and hyphens`);
    assert.ok(!ids.has(item.id), `two items have the id "${item.id}"`);
    ids.add(item.id);
    assert.ok(String(item.name || '').trim(), `"${item.id}" needs a name`);
    assert.equal(typeof item.price, 'number', `"${item.id}": price is a number, like 12 or 12.5`);
    assert.ok(item.price >= 0 && Math.round(item.price * 100) === item.price * 100, `"${item.id}": price ${item.price}`);
    assert.ok(['us', 'pod'].includes(item.from), `"${item.id}": from is "us" or "pod"`);
    assert.ok(Array.isArray(item.sizes), `"${item.id}": sizes is a list ([] for none)`);
    if (item.sizeChart !== undefined) {
      const rows = item.sizeChart.rows;
      assert.ok(Array.isArray(rows) && rows.length, `"${item.id}": sizeChart needs a list of rows`);
      for (const row of rows) {
        assert.ok(String(row.name || '').trim(), `"${item.id}": every sizeChart row needs a name`);
        for (const [size, value] of Object.entries(row.in || {})) {
          assert.ok(item.sizes.includes(size), `"${item.id}": sizeChart ${row.name} has "${size}", which isn't in sizes`);
          const numbers = Array.isArray(value) ? value : [value];
          assert.ok(numbers.length && numbers.every((n) => typeof n === 'number' && n > 0),
            `"${item.id}": sizeChart ${row.name} ${size} should be inches, like 20.75 or [38, 41]`);
        }
        for (const size of item.sizes) {
          assert.ok(size in (row.in || {}), `"${item.id}": sizeChart ${row.name} has nothing for ${size}`);
        }
      }
    }
    if (item.printful !== undefined) {
      assert.equal(item.from, 'pod', `"${item.id}": printful is only for "pod" items`);
      for (const size of item.sizes.length ? item.sizes : ['']) {
        assert.ok(variantId(item, size), `"${item.id}": printful needs a variant ID (a number)${size && ` for ${size}`}`);
      }
    }
    assert.ok(Array.isArray(item.photos), `"${item.id}": photos is a list`);
    for (const photo of item.photos) {
      assert.doesNotThrow(() => readFileSync(new URL(`../../assets/merch/${photo}`, import.meta.url)),
        `"${item.id}": no file assets/merch/${photo}`);
    }
  }
});

test('every shipping country is one Stripe takes, and in one region only', () => {
  const seen = new Map();
  for (const region of catalog.shipping) {
    assert.ok(String(region.name || '').trim(), 'every region needs a name');
    for (const code of region.countries) {
      assert.ok(STRIPE_COUNTRIES.has(code), `${region.name}: Stripe doesn't ship to "${code}" (check the code)`);
      assert.ok(!seen.has(code), `"${code}" is in both ${seen.get(code)} and ${region.name}`);
      seen.set(code, region.name);
    }
    if (region.mailFrom !== undefined) {
      assert.ok(['US', 'CA'].includes(region.mailFrom), `${region.name}: mailFrom is "US" or "CA", not "${region.mailFrom}"`);
    }
    if (region.label !== undefined) {
      assert.ok(typeof region.label === 'string' && region.label.trim(), `${region.name}: label should be some text`);
    }
    for (const [from, rate] of Object.entries(region.rates || {})) {
      assert.ok(['us', 'pod'].includes(from), `${region.name}: rates are for "us" or "pod", not "${from}"`);
      for (const k of ['first', 'extra']) {
        assert.ok(typeof rate[k] === 'number' && rate[k] >= 0, `${region.name}: ${from}.${k} should be a number`);
      }
    }
  }
});

test('a cart with one of everything can be priced for every region', () => {
  const items = catalog.items
    .filter((i) => !i.soldOut && i.price > 0)
    .map((i) => ({ id: i.id, size: i.sizes[0] || '', qty: 1 }));
  for (const region of catalog.shipping) {
    const p = priceCart(catalog, { country: region.countries[0], items }, { allowDrafts: true });
    assert.ok(p.shipping > 0, `${region.name}: no shipping charged`);
  }
});
