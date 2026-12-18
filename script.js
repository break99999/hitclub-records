/* Hitclub Records */

// HCR001's tracklist, the same as on the album site (spelling and capitals exactly
// as the artists want them). `src` is each track's 15-second preview, served
// from the album site's audio/ folder; leave it '' and the track shows "no preview yet".
const PREVIEWS = 'https://howthehitclubstolechristmas.com/audio/';
const TRACKS = [
  { title: 'it’s a wonderful life',                    artist: 'Healer',            src: PREVIEWS + '01-healer.mp3' },
  { title: 'it’s christmas!',                          artist: 'h4rtbrkr',          src: PREVIEWS + '02-h4rtbrkr.mp3' },
  { title: 'Bury Me Alive in Coal',                    artist: 'Untender',          src: PREVIEWS + '03-untender.mp3' },
  { title: 'snowday!',                                 artist: 'Hermit of Babylon', src: PREVIEWS + '04-hermit-of-babylon.mp3' },
  { title: 'this december',                            artist: 'cosolus',           src: PREVIEWS + '05-cosolus.mp3' },
  { title: 'christmas party',                          artist: 'bleeder',           src: PREVIEWS + '06-bleeder.mp3' },
  { title: 'your cold heart',                          artist: 'GULP!',             src: PREVIEWS + '07-gulp.mp3' },
  { title: 'Blood on the Snow',                        artist: 'SOVLBIRD',          src: PREVIEWS + '08-sovlbird.mp3' },
  { title: 'eyes wide shut',                           artist: 'a clean break',     src: PREVIEWS + '09-a-clean-break.mp3' },
  { title: 'i’m painting my walls blehh for christmas', artist: 'blehh',             src: PREVIEWS + '10-blehh.mp3' },
  { title: 'gay love song.wav',                        artist: 'mil3karton',        src: PREVIEWS + '11-mil3karton.mp3' },
  { title: 'Healer Hit His Head',                      artist: 'Slugcat',           src: PREVIEWS + '12-slugcat.mp3' },
  { title: 'Frostbiter',                               artist: 'epic fail',         src: PREVIEWS + '13-epic-fail.mp3' },
  { title: 'christmas',                                artist: 'Dan Desolate',      src: PREVIEWS + '14-dan-desolate.mp3' },
];

// Release: midnight at the start of December 18 in New York (EST, UTC-5),
// the same moment for every visitor. The album site uses the same moment.
const RELEASE = new Date('2026-12-18T00:00:00-05:00');
// Add ?outnow to the address to see the page as it will look after release.
const PREVIEW_OUT = new URLSearchParams(location.search).has('outnow');
const isOut = () => PREVIEW_OUT || Date.now() >= RELEASE;

// How many tracks the player shows before "All 14 tracks".
const SHOWN = 5;

const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');

/* ---------------- player ---------------- */
(function player() {
  const root = $('player');
  const list = $('pl-list');
  const now = $('pl-now');
  const playBtn = $('pl-play');
  const more = $('pl-more');
  if (!root || !list) return;

  const audio = new Audio();
  audio.preload = 'none';
  let cur = 0;
  let messageTimer = 0;

  const label = (i) => pad2(i + 1) + '. ' + TRACKS[i].artist + ' — ' + TRACKS[i].title;

  const buttons = TRACKS.map((t, i) => {
    const li = document.createElement('li');
    if (i >= SHOWN) li.className = 'is-extra';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'trk';
    const n = document.createElement('span');
    n.className = 'trk-n';
    n.textContent = pad2(i + 1);
    const text = document.createElement('span');
    const who = document.createElement('b');
    who.textContent = t.artist;
    text.append(who, ' — ' + t.title);
    b.append(n, text);
    b.addEventListener('click', () => select(i, true));
    li.appendChild(b);
    list.appendChild(li);
    return b;
  });

  if (TRACKS.length > SHOWN) {
    more.hidden = false;
    more.addEventListener('click', () => {
      const open = list.classList.toggle('is-open');
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'Show fewer «' : 'All ' + TRACKS.length + ' tracks »';
    });
  }

  function setPlaying(on) {
    root.classList.toggle('is-playing', on);
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
  }

  function flash(msg) {
    clearTimeout(messageTimer);
    now.textContent = msg;
    messageTimer = setTimeout(() => { now.textContent = label(cur); }, 2600);
  }

  function noPreview() {
    flash(!isOut() ? 'No preview yet. Out 12.18.' : 'No preview for this one yet.');
  }

  function play() {
    if (!TRACKS[cur].src) { noPreview(); return; }
    audio.play().then(() => setPlaying(true)).catch(() => flash('Could not load this track.'));
  }

  function select(i, autoplay) {
    cur = (i + TRACKS.length) % TRACKS.length;
    buttons.forEach((b, j) => b.setAttribute('aria-current', j === cur ? 'true' : 'false'));
    clearTimeout(messageTimer);
    now.textContent = label(cur);
    audio.pause();
    setPlaying(false);
    if (TRACKS[cur].src) {
      audio.src = TRACKS[cur].src;
      if (autoplay) play();
    } else {
      audio.removeAttribute('src');
      if (autoplay) noPreview();
    }
  }

  playBtn.addEventListener('click', () => {
    if (!audio.paused) { audio.pause(); setPlaying(false); }
    else play();
  });
  audio.addEventListener('ended', () => select(cur + 1, true));

  select(0, false);
})();

