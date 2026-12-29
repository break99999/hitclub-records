/* The shop's rules, kept apart from the web server so the tests can run them directly.
 *
 * The catalog is merch/items.json from the site: the items, their prices, and the
 * shipping table. Prices and shipping are always worked out here from the catalog,
 * never taken from the browser.
 */

import { podNotes } from './printful.js';

export const MAX_LINES = 20; // different things in one order
export const MAX_QTY = 10; // of any one thing

export class ShopError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const toCents = (dollars) => Math.round(Number(dollars) * 100);

const clean = (v) => (v == null ? '' : String(v).trim());

// The name a line shows on Stripe's checkout page, the receipt and the dashboard.
export function lineLabel(item, size) {
  const kind = clean(item.kind);
  let label = clean(item.name);
  if (kind && !label.toLowerCase().includes(kind.toLowerCase())) label += ` (${kind})`;
  if (size) label += ` — ${size}`;
  return label;
}

export function findRegion(catalog, country) {
  return (catalog.shipping || []).find((r) => (r.countries || []).includes(country)) || null;
}

// Every country the shipping table covers.
export function shippingCountries(catalog) {
  return [...new Set((catalog.shipping || []).flatMap((r) => r.countries || []))];
}

/* Check a cart against the catalog and price it.
 * cart: { country: 'US', items: [{ id, size, qty }] }
 * Returns { country, region, lines, subtotal, shipping, groups } (amounts in cents),
 * or throws a ShopError with a message for the buyer. */
export function priceCart(catalog, cart, { allowDrafts = false } = {}) {
  const raw = cart && Array.isArray(cart.items) ? cart.items : [];
  if (!raw.length) throw new ShopError('Your cart is empty.');
  if (raw.length > MAX_LINES) {
    throw new ShopError(`That's more than ${MAX_LINES} different things in one order. Email HQ@hitclubrecords.com for big orders.`);
  }

  const byId = new Map((catalog.items || []).map((item) => [item.id, item]));
  const merged = new Map();

  for (const entry of raw) {
    const item = byId.get(clean(entry && entry.id));
    if (!item || (item.draft && !allowDrafts)) {
      throw new ShopError("Something in your cart isn't for sale anymore. Take it out and try again.");
    }
    const unit = toCents(item.price);
    if (!Number.isFinite(unit) || unit <= 0) throw new ShopError(`"${item.name}" isn't for sale yet.`);
    if (item.soldOut) throw new ShopError(`"${item.name}" is sold out. Take it out of your cart and try again.`);

    const sizes = Array.isArray(item.sizes) ? item.sizes.map(clean).filter(Boolean) : [];
    const size = clean(entry.size);
    if (sizes.length && !sizes.includes(size)) throw new ShopError(`Pick a size for "${item.name}".`);
    if (!sizes.length && size) throw new ShopError(`"${item.name}" doesn't come in sizes.`);

    const qty = Number(entry.qty);
    if (!Number.isInteger(qty) || qty < 1) throw new ShopError(`Check how many "${item.name}" you want.`);

    const key = `${item.id}\u0000${size}`;
    const line = merged.get(key) || { item, size, qty: 0, unit, label: lineLabel(item, size) };
    line.qty += qty;
    if (line.qty > MAX_QTY) throw new ShopError(`You can get up to ${MAX_QTY} of "${line.label}" in one order.`);
    merged.set(key, line);
  }

  const country = clean(cart.country).toUpperCase();
  const region = /^[A-Z]{2}$/.test(country) ? findRegion(catalog, country) : null;
  if (!region) throw new ShopError("We don't ship to that country yet. Email HQ@hitclubrecords.com and we'll see what we can do.");

  const lines = [...merged.values()];

  // Things that ship from the same place go in one package: the first one costs
  // `first`, each one after it `extra`.
  const groups = new Map();
  for (const line of lines) {
    const from = clean(line.item.from) || 'us';
    const g = groups.get(from) || { from, count: 0, lines: [] };
    g.count += line.qty;
    g.lines.push(line);
    groups.set(from, g);
  }

  let shipping = 0;
  for (const g of groups.values()) {
    const rate = region.rates && region.rates[g.from];
    if (!rate) {
      const names = g.lines.map((l) => `"${l.item.name}"`).join(', ');
      throw new ShopError(`We can't ship ${names} to ${region.name} yet. Take it out of your cart, or email HQ@hitclubrecords.com.`);
    }
    g.cost = toCents(rate.first) + toCents(rate.extra || 0) * (g.count - 1);
    shipping += g.cost;
  }

  const subtotal = lines.reduce((sum, l) => sum + l.unit * l.qty, 0);
  // Where the things we mail ourselves go out from for this region: "US" or "CA".
  const mailFrom = clean(region.mailFrom).toUpperCase() || 'US';
  return { country, region, mailFrom, lines, subtotal, shipping, groups: [...groups.values()] };
}

