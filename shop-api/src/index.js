/* Hitclub shop API: turns a cart from hitclubrecords.com/merch/ into a Stripe Checkout
 * page with the right shipping charge for the buyer's country.
 *
 *   POST /checkout  { country: 'US', items: [{ id, size, qty }] }
 *                   → { url } of Stripe's checkout page, or { error } for the buyer
 *   GET  /          → { ok: true } (to check it's up)
 *
 * Items, prices and the shipping table come from the site's merch/items.json (SITE_URL),
 * so a change there needs no deploy here. See "Merch" in the site's README.md.
 */
import { priceCart, sessionParams, formEncode, ShopError } from './shop.js';

// The Stripe API version this code was written against.
const STRIPE_VERSION = '2026-11-18.endive';

const BROKEN = "Checkout isn't working right now. Try again in a minute, or email HQ@hitclubrecords.com.";

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(env, origin);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const { pathname } = new URL(request.url);
    try {
      if (pathname === '/' && request.method === 'GET') return json({ ok: true }, 200, cors);
      if (pathname === '/checkout' && request.method === 'POST') {
        if (!cors['Access-Control-Allow-Origin']) throw new ShopError('Not allowed.', 403);
        return json(await checkout(request, env), 200, cors);
      }
      return json({ error: 'Not found.' }, 404, cors);
    } catch (err) {
      if (err instanceof ShopError) return json({ error: err.message }, err.status, cors);
      console.error('checkout failed:', err && err.stack ? err.stack : err);
      const detail = env.SHOW_ERRORS === 'true' && err && err.message ? ` (${err.message})` : '';
      return json({ error: BROKEN + detail }, 500, cors);
    }
  },
};

async function checkout(request, env) {
  if (!env.STRIPE_SECRET_KEY) throw new ShopError("The shop isn't open yet.", 503);

  const text = await request.text();
  if (text.length > 20000) throw new ShopError("That's too big an order for one checkout. Email HQ@hitclubrecords.com.");
  let cart;
  try {
    cart = JSON.parse(text);
  } catch {
    throw new ShopError('Something went wrong with your cart. Reload the page and try again.');
  }

  const siteUrl = (env.SITE_URL || '').replace(/\/+$/, '');
  const catalog = await loadCatalog(siteUrl);
  const priced = priceCart(catalog, cart, { allowDrafts: env.ALLOW_DRAFTS === 'true' });
  const params = sessionParams(priced, {
    siteUrl,
    currency: catalog.currency || 'usd',
    tax: env.STRIPE_TAX === 'true',
  });

  const stripeApi = (env.STRIPE_API || 'https://api.stripe.com').replace(/\/+$/, '');
  const res = await fetch(`${stripeApi}/v1/checkout/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Stripe-Version': STRIPE_VERSION,
    },
    body: formEncode(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    const why = data.error ? `${data.error.type || ''} ${data.error.code || ''}: ${data.error.message || ''}` : `HTTP ${res.status}`;
    throw new Error(`Stripe refused the checkout: ${why}`);
  }
  return { url: data.url };
}

// merch/items.json from the site. Cloudflare keeps a copy for a minute.
async function loadCatalog(siteUrl) {
  if (!siteUrl) throw new Error('SITE_URL is not set');
  const res = await fetch(`${siteUrl}/merch/items.json`, { cf: { cacheTtl: 60, cacheEverything: true } });
  if (!res.ok) throw new Error(`items.json: HTTP ${res.status}`);
  const catalog = await res.json();
  if (!catalog || !Array.isArray(catalog.items)) throw new Error('items.json has no items list');
  return catalog;
}

function corsHeaders(env, origin) {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
