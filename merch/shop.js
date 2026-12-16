/* Hitclub Records — the merch page and its cart.
 *
 * Builds one card per item in items.json inside #shop, and the cart in #cart (kept by
 * cart.js in this browser). "Check out" sends the cart and the chosen country to the
 * shop API (shop-api/ in this repo, address in data-api on #shop), which works out the
 * prices and shipping again from items.json and answers with Stripe's checkout page.
 * The shipping shown here is only a preview of what the API will charge.
 */
(function merchPage() {
  const shop = document.getElementById('shop');
  if (!shop) return;

  const SCRIPT = document.currentScript.src;
  const ROOT = new URL('../', SCRIPT); // the site's top folder
  const photoUrl = (file) => new URL('assets/merch/' + String(file).trim(), ROOT).href;

  const host = location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1';
  const showDrafts = local || new URLSearchParams(location.search).has('drafts');
  // On this computer the page talks to the shop API running locally (npm run dev in shop-api/).
  const API = (local ? 'http://localhost:8790' : shop.dataset.api || '').replace(/\/+$/, '');

  const MAX_LINES = 20; // the same limits as the shop API
  const MAX_QTY = 10;

  const Cart = window.HitclubCart;
  let cart = Cart.read();
  let catalog = null;
  let byId = new Map();

  const $ = (id) => document.getElementById(id);
  const ui = {
    box: $('cart'),
    lines: $('cart-lines'),
    country: $('cart-country'),
    subtotal: $('cart-subtotal'),
    shipping: $('cart-shipping'),
    total: $('cart-total'),
    checkout: $('cart-checkout'),
    status: $('cart-status'),
    empty: $('shop-empty'),
  };

  const blank = (v) => v == null || !String(v).trim();
  const cents = (dollars) => Math.round(Number(dollars) * 100);
  const money = (c) => '$' + (c % 100 ? (c / 100).toFixed(2) : String(c / 100));
  const sizesOf = (item) => (Array.isArray(item.sizes) ? item.sizes.map((s) => String(s).trim()).filter(Boolean) : []);
  const shown = (item) => item && !blank(item.name) && (!item.draft || showDrafts);
  const forSale = (item) => shown(item) && !item.soldOut && cents(item.price) > 0;

  function make(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function lineName(item, size) {
    return size ? `${item.name} — ${size}` : item.name;
  }

  /* ---------------- item cards ---------------- */

  function photoBox(item) {
    const box = make('div', 'it-photo');
    const files = (item.photos || []).filter((f) => !blank(f));
    if (!files.length) {
      const ball = make('span', 'photo'); // the logo's ball until there's a photo
      ball.setAttribute('aria-hidden', 'true');
      box.append(ball);
      return box;
    }

    const big = make('img', 'it-big');
    big.src = photoUrl(files[0]);
    big.alt = item.name;
    big.width = 600;
    big.height = 600;
    big.decoding = 'async';
    big.loading = 'lazy';
    box.append(big);

    if (files.length > 1) {
      const thumbs = make('div', 'it-thumbs');
      files.forEach((file, i) => {
        const b = make('button', 'it-thumb');
        b.type = 'button';
        b.setAttribute('aria-label', 'Picture ' + (i + 1) + ' of ' + files.length);
        b.setAttribute('aria-pressed', String(i === 0));
        const img = make('img');
        img.src = photoUrl(file);
        img.alt = '';
        img.width = 80;
        img.height = 80;
        img.loading = 'lazy';
        b.append(img);
        b.addEventListener('click', () => {
          big.src = photoUrl(file);
          thumbs.querySelectorAll('.it-thumb').forEach((t) => t.setAttribute('aria-pressed', String(t === b)));
        });
        thumbs.append(b);
      });
      box.append(thumbs);
    }
    return box;
  }

  /* ---------------- size charts (sizeChart in items.json) ---------------- */

  let unit = 'in'; // inches or centimeters, the same for every chart on the page
  const redraws = [];

  const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  function inches(n) {
    const whole = Math.floor(n);
    const frac = FRACTIONS[Math.round((n - whole) * 4) / 4];
    return frac ? (whole || '') + frac : String(Math.round(n));
  }

  // 19.75 → "19¾" or "50"; [34, 37] → "34–37" or "86–94".
  function measure(value) {
    const one = (n) => {
      if (typeof n !== 'number' || !isFinite(n) || n <= 0) return null;
      return unit === 'cm' ? String(Math.round(n * 2.54)) : inches(n);
    };
    const parts = (Array.isArray(value) ? value : [value]).map(one);
    return parts.length && !parts.includes(null) ? parts.join('–') : '—';
  }

  function sizeChart(item, sizes) {
    const c = item.sizeChart;
    const rows = c && Array.isArray(c.rows)
      ? c.rows.filter((r) => r && !blank(r.name) && r.in && typeof r.in === 'object')
      : [];
    if (!rows.length) return null;

    const panel = make('div', 'it-chart');
    panel.id = 'chart-' + item.id;
    panel.hidden = true;

    const units = make('div', 'it-units');
    units.setAttribute('role', 'group');
    units.setAttribute('aria-label', 'Units');
    const unitButtons = [['in', 'Inches'], ['cm', 'Centimeters']].map(([u, name]) => {
      const b = make('button', 'it-unit', u);
      b.type = 'button';
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => {
        unit = u;
        redraws.forEach((redraw) => redraw());
      });
      return b;
    });
    units.append(...unitButtons);

    const table = make('table', 'it-chart-table');
    table.append(make('caption', 'visually-hidden', 'Size chart for ' + item.name));
    const headRow = make('tr');
    ['Size', ...rows.map((r) => String(r.name).trim())].forEach((name) => {
      const th = make('th', null, name);
      th.scope = 'col';
      headRow.append(th);
    });
    const thead = make('thead');
    thead.append(headRow);

    const tbody = make('tbody');
    const cells = [];
    sizes.forEach((size) => {
      const tr = make('tr');
      tr.dataset.size = size;
      const th = make('th', null, size);
      th.scope = 'row';
      tr.append(th);
      rows.forEach((r) => {
        const td = make('td');
        cells.push({ td, value: r.in[size] });
        tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(thead, tbody);
    panel.append(units, table);
    if (!blank(c.note)) panel.append(make('p', 'it-chart-note', String(c.note).trim()));

    const redraw = () => {
      cells.forEach(({ td, value }) => { td.textContent = measure(value); });
      unitButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === unit)));
    };
    redraws.push(redraw);
    redraw();

    // Mark the size picked in the menu.
    const pick = (size) => {
      tbody.querySelectorAll('tr').forEach((tr) => tr.classList.toggle('is-picked', tr.dataset.size === size));
    };
    return { panel, pick };
  }

  function buyBox(item) {
    const box = make('div', 'it-buy');
    if (!forSale(item)) {
      const b = make('button', 'btn', item.soldOut ? 'Sold out' : 'Coming soon');
      b.type = 'button';
      b.disabled = true;
      box.append(b);
      return box;
    }

    const sizes = sizesOf(item);
    let select = null;
    let chart = null;
    if (sizes.length) {
      const head = make('div', 'it-size-head');
      const label = make('label', 'it-size-label', 'Size');
      label.htmlFor = 'size-' + item.id;
      head.append(label);
      select = make('select', 'it-size');
      select.id = 'size-' + item.id;
      select.append(new Option('Pick a size', ''));
      sizes.forEach((s) => select.append(new Option(s, s)));

      // The size chart stays folded away behind a link on the label's line.
      chart = sizeChart(item, sizes);
      if (chart) {
        const toggle = make('button', 'gb-link it-chart-btn', 'Size chart');
        toggle.type = 'button';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-controls', chart.panel.id);
        toggle.addEventListener('click', () => {
          const open = chart.panel.hidden;
          chart.panel.hidden = !open;
          toggle.setAttribute('aria-expanded', String(open));
        });
        head.append(toggle);
      }
      box.append(head, select);
      if (chart) box.append(chart.panel);
    }

    const add = make('button', 'btn btn-red', 'Add to cart');
    add.type = 'button';
    const status = make('p', 'it-status');
    status.setAttribute('role', 'status');
    add.addEventListener('click', () => {
      const size = select ? select.value : '';
      if (select && !size) {
        status.textContent = 'Pick a size first.';
        status.classList.add('is-error');
        select.focus();
        return;
      }
      const problem = addToCart(item, size);
      status.classList.toggle('is-error', !!problem);
      status.textContent = '';
      if (problem) {
        status.textContent = problem;
      } else {
        const see = make('a', null, 'See your cart');
        see.href = '#cart';
        status.append('Added to your cart. ', see);
      }
    });
    if (select) {
      select.addEventListener('change', () => {
        status.textContent = '';
        if (chart) chart.pick(select.value);
      });
    }
    box.append(add, status);
    return box;
  }

  function card(item) {
    const art = make('article', 'mod item');
    if (!blank(item.id)) art.id = String(item.id).trim();

    const bar = make('h2', 'mh', blank(item.kind) ? 'Merch' : item.kind);
    if (item.draft) bar.append(make('span', 'it-draft', 'Draft'));
    else if (item.preorder) bar.append(' ', make('span', 'it-draft it-preorder', 'Preorder'));
    art.append(bar, photoBox(item));

    const body = make('div', 'it-body');
    body.append(make('h3', 'it-name', item.name));
    if (cents(item.price) > 0) body.append(make('p', 'it-price', money(cents(item.price))));
    if (!blank(item.about)) {
      const about = make('div', 'it-about');
      String(item.about).trim().split(/\n\s*\n/).forEach((p) => about.append(make('p', null, p.trim())));
      body.append(about);
    }
    if (!blank(item.ships)) {
      const dl = make('dl', 'it-facts');
      dl.append(make('dt', null, 'Shipping'), make('dd', null, String(item.ships).trim()));
      body.append(dl);
    }
    body.append(buyBox(item));
    art.append(body);
    return art;
  }

  /* ---------------- cart ---------------- */

  function save() {
    Cart.write(cart);
  }

  function addToCart(item, size) {
    const line = cart.lines.find((l) => l.id === item.id && l.size === size);
    if (line) {
      if (line.qty >= MAX_QTY) return `You can get up to ${MAX_QTY} of these in one order.`;
      line.qty += 1;
    } else {
      if (cart.lines.length >= MAX_LINES) return 'Your cart is full. Check out first, or email us for a big order.';
      cart.lines.push({ id: item.id, size, qty: 1 });
    }
    save();
    renderCart();
    return null;
  }

  // Take out anything that can't be bought anymore (sold out, gone, a size that's gone).
  function tidyCart() {
    const before = cart.lines.length;
    const merged = new Map();
    for (const l of cart.lines) {
      const item = byId.get(l.id);
      if (!forSale(item)) continue;
      const sizes = sizesOf(item);
      if (sizes.length ? !sizes.includes(l.size) : l.size) continue;
      const key = l.id + '\u0000' + l.size;
      const m = merged.get(key) || { id: l.id, size: l.size, qty: 0 };
      m.qty = Math.min(MAX_QTY, m.qty + l.qty);
      merged.set(key, m);
    }
    cart.lines = [...merged.values()].slice(0, MAX_LINES);
    const countries = shipCountries();
    if (!countries.includes(cart.country)) cart.country = countries[0] || '';
    save();
    return before - cart.lines.length;
  }

  function shipCountries() {
    return [...new Set((catalog.shipping || []).flatMap((r) => r.countries || []))];
  }

  // The same sums the shop API does (shop-api/src/shop.js, priceCart).
  function quote() {
    const lines = cart.lines.map((l) => ({ ...l, item: byId.get(l.id) }));
    const subtotal = lines.reduce((sum, l) => sum + cents(l.item.price) * l.qty, 0);
    const region = (catalog.shipping || []).find((r) => (r.countries || []).includes(cart.country));
    if (!region) return { subtotal, error: "We don't ship there yet." };

    const groups = new Map();
    for (const l of lines) {
      const from = String(l.item.from || 'us').trim() || 'us';
      const g = groups.get(from) || { count: 0, names: [] };
      g.count += l.qty;
      g.names.push(`"${l.item.name}"`);
      groups.set(from, g);
    }
    let shipping = 0;
    for (const [from, g] of groups) {
      const rate = region.rates && region.rates[from];
      if (!rate) return { subtotal, error: `We can't ship ${g.names.join(', ')} to ${region.name} yet.` };
      shipping += cents(rate.first) + cents(rate.extra || 0) * (g.count - 1);
    }
    return { subtotal, shipping, total: subtotal + shipping };
  }

  function fillCountries() {
    let names = null;
    try {
      names = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      /* old browser: show the codes */
    }
    ui.country.textContent = '';
    shipCountries()
      .map((code) => ({ code, name: (names && names.of(code)) || code }))
      .sort((a, b) => (a.code === 'US' ? -1 : b.code === 'US' ? 1 : a.name.localeCompare(b.name)))
      .forEach(({ code, name }) => ui.country.append(new Option(name, code)));
    ui.country.value = cart.country;
  }

  function qtyButton(text, label, onClick) {
    const b = make('button', 'cl-step', text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function renderCart() {
    const count = cart.lines.reduce((n, l) => n + l.qty, 0);
    ui.box.hidden = !count;
    if (!count) return;

    ui.lines.textContent = '';
    cart.lines.forEach((l, i) => {
      const item = byId.get(l.id);
      const name = lineName(item, l.size);
      const li = make('li', 'cart-line');

      const title = make('a', 'cl-name', name);
      title.href = '#' + item.id;
      if (item.preorder) title.append(make('span', 'cl-pre', ' (preorder)'));

      const qty = make('div', 'cl-qty');
      qty.append(
        qtyButton('−', 'One fewer ' + name, () => {
          if (l.qty > 1) l.qty -= 1;
          else cart.lines.splice(i, 1);
          save();
          renderCart();
        }),
        make('span', 'cl-n', String(l.qty)),
        qtyButton('+', 'One more ' + name, () => {
          if (l.qty < MAX_QTY) l.qty += 1;
          save();
          renderCart();
        })
      );
      qty.lastChild.disabled = l.qty >= MAX_QTY;

      const remove = make('button', 'gb-link cl-remove', 'Remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + name);
      remove.addEventListener('click', () => {
        cart.lines.splice(i, 1);
        save();
        renderCart();
        if (cart.lines.length) ui.checkout.focus();
      });

      li.append(title, qty, make('span', 'cl-price', money(cents(item.price) * l.qty)), remove);
      ui.lines.append(li);
    });

    const q = quote();
    ui.subtotal.textContent = money(q.subtotal);
    ui.shipping.textContent = q.error ? '—' : money(q.shipping);
    ui.total.textContent = q.error ? '—' : money(q.total);
    ui.checkout.disabled = !!q.error;
    showStatus(q.error || '', !!q.error);
  }

  function showStatus(text, isError) {
    ui.status.textContent = text;
    ui.status.classList.toggle('is-error', !!isError);
  }

  async function checkout() {
    if (!API) {
      showStatus("Checkout isn't set up yet.", true);
      return;
    }
    ui.checkout.disabled = true;
    showStatus('Taking you to checkout…');
    try {
      const res = await fetch(API + '/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country: cart.country, items: cart.lines }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        location.href = data.url;
        return;
      }
      showStatus(data.error || "Checkout isn't working right now. Try again in a minute, or email HQ@hitclubrecords.com.", true);
    } catch {
      showStatus("Couldn't reach checkout. Check your connection and try again.", true);
    }
    ui.checkout.disabled = false;
  }

  ui.country.addEventListener('change', () => {
    cart.country = ui.country.value;
    save();
    renderCart();
  });
  ui.checkout.addEventListener('click', checkout);

  // Back from Stripe with the browser's Back button: the page may come back as it was left.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && catalog) {
      cart = Cart.read();
      tidyCart();
      ui.country.value = cart.country;
      renderCart();
    }
  });

  // The cart changed in another tab.
  window.addEventListener('storage', (e) => {
    if (e.key !== Cart.KEY || !catalog) return;
    cart = Cart.read();
    tidyCart();
    ui.country.value = cart.country;
    renderCart();
  });

  /* ---------------- start ---------------- */

  fetch(new URL('items.json', SCRIPT), { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then((data) => {
      catalog = data;
      byId = new Map((catalog.items || []).map((item) => [item.id, item]));

      const items = (catalog.items || []).filter(shown);
      shop.textContent = '';
      if (!items.length) {
        shop.hidden = true;
        ui.empty.hidden = false;
      } else {
        items.forEach((item) => shop.append(card(item)));
      }

      const removed = tidyCart();
      fillCountries();
      renderCart();
      if (removed) showStatus("Some things in your cart can't be bought anymore, so they were taken out.", true);

      // Opened at #ITEM or #cart: those weren't on the page yet, so go there now.
      if (location.hash.length > 1) {
        const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target && !target.hidden) target.scrollIntoView();
      }
    })
    .catch((err) => {
      console.error('merch page:', err);
      shop.textContent = '';
      shop.append(make('p', 'shop-msg', "Couldn't load the merch. Reload the page to try again."));
    });
})();
