/* Hitclub Records — guestbook.
 *
 * People sign with a name and leave a message; entries show newest first.
 * They're stored by the same API as the album site's comments (the Cloudflare
 * Worker in the album repo's comments-api/), on a board of their own called
 * "guestbook". The API's address is data-api on <section id="guestbook">; on
 * localhost the page uses the local API (port 8787) instead.
 *
 * The comment walls on the artist pages run on this too: artists/artist.js
 * builds the same markup in <section id="comments"> with data-board set to
 * "artist-SLUG", and the wording below switches from signing to commenting.
 *
 * Admin: open the page with #admin on the end of the address, enter the admin
 * key (the same one as the album comments) and every entry gets a Delete
 * button. This browser remembers the key until you press Lock.
 */
(function guestbook() {
  const root = document.querySelector('.mod-guest[data-api]');
  if (!root || !window.fetch) return;

  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const API = (LOCAL ? 'http://localhost:8787' : root.dataset.api || '').replace(/\/+$/, '');
  const BOARD = root.dataset.board || 'guestbook';
  const WORDS = BOARD === 'guestbook' ? {
    item: 'entry',
    empty: 'No entries yet. Be the first to sign.',
    closed: 'The guestbook is closed.',
    loading: 'Loading the guestbook…',
    loadFailed: 'Couldn’t load the guestbook. Try again later.',
    noBody: 'Write a message first.',
    sending: 'Signing…',
    thanks: 'Thanks for signing!',
  } : {
    item: 'comment',
    empty: 'No comments yet. Be the first.',
    closed: 'Comments are closed.',
    loading: 'Loading comments…',
    loadFailed: 'Couldn’t load the comments. Try again later.',
    noBody: 'Write a comment first.',
    sending: 'Posting…',
    thanks: 'Thanks for the comment!',
  };
  const MAX_CHARS = 1000;
  const KEY_STORE = 'hitclub-admin-key';
  const NAME_STORE = 'hitclub-guestbook-name';

  const $ = (id) => document.getElementById(id);
  const el = {
    count: $('gb-count'),
    form: $('gb-form'),
    name: $('gb-name'),
    body: $('gb-body'),
    trap: $('gb-website'),
    ts: $('gb-ts'),
    chars: $('gb-chars'),
    status: $('gb-status'),
    msg: $('gb-msg'),
    list: $('gb-list'),
    older: $('gb-older'),
    admin: $('gb-admin'),
    adminLogin: $('gb-admin-login'),
    adminKey: $('gb-admin-key'),
    adminOn: $('gb-admin-on'),
    adminStatus: $('gb-admin-status'),
  };

  let cfg = { read_only: false, turnstile: null };
  let total = 0;
  let oldest = null;
  let started = false;
  let loading = false;
  let adminKey = store('get', KEY_STORE) || '';

  function store(op, key, value) {
    try {
      if (op === 'get') return localStorage.getItem(key);
      if (op === 'set') localStorage.setItem(key, value);
      if (op === 'del') localStorage.removeItem(key);
    } catch (e) { /* storage blocked: nothing gets remembered */ }
    return null;
  }

  const pad2 = (n) => String(n).padStart(2, '0');

  // 12.10.2026 · 9:41 PM, in the visitor's own time zone (dates match the news)
  function stamp(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + '.' + d.getFullYear() +
      ' · ' + (h % 12 || 12) + ':' + pad2(d.getMinutes()) + (h < 12 ? ' AM' : ' PM');
  }

  // The API answers in capitals (the album site's style); this page uses sentence case.
  function sentence(text) {
    return String(text).toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g, (m, gap, c) => gap + c.toUpperCase());
  }

  function make(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------------- showing entries ---------------- */

  // Plain text only: names and messages always go in as text, never as HTML.
  function renderEntry(p) {
    const who = p.name || 'Anonymous';
    const entry = make('article', 'gb-entry');
    entry.id = 'g' + p.id;
    entry.dataset.id = p.id;

    const time = make('time', 'gb-time', stamp(p.created_at));
    time.dateTime = new Date(p.created_at).toISOString();
    const del = make('button', 'gb-link gb-del', 'Delete');
    del.type = 'button';
    del.setAttribute('aria-label', 'Delete the ' + WORDS.item + ' from ' + who);

    const head = make('div', 'gb-head');
    head.append(make('b', 'gb-who', who), ' ', time, ' ', del);
    const main = make('div', 'gb-main');
    main.append(head, make('p', 'gb-text', p.body));

    const pic = make('span', 'photo gb-pic');
    pic.setAttribute('aria-hidden', 'true');
    entry.append(pic, main);
    return entry;
  }

  function renderCount() {
    el.count.textContent = ' (' + total + ')';
  }

  function message(text) {
    el.msg.textContent = text;
    el.msg.hidden = !text;
  }

  function updateEmpty() {
    if (el.list.children.length) message('');
    else message(cfg.read_only ? WORDS.closed : WORDS.empty);
  }

  function flash(node) {
    node.classList.remove('is-hl');
    void node.offsetWidth; // restart the animation
    node.classList.add('is-hl');
  }

  /* ---------------- loading ---------------- */

  async function load(more) {
    if (loading) return;
    loading = true;
    el.older.disabled = true;
    try {
      const q = '?board=' + BOARD + (more && oldest ? '&before=' + oldest : '');
      const res = await fetch(API + '/posts' + q, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      cfg = data;
      total = data.total;
      if (!more) el.list.textContent = '';
      data.threads.forEach((p) => el.list.append(renderEntry(p)));
      if (data.threads.length) oldest = data.threads[data.threads.length - 1].id;
      el.older.hidden = !data.more;
      renderCount();
      el.form.hidden = !!data.read_only;
      updateEmpty();
    } catch (err) {
      if (!more) message(WORDS.loadFailed);
    } finally {
      loading = false;
      el.older.disabled = false;
    }
  }

  el.older.addEventListener('click', () => load(true));

  /* ---------------- signing ---------------- */

  function status(text, isError) {
    el.status.textContent = text;
    el.status.classList.toggle('is-error', !!isError);
  }

  function updateChars() {
    el.chars.textContent = el.body.value.length + '/' + MAX_CHARS;
    el.chars.classList.toggle('is-near', el.body.value.length > MAX_CHARS - 100);
  }

  el.name.value = store('get', NAME_STORE) || '';
  el.body.addEventListener('input', () => { updateChars(); status(''); });
  el.name.addEventListener('input', () => status(''));
  el.body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); el.form.requestSubmit(); }
  });
  updateChars();

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!el.name.value.trim()) { status('Write your name first.', true); el.name.focus(); return; }
    if (!el.body.value.trim()) { status(WORDS.noBody, true); el.body.focus(); return; }
    const button = el.form.querySelector('button[type="submit"]');
    button.disabled = true;
    status(WORDS.sending);
    try {
      const payload = { board: BOARD, name: el.name.value, body: el.body.value, website: el.trap.value };
      if (cfg.turnstile) {
        status('Checking you’re not a bot…');
        payload.turnstile = await turnstileToken();
        status(WORDS.sending);
      }
      const res = await fetch(API + '/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { status(data.error ? sentence(data.error) : 'That didn’t work. Try again.', true); return; }

      const p = data.post;
      store('set', NAME_STORE, p.name || el.name.value.trim());
      el.body.value = '';
      updateChars();
      total += 1;
      renderCount();
      const entry = renderEntry(p);
      el.list.prepend(entry);
      updateEmpty();
      flash(entry);
      status(WORDS.thanks);
    } catch (err) {
      status(err && err.message === 'bot-check'
        ? 'The bot check didn’t load. Try again.'
        : 'Couldn’t reach the server. Try again.', true);
    } finally {
      button.disabled = false;
    }
  });

  /* ---------------- bot check (only if Turnstile is turned on in the API) ---------------- */

  let turnstileScript;
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    if (!turnstileScript) {
      turnstileScript = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true;
        s.onload = resolve;
        s.onerror = () => { turnstileScript = null; reject(new Error('bot-check')); };
        document.head.append(s);
      });
    }
    return turnstileScript;
  }

  async function turnstileToken() {
    await loadTurnstile();
    const box = el.ts;
    return new Promise((resolve, reject) => {
      if (box.dataset.wid) { try { window.turnstile.remove(box.dataset.wid); } catch (e) { /* already gone */ } }
      box.dataset.wid = window.turnstile.render(box, {
        sitekey: cfg.turnstile,
        theme: 'dark',
        appearance: 'interaction-only', // invisible unless Cloudflare wants a click
        callback: resolve,
        'error-callback': () => reject(new Error('bot-check')),
      });
    });
  }

  /* ---------------- admin ---------------- */

  function setAdmin(key) {
    adminKey = key;
    if (key) store('set', KEY_STORE, key); else store('del', KEY_STORE);
    root.classList.toggle('is-admin', !!key);
    el.adminLogin.hidden = !!key;
    el.adminOn.hidden = !key;
    el.adminStatus.textContent = '';
  }

  function showAdmin() {
    el.admin.hidden = false;
    setAdmin(adminKey);
  }

  el.adminLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = el.adminKey.value.trim();
    if (!key) return;
    el.adminStatus.textContent = 'Checking…';
    try {
      const res = await fetch(API + '/admin', { headers: { Authorization: 'Bearer ' + key } });
      if (res.status === 204) {
        el.adminKey.value = '';
        setAdmin(key);
      } else {
        el.adminStatus.textContent = 'Wrong key.';
      }
    } catch (err) {
      el.adminStatus.textContent = 'Couldn’t reach the server.';
    }
  });
  $('gb-admin-lock').addEventListener('click', () => setAdmin(''));

  el.list.addEventListener('click', async (e) => {
    const del = e.target.closest('.gb-del');
    if (!del || !adminKey) return;
    const entry = del.closest('.gb-entry');
    const who = entry.querySelector('.gb-who').textContent;
    if (!window.confirm('Delete the ' + WORDS.item + ' from ' + who + '? This can’t be undone.')) return;
    try {
      const res = await fetch(API + '/posts/' + entry.dataset.id, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + adminKey },
      });
      if (res.status === 401) {
        setAdmin('');
        el.adminStatus.textContent = 'The admin key stopped working. Enter it again.';
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      entry.remove();
      total = Math.max(0, total - 1);
      renderCount();
      updateEmpty();
    } catch (err) {
      window.alert('Couldn’t delete that. Try again.');
    }
  });

  /* ---------------- start: only once the visitor gets near the guestbook (or wall) ---------------- */

  function start() {
    if (started) return;
    started = true;
    message(WORDS.loading);
    load(false);
  }

  const wantsGuestbook = () => location.hash === '#' + root.id || /^#(admin|g\d+)$/.test(location.hash);
  if (location.hash === '#admin' || adminKey) showAdmin();
  if (wantsGuestbook() || !('IntersectionObserver' in window)) {
    start();
  } else {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) { io.disconnect(); start(); }
    }, { rootMargin: '600px 0px' });
    io.observe(root);
  }
  window.addEventListener('hashchange', () => {
    if (location.hash === '#admin') showAdmin();
    if (wantsGuestbook()) start();
  });
})();
