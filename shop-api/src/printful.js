/* Paid orders → Printful drafts. Kept apart from the web server so the tests can run it
 * directly.
 *
 * Drafts only: nothing here ever confirms an order. Printful charges for an order when
 * someone confirms it in Printful, and not before.
 */

// How old a Stripe message may be, in seconds (Stripe's own libraries use the same).
const MAX_AGE = 300;

const clean = (v) => (v == null ? '' : String(v).trim());

/* Is this message really from Stripe? `header` is its Stripe-Signature:
 * "t=1700000000,v1=hex…" (with more than one v1 while a secret is being replaced). */
export async function verifyStripe(body, header, secret, now = Date.now()) {
  const parts = clean(header).split(',').map((p) => p.trim().split('='));
  const time = (parts.find(([k]) => k === 't') || [])[1] || '';
  if (!/^\d+$/.test(time) || Math.abs(now / 1000 - Number(time)) > MAX_AGE) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [k, hex] of parts) {
    if (k !== 'v1' || !/^[0-9a-f]{64}$/.test(hex || '')) continue;
    const signature = Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
    if (await crypto.subtle.verify('HMAC', key, signature, enc.encode(`${time}.${body}`))) return true;
  }
  return false;
}

/* The shirts in an order, as notes on the Checkout Session (pod_1: "logo-tee|L|2"), so the
 * webhook knows what was bought without asking Stripe again. */
export function podNotes(lines) {
  const notes = {};
  lines
    .filter((l) => l.item.from === 'pod')
    .forEach((l, i) => { notes[`pod_${i + 1}`] = [l.item.id, l.size, l.qty].join('|'); });
  return notes;
}

export function readPodNotes(metadata) {
  return Object.entries(metadata || {})
    .filter(([k]) => /^pod_\d+$/.test(k))
    .map(([, v]) => {
      const [id, size, qty] = String(v).split('|');
      return { id, size, qty: Number(qty) };
    });
}

// Printful's variant ID for an item in a size: `printful` in items.json.
export function variantId(item, size) {
  const map = item && item.printful;
  const id = size ? map && map[size] : map;
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Where Printful wants a state code. Elsewhere a state goes along as plain text.
const STATE_CODES = new Set(['US', 'CA', 'AU', 'BR']);

/* The order to send to Printful for a paid Checkout Session. Throws with the reason when
 * something is missing. */
export function draftOrder(session, catalog) {
  const id = clean(session.payment_intent && session.payment_intent.id ? session.payment_intent.id : session.payment_intent);
  // Printful takes up to 32 letters, digits, dashes and underscores; Stripe's pi_… fits.
  if (!/^[\w-]{1,32}$/.test(id)) throw new Error(`can't use payment ID "${id}" as the Printful order's ID`);

  const bought = readPodNotes(session.metadata);
  if (!bought.length) throw new Error('the order has shirts but no pod_ notes (was it started before drafts were set up?)');
  const items = bought.map(({ id: itemId, size, qty }) => {
    const variant = variantId((catalog.items || []).find((i) => i.id === itemId), size);
    if (!variant) throw new Error(`no Printful variant ID in items.json for "${itemId}" ${size}`);
    if (!Number.isInteger(qty) || qty < 1) throw new Error(`bad quantity for "${itemId}" ${size}`);
    return { sync_variant_id: variant, quantity: qty };
  });

  // Newer Stripe versions keep the address in collected_information, older ones on the session.
  const ship = (session.collected_information && session.collected_information.shipping_details) || session.shipping_details;
  const a = ship && ship.address;
  if (!a || !a.line1 || !a.country) throw new Error('the order has no shipping address');

  const recipient = {
    name: clean(ship.name),
    address1: clean(a.line1),
    address2: clean(a.line2),
    city: clean(a.city),
    country_code: a.country,
    zip: clean(a.postal_code),
    email: clean(session.customer_details && session.customer_details.email),
  };
  recipient[STATE_CODES.has(a.country) ? 'state_code' : 'state_name'] = clean(a.state);
  for (const k of Object.keys(recipient)) if (!recipient[k]) delete recipient[k];

  return { external_id: id, recipient, items };
}

/* Make the draft, once: Stripe can send the same message twice, so look for it first.
 * Returns 'created' or 'already there'. */
export async function sendDraft(order, { token, api = 'https://api.printful.com', fetcher = fetch }) {
  const base = api.replace(/\/+$/, '');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const exists = async () => {
    const res = await fetcher(`${base}/orders/@${order.external_id}`, { headers });
    if (res.ok) return true;
    if (res.status === 404) return false;
    throw new Error(`Printful wouldn't look up the order: ${await reason(res)}`);
  };

  if (await exists()) return 'already there';
  const res = await fetcher(`${base}/orders?confirm=false`, { method: 'POST', headers, body: JSON.stringify(order) });
  if (res.ok) return 'created';
  const why = await reason(res);
  // Two messages at the same moment: Printful takes the first and refuses the second.
  if (res.status >= 400 && res.status < 500 && (await exists())) return 'already there';
  throw new Error(`Printful refused the draft: ${why}`);
}

async function reason(res) {
  const data = await res.json().catch(() => null);
  const message = data && ((data.error && data.error.message) || data.result);
  return `HTTP ${res.status}${message ? ' ' + String(message).slice(0, 300) : ''}`;
}