/* ---------------- release switch + countdown ---------------- */
// At release (midnight EST) the page swaps in its "out now" bits from index.html:
//   data-after="…"   the element's text after release
//   data-after-only  hidden before release, shown after (like the "out now" news post)
function applyRelease() {
  document.querySelectorAll('[data-after]').forEach((el) => { el.textContent = el.dataset.after; });
  document.querySelectorAll('[data-after-only]').forEach((el) => { el.hidden = false; });
}

(function countdown() {
  const box = $('rel-count');
  const when = $('rel-when');
  if (!box || !when) return;

  function update() {
    const ms = RELEASE - Date.now();
    if (isOut()) {
      box.hidden = true;
      when.textContent = 'Out now.';
      applyRelease();
      return false;
    }
    const days = Math.ceil(ms / 86400000);
    box.replaceChildren();
    const b = document.createElement('b');
    b.textContent = days === 1 ? '1 day' : days + ' days';
    box.append(b, ' until release');
    box.hidden = false;
    return true;
  }

  // Re-check every minute so a page left open rolls over on its own,
  // and once more right at release so it doesn't lag by up to a minute.
  if (update()) {
    const t = setInterval(() => { if (!update()) clearInterval(t); }, 60000);
    const ms = RELEASE - Date.now();
    if (ms < 86400000) setTimeout(update, ms + 50);
  }
})();

/* ---------------- merch box ---------------- */
// The items the merch page shows (named, not drafts), each linking to its card there.
// If items.json doesn't load, the box still has the "Shop merch" button.
(function merch() {
  const list = $('mm-list');
  if (!list) return;
  const blank = (v) => v == null || !String(v).trim();
  const cents = (dollars) => Math.round(Number(dollars) * 100) || 0;
  const money = (c) => '$' + (c % 100 ? (c / 100).toFixed(2) : String(c / 100));

  fetch('merch/items.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((data) => {
      const items = (Array.isArray(data.items) ? data.items : [])
        .filter((it) => it && !blank(it.name) && !it.draft);
      for (const it of items) {
        const a = document.createElement('a');
        a.className = 'mm-item';
        a.href = 'merch/' + (blank(it.id) ? '' : '#' + encodeURIComponent(String(it.id).trim()));

        const file = Array.isArray(it.photos) ? it.photos.find((p) => !blank(p)) : '';
        let pic;
        if (file) {
          pic = document.createElement('img');
          pic.src = 'assets/merch/' + String(file).trim();
          pic.width = 72;
          pic.height = 72;
          pic.alt = '';
          pic.loading = 'lazy';
        } else {
          pic = document.createElement('span');
          pic.setAttribute('aria-hidden', 'true');
        }
        pic.className = 'mm-photo';

        const text = document.createElement('span');
        text.className = 'mm-text';
        const name = document.createElement('span');
        name.className = 'mm-name';
        name.textContent = String(it.name).trim();
        text.append(name);
        if (!blank(it.kind)) {
          const kind = document.createElement('span');
          kind.className = 'mm-kind';
          kind.textContent = String(it.kind).trim();
          if (it.preorder) {
            const pre = document.createElement('span');
            pre.className = 'mm-pre';
            pre.textContent = 'Preorder';
            kind.append(' · ', pre);
          }
          text.append(kind);
        }
        const price = document.createElement('span');
        price.className = 'mm-price';
        // The same wording as the merch page's buttons.
        price.textContent = it.soldOut ? 'Sold out' : cents(it.price) > 0 ? money(cents(it.price)) : 'Coming soon';
        text.append(price);

        a.append(pic, text);
        const li = document.createElement('li');
        li.append(a);
        list.append(li);
      }
      list.hidden = items.length === 0;
    })
    .catch(() => { /* leave the list hidden */ });
})();