const cut = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);
const listLines = (lines) => lines.map((l) => `${l.qty}× ${l.label}`).join(', ');

// Who mails our own things, by the region's mailFrom.
const MAILERS = { US: { key: 'mail_from_usa', name: 'the US' }, CA: { key: 'mail_from_canada', name: 'Canada' } };
const mailer = (code) => MAILERS[code] || { key: `mail_from_${code.toLowerCase()}`, name: code };

// What one group of the order is called in the dashboard's order notes.
const groupKey = (from, mailFrom) => (from === 'us' ? mailer(mailFrom).key : from === 'pod' ? 'print_on_demand' : `ship_${from}`);

/* The Checkout Session to create on Stripe for a priced cart. */
export function sessionParams(priced, { siteUrl, currency = 'usd', tax = false }) {
  const site = siteUrl.replace(/\/+$/, '');
  const pictures = site.startsWith('https://'); // Stripe can't load pictures from this computer

  const mailFrom = priced.mailFrom || 'US';
  const metadata = {};
  for (const g of priced.groups) {
    metadata[groupKey(g.from, mailFrom)] = cut(listLines(g.lines), 500);
  }
  // The payments list shows the description, so it says who mails it too.
  const mailNote = priced.groups.some((g) => g.from === 'us') ? ` (mail from ${mailer(mailFrom).name})` : '';

  const params = {
    mode: 'payment',
    success_url: `${site}/merch/thanks/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/merch/#cart`,
    line_items: priced.lines.map((l) => {
      const photo = (l.item.photos || []).map(clean).find(Boolean);
      const product = { name: l.label, metadata: { item: l.item.id } };
      if (l.size) product.metadata.size = l.size;
      if (pictures && photo) product.images = [new URL('assets/merch/' + photo, site + '/').href];
      return {
        quantity: l.qty,
        price_data: { currency, unit_amount: l.unit, product_data: product },
      };
    }),
    // The shipping charge was worked out for this country, so the address has to be in it.
    shipping_address_collection: { allowed_countries: [priced.country] },
    shipping_options: [
      {
        shipping_rate_data: {
          display_name: `Shipping to ${priced.region.name}`,
          type: 'fixed_amount',
          fixed_amount: { amount: priced.shipping, currency },
        },
      },
    ],
    payment_intent_data: {
      description: cut(`Hitclub merch${mailNote}: ${listLines(priced.lines)}`, 1000),
      metadata,
    },
    // The webhook reads the pod_ notes; they stay off the payment, where people read the rest.
    metadata: { ...metadata, ...podNotes(priced.lines) },
  };
  if (tax) params.automatic_tax = { enabled: true };
  return params;
}

/* Stripe's API takes form fields with brackets: line_items[0][price_data][currency]=usd. */
export function formEncode(value, prefix = '', out = new URLSearchParams()) {
  if (value == null) return out;
  if (Array.isArray(value)) {
    value.forEach((v, i) => formEncode(v, `${prefix}[${i}]`, out));
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  } else {
    out.append(prefix, String(value));
  }
  return out;
}
