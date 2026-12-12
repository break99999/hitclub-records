/* Hitclub Records — the merch cart, kept in this browser (localStorage) until checkout.
 * Used by shop.js on the merch page, and by the thanks page to empty it after paying.
 *
 * Stored as { country: 'US', lines: [{ id, size, qty }] }; prices are never stored,
 * they always come from items.json.
 */
window.HitclubCart = (function () {
  const KEY = 'hitclub-cart';

  const okLine = (l) =>
    l && typeof l.id === 'string' && typeof l.size === 'string' && Number.isInteger(l.qty) && l.qty > 0;

  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || '{}');
      return {
        country: typeof data.country === 'string' ? data.country : '',
        lines: Array.isArray(data.lines) ? data.lines.filter(okLine) : [],
      };
    } catch {
      return { country: '', lines: [] };
    }
  }

  function write(cart) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ country: cart.country, lines: cart.lines }));
    } catch {
      /* private browsing with storage off: the cart lasts until the page closes */
    }
  }

  function clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing stored */
    }
  }

  return { KEY, read, write, clear };
})();