/* ---------------- forum box ---------------- */
// The newest thread in each forum section (newest first), and the totals.
// If the forum API doesn't answer, the box still has its links.
(function forum() {
  const box = $('forum');
  const list = $('fr-list');
  const stats = $('fr-stats');
  if (!box || !list || !stats) return;
  const SHOWN_THREADS = 4;
  // On this computer, the forum API running locally (see the forum page).
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const API = (LOCAL ? 'http://localhost:8788' : box.dataset.api || '').replace(/\/+$/, '');
  if (!API) return;

  // "today", "yesterday", "3 days ago", then the date as on the rest of the site.
  function when(ms) {
    const d = new Date(ms);
    const now = new Date();
    const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate())
      - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return days + ' days ago';
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + '.' + d.getFullYear();
  }
  const count = (n, one) => { n = Number(n) || 0; return n + ' ' + (n === 1 ? one : one + 's'); };

  fetch(API + '/forum')
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((data) => {
      const rows = (Array.isArray(data.sections) ? data.sections : [])
        .filter((s) => s.last_post_id && s.last_title)
        .sort((a, b) => b.last_post_at - a.last_post_at)
        .slice(0, SHOWN_THREADS);
      for (const s of rows) {
        const li = document.createElement('li');
        li.className = 'fr-row';
        const a = document.createElement('a');
        a.className = 'fr-t';
        a.href = 'forum/?p=' + encodeURIComponent(s.last_post_id);
        a.textContent = s.last_title;
        const meta = document.createElement('span');
        meta.className = 'fr-meta';
        const t = document.createElement('time');
        t.dateTime = new Date(s.last_post_at).toISOString();
        t.textContent = when(s.last_post_at);
        meta.append(s.name + ' · ' + (s.last_username ? s.last_username + ', ' : ''), t);
        li.append(a, meta);
        list.append(li);
      }
      list.hidden = rows.length === 0;

      const st = data.stats;
      if (st) {
        stats.textContent = [count(st.members, 'member'), count(st.threads, 'thread'), count(st.posts, 'post')].join(' · ');
        stats.hidden = false;
      }
    })
    .catch(() => { /* leave the list and totals hidden */ });
})();

/* ---------------- share ---------------- */
(function share() {
  const btn = $('share');
  const status = $('share-status');
  if (!btn) return;
  const url = 'https://hitclubrecords.com/';
  let timer = 0;

  function say(msg) {
    clearTimeout(timer);
    status.textContent = msg;
    timer = setTimeout(() => { status.textContent = ''; }, 3000);
  }

  btn.addEventListener('click', async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'Hitclub Records', url }); } catch (_) { /* closed the share sheet */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      say('Link copied.');
    } catch (_) {
      say('Copy this link: ' + url);
    }
  });
})();

/* ---------------- mailing list (EmailOctopus) ---------------- */
// EmailOctopus's own form loads off screen inside #eo-engine and brings its
// reCAPTCHA spam check with it. Our form hands it the address, submits it and
// shows what it says back. Same form, so the same list, as the album site.
(function signup() {
  const form = $('signup-form');
  const engine = $('eo-engine');
  if (!form || !engine) return;
  const input = $('signup-email');
  const button = form.querySelector('button');
  const status = $('signup-status');
  let tried = false;
  let timer = 0;

  function show(msg, isError) {
    status.textContent = msg;
    status.classList.toggle('is-error', !!isError);
  }
  function settle() {
    clearTimeout(timer);
    button.disabled = false;
  }

  // Keep the hidden form out of the tab order, and pass its error messages on.
  new MutationObserver(() => {
    engine.querySelectorAll('a, input, button, iframe, textarea').forEach((el) => {
      if (el.getAttribute('tabindex') !== '-1') el.setAttribute('tabindex', '-1');
    });
    const err = engine.querySelector('.emailoctopus-error-message');
    const msg = err && err.textContent.trim();
    if (tried && msg && !form.hidden) {
      show(msg, true);
      settle();
    }
  }).observe(engine, { childList: true, subtree: true, characterData: true });

  document.addEventListener('emailoctopus:form.success', (e) => {
    settle();
    const contact = (e.detail && e.detail.contact) || {};
    form.reset();
    form.hidden = true;
    show(String(contact.status).toLowerCase() === 'pending'
      ? 'Almost there: check your inbox to confirm.'
      : "You're on the list.");
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (button.disabled || !form.reportValidity()) return;
    const email = input.value.trim();
    if (!/\S+@\S+\.\S+/.test(email)) { // the same check EmailOctopus makes
      show("That email doesn't look right.", true);
      input.focus();
      return;
    }
    const eo = engine.querySelector('form');
    if (!eo) {
      show('Still loading. Try again in a second.', true);
      return;
    }
    // Start clean: no old error message, and a fresh spam-check token.
    const err = engine.querySelector('.emailoctopus-error-message');
    if (err) err.textContent = '';
    eo.querySelectorAll('[name="recaptcha-response"]').forEach((el) => el.remove());
    if (window.grecaptcha && eo.dataset.recaptchaWidgetId !== undefined) {
      try { window.grecaptcha.reset(eo.dataset.recaptchaWidgetId); } catch (_) { /* not ready yet */ }
    }
    eo.querySelector('input[type=email]').value = email;

    tried = true;
    button.disabled = true;
    show('Sending…');
    timer = setTimeout(() => {
      show('No answer from the sign-up service. Try again.', true);
      button.disabled = false;
    }, 60000);
    // EmailOctopus's script listens for this, runs reCAPTCHA, then sends the address.
    eo.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
})();
