/* Hitclub Records */

// HCR001's tracklist, the same as on the album site (spelling and capitals exactly
// as the artists want them). Put an audio address in src to make a track play,
// e.g. 'https://howthehitclubstolechristmas.com/audio/01.mp3'.
const TRACKS = [
  { title: 'it’s a wonderful life',                    artist: 'Healer',            src: '' },
  { title: 'it’s christmas!',                          artist: 'h4rtbrkr',          src: '' },
  { title: 'Bury Me Alive in Coal',                    artist: 'Untender',          src: '' },
  { title: 'snowday!',                                 artist: 'Hermit of Babylon', src: '' },
  { title: 'this december',                            artist: 'cosolus',           src: '' },
  { title: 'christmas party',                          artist: 'bleeder',           src: '' },
  { title: 'your cold heart',                          artist: 'GULP!',             src: '' },
  { title: 'Blood on the Snow',                        artist: 'SOVLBIRD',          src: '' },
  { title: 'eyes wide shut',                           artist: 'a clean break',     src: '' },
  { title: 'i’m painting my walls blehh for christmas', artist: 'blehh',             src: '' },
  { title: 'gay love song.wav',                        artist: 'mil3karton',        src: '' },
  { title: 'Healer Hit His Head',                      artist: 'Slugcat',           src: '' },
  { title: 'Frostbiter',                               artist: 'epic fail',         src: '' },
  { title: 'christmas',                                artist: 'Dan Desolate',      src: '' },
];

// Midnight at the start of release day, in the visitor's own time zone.
const RELEASE = new Date(2026, 11, 18, 0, 0, 0);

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
    flash(Date.now() < RELEASE ? 'No preview yet. Out 12.18.' : 'No preview for this one yet.');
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

/* ---------------- release countdown ---------------- */
(function countdown() {
  const box = $('rel-count');
  const when = $('rel-when');
  if (!box || !when) return;

  function update() {
    const ms = RELEASE - Date.now();
    if (ms <= 0) {
      box.hidden = true;
      when.textContent = 'Out now.';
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

  // Re-check every minute so a page left open rolls over on its own.
  if (update()) {
    const t = setInterval(() => { if (!update()) clearInterval(t); }, 60000);
  }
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
