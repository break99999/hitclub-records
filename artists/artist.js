/* Hitclub Records — artist pages.
 *
 * Each page in artists/SLUG/ is only a shell: the header, the footer and
 * <main data-artist="SLUG">. This script builds the page inside <main> from
 * that artist's entry in artists.js and leaves out any section that's still
 * blank. The comment wall at the bottom is run by guestbook.js (loaded after
 * this file), on the comments API's "artist-SLUG" board.
 *
 * On the home page it only puts the artists' photos into the roster.
 */
(function artistPages() {
  const LIST = window.ARTISTS || [];
  const RELEASES = window.RELEASES || {};
  // The site's top folder (this file sits one level down, in artists/).
  const ROOT = new URL('../', document.currentScript.src);
  const at = (path) => new URL(path, ROOT).href;
  const API = 'https://hitclub-comments.hitclub-comments.workers.dev';

  // Labels for the link buttons, in the order they show. To offer another
  // kind of link, add it here and to `links` in artists.js.
  const LINKS = [
    ['bandcamp', 'Bandcamp'],
    ['spotify', 'Spotify'],
    ['apple', 'Apple Music'],
    ['soundcloud', 'SoundCloud'],
    ['youtube', 'YouTube'],
    ['instagram', 'Instagram'],
    ['twitter', 'X (Twitter)'],
    ['tiktok', 'TikTok'],
    ['website', 'Website'],
  ];

  const LINK_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/></svg>';

  const blank = (v) => v == null || !String(v).trim();
  const find = (slug) => LIST.find((a) => a.slug === slug);

  function make(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  // The artist's picture, or the logo's ball until there is one.
  function photo(artist, alt, lazy) {
    if (blank(artist.photo)) {
      const ball = make('span', 'photo');
      ball.setAttribute('aria-hidden', 'true');
      return ball;
    }
    const img = make('img', 'photo');
    img.src = at('assets/artists/' + artist.photo.trim());
    img.width = 600;
    img.height = 600;
    img.alt = alt || '';
    img.decoding = 'async';
    if (lazy) img.loading = 'lazy';
    return img;
  }

  /* ---------------- home page: photos in the roster ---------------- */

  document.querySelectorAll('.roster [data-artist]').forEach((li) => {
    const artist = find(li.dataset.artist);
    const ball = li.querySelector('.photo');
    if (artist && ball && !blank(artist.photo)) ball.replaceWith(photo(artist, '', true));
  });

  /* ---------------- artists page: every artist ---------------- */

  const all = document.getElementById('all-artists');
  if (all) {
    LIST.forEach((artist) => {
      const a = make('a');
      a.href = at('artists/' + artist.slug + '/');
      a.append(photo(artist, '', true));
      const text = make('span', 'aa-text');
      text.append(make('span', 'r-name', artist.name));
      const facts = [artist.genre, artist.location].filter((v) => !blank(v)).map((v) => String(v).trim());
      if (facts.length) text.append(make('span', 'aa-facts muted small', facts.join(' · ')));
      a.append(text);
      const li = make('li');
      li.dataset.artist = artist.slug;
      li.append(a);
      all.append(li);
    });
    const count = document.getElementById('all-count');
    if (count) count.textContent = ' (' + LIST.length + ')';
    return;
  }

  /* ---------------- artist page ---------------- */

  const main = document.querySelector('main[data-artist]');
  if (!main) return;
  const artist = find(main.dataset.artist);
  if (!artist) return;

  // Fixed markup only: everything that comes from artists.js goes in as text below.
  // Layout: the photo card on the left; About on the right with Details and
  // the links side by side under it, all stretched to end on one line.
  // The comment wall runs full width underneath.
  main.innerHTML = `
    <div class="ar-top">
      <section class="mod mod-artist" aria-labelledby="ar-name">
        <div class="ar-photo" id="ar-photo"></div>
        <div class="mod-body">
          <h1 class="ar-name" id="ar-name" data-name></h1>
          <p class="muted small">Hitclub Records</p>
        </div>
      </section>

      <div class="ar-info">
        <section class="mod mod-about" id="ar-about" aria-labelledby="ar-about-title" hidden>
          <h2 class="mh" id="ar-about-title">About <span data-name></span></h2>
          <div class="mod-body ar-bio" id="ar-bio"></div>
        </section>

        <div class="ar-facts">
          <section class="mod mod-details" id="ar-details" aria-labelledby="ar-details-title" hidden>
            <h2 class="mh" id="ar-details-title">Details</h2>
            <table class="details"><tbody id="ar-details-rows"></tbody></table>
          </section>

          <section class="mod mod-links" id="ar-links" aria-labelledby="ar-links-title" hidden>
            <h2 class="mh" id="ar-links-title">Find <span data-name></span> online</h2>
            <ul class="touch" id="ar-links-list"></ul>
          </section>
        </div>
      </div>
    </div>

    <section class="mod mod-guest" id="comments" aria-labelledby="gb-title">
      <h2 class="mh" id="gb-title">Comments<span id="gb-count"></span></h2>
      <div class="gb">
        <form class="gb-form" id="gb-form" hidden novalidate>
          <p class="gb-intro">Leave a comment for <span data-name></span>.</p>
          <label for="gb-name">Name</label>
          <input id="gb-name" type="text" maxlength="40" autocomplete="nickname" required>
          <label for="gb-body">Comment</label>
          <textarea id="gb-body" rows="5" maxlength="1000" required></textarea>
          <div class="gb-trap" aria-hidden="true">
            <label for="gb-website">Website</label>
            <input id="gb-website" type="text" tabindex="-1" autocomplete="off">
          </div>
          <div class="ts-box" id="gb-ts"></div>
          <div class="gb-send">
            <button class="btn btn-red" type="submit">Post comment</button>
            <span class="gb-chars" id="gb-chars" aria-hidden="true">0/1000</span>
          </div>
          <p class="gb-status" id="gb-status" role="status" aria-live="polite"></p>
          <p class="fine">Your name and comment show up here for everyone. No links.</p>
        </form>

        <div class="gb-entries">
          <p class="gb-msg" id="gb-msg" role="status" hidden></p>
          <div id="gb-list"></div>
          <button class="pl-more" id="gb-older" type="button" hidden>Older comments »</button>
        </div>
      </div>

      <div class="gb-admin" id="gb-admin" hidden>
        <form id="gb-admin-login">
          <label for="gb-admin-key">Admin key</label>
          <input id="gb-admin-key" type="password" autocomplete="current-password">
          <button class="btn" type="submit">Unlock</button>
        </form>
        <p id="gb-admin-on" hidden>Delete buttons are on. <button class="gb-link" id="gb-admin-lock" type="button">Lock</button></p>
        <p class="gb-status" id="gb-admin-status" role="status"></p>
      </div>
    </section>`;

  const $ = (id) => document.getElementById(id);
  main.querySelectorAll('[data-name]').forEach((n) => { n.textContent = artist.name; });

  // Photo
  $('ar-photo').append(photo(artist, artist.name, false));

  // Details: only the rows that are filled in.
  const rows = $('ar-details-rows');
  function addRow(label, content) {
    const tr = make('tr');
    const th = make('th', '', label);
    th.scope = 'row';
    const td = make('td');
    td.append(content);
    tr.append(th, td);
    rows.append(tr);
  }
  [
    ['Location', artist.location],
    ['Genre', artist.genre],
    ['Members', artist.members],
    ['On Hitclub since', artist.since],
  ].forEach(([label, value]) => {
    if (!blank(value)) addRow(label, String(value).trim());
  });
  const releases = (artist.releases || []).filter((code) => RELEASES[code]);
  if (releases.length) {
    const cell = document.createDocumentFragment();
    releases.forEach((code, i) => {
      if (i) cell.append(make('br'));
      const a = make('a', '', code + ' · ' + RELEASES[code].title);
      a.href = RELEASES[code].url;
      cell.append(a);
    });
    addRow(releases.length > 1 ? 'Releases' : 'Release', cell);
  }
  $('ar-details').hidden = !rows.children.length;

  // About: a blank line in the bio starts a new paragraph.
  if (!blank(artist.bio)) {
    artist.bio.trim().split(/\n\s*\n/).forEach((para) => {
      $('ar-bio').append(make('p', '', para.trim().replace(/\s*\n\s*/g, ' ')));
    });
    $('ar-about').hidden = false;
  }

  // Links: only real web addresses.
  const links = $('ar-links-list');
  LINKS.forEach(([key, label]) => {
    const url = (artist.links || {})[key];
    if (blank(url) || !/^https?:\/\/\S+$/i.test(url.trim())) return;
    const a = make('a');
    a.href = url.trim();
    a.rel = 'noopener';
    a.innerHTML = LINK_ICON;
    a.append(label);
    const li = make('li');
    li.append(a);
    links.append(li);
  });
  $('ar-links').hidden = !links.children.length;

  // Comment wall (guestbook.js reads these two)
  const wall = $('comments');
  wall.dataset.api = API;
  wall.dataset.board = 'artist-' + artist.slug;
})();
