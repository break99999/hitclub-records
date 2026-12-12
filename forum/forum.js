/* Hitclub Records — forum pages.
 *
 * One page, many views, picked by the address:
 *   ./                    forum index (sections by category)
 *   ?s=SLUG[&tag=T][&page=N]   a section's threads
 *   ?t=ID[&page=N|last]   a thread
 *   ?p=ID                 jumps to one post (finds its thread and page)
 *   ?new=SLUG             start a thread
 *   ?u=NAME               a member's profile (+ staff tools)
 *   ?login  ?register  ?account
 *
 * Data comes from the forum API (forum-api/ in this repo). Logging in gives a
 * token that this browser keeps in localStorage and sends with each request.
 * Everything people write is put on the page as text (see bbcode.js), never as HTML.
 */
(function forum() {
  'use strict';

  const root = document.getElementById('forum');
  if (!root || !window.fetch) return;
  const BB = window.HitclubBB;

  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const API = (LOCAL ? 'http://localhost:8788' : root.dataset.api || '').replace(/\/+$/, '');
  BB.imageBase = API; // where [attach] pictures are
  const TOKEN_KEY = 'hitclub-forum-token';
  const SITE = 'Hitclub Forum';
  const BODY_MAX = 10000;
  const POSTS_PER_PAGE = 20; // the API's POSTS_PER_PAGE
  const DAY = 86400000;

  const userBox = document.getElementById('f-user');
  const crumbs = document.getElementById('f-crumbs');
  const notice = document.getElementById('f-notice');

  let token = store('get', TOKEN_KEY) || '';
  let me = null;
  let config = { read_only: false, turnstile: null };
  let configLoaded = false; // the API's answer brings the real settings (bot check, read-only)

  /* ---------------- small helpers ---------------- */

  function store(op, key, value) {
    try {
      if (op === 'get') return localStorage.getItem(key);
      if (op === 'set') localStorage.setItem(key, value);
      if (op === 'del') localStorage.removeItem(key);
    } catch (e) { /* storage blocked: you stay logged in until the page closes */ }
    return null;
  }

  // h('a', { href: '?t=1', class: 'x' }, 'text', otherNode): text always goes in as text.
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else if (k === 'value') n.value = v;
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      n.append(kid instanceof Node ? kid : String(kid));
    }
    return n;
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function clock(d) {
    const hr = d.getHours();
    return (hr % 12 || 12) + ':' + pad2(d.getMinutes()) + (hr < 12 ? ' AM' : ' PM');
  }
  // 12.10.2026, like the news on the home page
  function day(ms) {
    const d = new Date(ms);
    return pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + '.' + d.getFullYear();
  }
  function relative(ms) {
    const now = Date.now();
    const diff = now - ms;
    if (diff < 60000) return 'A moment ago';
    if (diff < 3600000) { const m = Math.floor(diff / 60000); return m + (m === 1 ? ' minute ago' : ' minutes ago'); }
    const t = new Date(now);
    const today = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    const d = new Date(ms);
    if (ms >= today) return 'Today at ' + clock(d);
    if (ms >= today - DAY) return 'Yesterday at ' + clock(d);
    if (ms >= today - 6 * DAY) return WEEKDAYS[d.getDay()] + ' at ' + clock(d);
    return day(ms);
  }
  function time(ms, cls) {
    return h('time', { class: cls, datetime: new Date(ms).toISOString(), title: day(ms) + ' · ' + clock(new Date(ms)) }, relative(ms));
  }

  function num(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '') + 'K';
    return String(n);
  }

  const isStaff = (u) => !!u && (u.role === 'mod' || u.role === 'admin');
  const isAdmin = (u) => !!u && u.role === 'admin';
  const canPost = () => !!me && !me.banned && !config.read_only;

  function httpsUrl(value) {
    try { const u = new URL(value); return u.protocol === 'https:' ? u.href : null; } catch (e) { return null; }
  }

  // Uploaded pictures come as '/avatars/ID/VERSION' on the API; others are https links.
  const isUpload = (url) => /^\/avatars\/\d+\/[a-z0-9]+$/.test(url || '');
  const avatarSrc = (url) => (isUpload(url) ? API + url : url ? httpsUrl(url) : null);

  function avatar(user, size) {
    const src = user && avatarSrc(user.avatar_url);
    const box = src
      ? h('img', { class: 'f-av', src, alt: '', width: size, height: size, loading: 'lazy', referrerpolicy: 'no-referrer' })
      : h('span', { class: 'f-av', 'aria-hidden': 'true' });
    box.style.width = box.style.height = size + 'px';
    if (src) box.addEventListener('error', () => box.replaceWith(avatar(null, size)), { once: true });
    return box;
  }

  const profileHref = (name) => '?u=' + encodeURIComponent(name);

  function nameLink(user, cls) {
    if (!user) return h('span', { class: 'f-name' }, 'Deleted');
    return h('a', { class: 'f-name' + (user.role !== 'member' && user.role ? ' is-' + user.role : '') + (cls ? ' ' + cls : ''), href: profileHref(user.username) }, user.username);
  }

  function tagLabel(tag, href, current) {
    if (!tag) return null;
    const n = h(href ? 'a' : 'span', { class: 'f-tag', href, 'aria-current': current ? 'true' : null }, tag.label);
    if (/^#[0-9a-f]{3,8}$/i.test(tag.color)) n.style.background = tag.color;
    return n;
  }

  function badges(user) {
    const list = [];
    if (user.role === 'admin') list.push(h('span', { class: 'f-badge f-badge-admin' }, 'Admin'));
    if (user.role === 'mod') list.push(h('span', { class: 'f-badge f-badge-mod' }, 'Moderator'));
    if (user.artist) list.push(h('span', { class: 'f-badge f-badge-artist' }, 'Artist'));
    if (user.banned) list.push(h('span', { class: 'f-badge f-badge-banned' }, 'Banned'));
    return list.length ? h('div', { class: 'f-badges' }, list) : null;
  }

  // 1 2 3 … 985  Next ›
  function pager(page, pages, hrefFor, label) {
    if (pages <= 1) return null;
    const want = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2]);
    const items = [];
    if (page > 1) items.push(h('a', { href: hrefFor(page - 1), rel: 'prev' }, '‹ Prev'));
    let last = 0;
    for (let p = 1; p <= pages; p++) {
      if (!want.has(p)) continue;
      if (p - last > 1) items.push(h('span', { class: 'gap' }, '…'));
      items.push(p === page ? h('span', { 'aria-current': 'page' }, p) : h('a', { href: hrefFor(p) }, p));
      last = p;
    }
    if (page < pages) items.push(h('a', { href: hrefFor(page + 1), rel: 'next' }, 'Next ›'));
    return h('nav', { class: 'f-pager', 'aria-label': label || 'Pages' }, items);
  }

  function status(node, text, isError) {
    node.textContent = text || '';
    node.classList.toggle('is-error', !!isError);
  }

  function setTitle(text) {
    document.title = text ? text + ' | ' + SITE : SITE;
  }

  function setCrumbs(list) {
    const items = [{ label: 'Forum', href: './' }].concat(list || []);
    const kids = [];
    items.forEach((item, i) => {
      if (i) kids.push(h('span', { class: 'sep', 'aria-hidden': 'true' }, '›'));
      const lastOne = i === items.length - 1;
      if (lastOne) kids.push(h('span', { 'aria-current': 'page' }, item.label));
      else kids.push(item.href ? h('a', { href: item.href }, item.label) : h('span', null, item.label));
    });
    crumbs.replaceChildren(...kids);
  }

  function show(...nodes) {
    root.replaceChildren(...nodes.flat().filter(Boolean));
  }

  function mod(title, ...kids) {
    return h('section', { class: 'mod' }, title ? h('h2', { class: 'mh' }, title) : null, kids);
  }

  // Where to go after logging in: only a page of this forum.
  function nextParam() {
    const next = new URLSearchParams(location.search).get('next') || '';
    return /^\?[A-Za-z0-9=&%._+-]*$/.test(next) ? next : './';
  }
  const loginHref = () => '?login&next=' + encodeURIComponent(location.search || '?');

  /* ---------------- the API ---------------- */

  class ApiError extends Error {
    constructor(statusCode, data) {
      super((data && data.error) || 'Couldn’t reach the forum. Try again.');
      this.status = statusCode;
      this.data = data || {};
    }
  }

  async function api(method, path, body) {
    const headers = { Accept: 'application/json' };
    const file = body instanceof Blob; // a picture goes as itself, everything else as JSON
    if (body !== undefined) headers['Content-Type'] = file ? body.type : 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : file ? body : JSON.stringify(body) });
    } catch (e) {
      throw new ApiError(0, { error: 'Couldn’t reach the forum. Check your connection and try again.' });
    }
    const data = await res.json().catch(() => ({}));
    if (data.config) { config = data.config; configLoaded = true; }
    if ('me' in data) setMe(data.me);
    if (!res.ok) {
      if (data.code === 'login') setToken('');
      throw new ApiError(res.status, data);
    }
    return data;
  }

  function setToken(t) {
    token = t || '';
    if (token) store('set', TOKEN_KEY, token); else store('del', TOKEN_KEY);
  }

  function setMe(m) {
    me = m || null;
    if (!me && token) setToken(''); // the token stopped working (expired, logged out elsewhere)
    renderUserBox();
    renderNotice();
  }

  /* ---------------- header: who's logged in ---------------- */

  function renderUserBox() {
    if (!me && token) { userBox.replaceChildren(); return; } // still finding out who you are
    if (!me) {
      userBox.replaceChildren(
        h('a', { class: 'btn', href: loginHref() }, 'Log in'),
        h('a', { class: 'btn btn-red', href: '?register' }, 'Register'),
      );
      return;
    }
    const out = h('button', { class: 'f-act', type: 'button', onclick: logout }, 'Log out');
    userBox.replaceChildren(
      h('a', { class: 'f-me', href: profileHref(me.username) }, avatar(me, 28), h('span', null, me.username)),
      h('a', { href: '?account' }, 'Account'),
      out,
    );
  }

  function renderNotice() {
    let text = '';
    if (me && me.banned) {
      text = me.banned_until && me.banned_until < 253402300799000
        ? 'You’re banned until ' + day(me.banned_until) + '.'
        : 'You’re banned.';
      if (me.ban_reason) text += ' Reason: ' + me.ban_reason;
      text += ' You can read, but not post.';
    } else if (config.read_only) {
      text = 'The forum is read-only right now: everything’s here to read, but posting is off.';
    }
    notice.textContent = text;
    notice.hidden = !text;
  }

  async function logout() {
    try { await api('POST', '/logout', {}); } catch (e) { /* logged out here either way */ }
    setToken('');
    setMe(null);
    location.href = './';
  }

  /* ---------------- views ---------------- */

  function showError(err) {
    const text = err && err.message ? err.message : 'Something went wrong.';
    setTitle('Oops');
    show(mod('Oops', h('div', { class: 'f-pad' },
      h('p', null, text),
      h('p', { class: 'f-gap' }, h('a', { href: './' }, '« Back to the forum')),
    )));
  }

  async function viewIndex() {
    const data = await api('GET', '/forum');
    setTitle('');
    setCrumbs([]);

    const groups = new Map();
    for (const s of data.sections) {
      if (!groups.has(s.category)) groups.set(s.category, []);
      groups.get(s.category).push(s);
    }

    const cats = [...groups].map(([category, list]) => h('section', { class: 'mod f-cat', id: 'cat-' + slugify(category) },
      h('h2', { class: 'mh' }, category),
      h('ol', { class: 'f-nodes' }, list.map((s) => h('li', { class: 'f-node' },
        h('span', { class: 'f-node-icon', 'aria-hidden': 'true' }, icon(s.staff_only ? 'megaphone' : 'bubble')),
        h('div', { class: 'f-node-main' },
          h('h3', { class: 'f-node-name' }, h('a', { href: '?s=' + s.slug }, s.name)),
          s.description ? h('p', { class: 'f-node-desc' }, s.description) : null,
          h('p', { class: 'f-node-stats' }, 'Threads: ', h('b', null, num(s.thread_count)), ' · Messages: ', h('b', null, num(s.post_count))),
        ),
        h('div', { class: 'f-node-last' }, s.last_thread_id
          ? [
            avatar({ avatar_url: s.last_avatar_url }, 32),
            h('div', { class: 'f-node-last-in' },
              h('a', { class: 'f-lt', href: '?p=' + s.last_post_id, title: s.last_title }, s.last_title),
              h('p', null, time(s.last_post_at), ' · ', s.last_username
                ? h('a', { class: 'f-name', href: profileHref(s.last_username) }, s.last_username)
                : 'Deleted'),
            ),
          ]
          : h('p', { class: 'muted' }, 'No posts yet')),
      ))),
    ));

    const st = data.stats;
    const stats = mod('Forum statistics', h('dl', { class: 'f-stats' },
      h('div', null, h('dt', null, 'Threads'), h('dd', null, st.threads.toLocaleString('en-US'))),
      h('div', null, h('dt', null, 'Messages'), h('dd', null, st.posts.toLocaleString('en-US'))),
      h('div', null, h('dt', null, 'Members'), h('dd', null, st.members.toLocaleString('en-US'))),
      st.newest ? h('div', null, h('dt', null, 'Newest member'), h('dd', null, h('a', { class: 'f-name', href: profileHref(st.newest) }, st.newest))) : null,
    ));

    show(...cats, stats);
  }

  async function viewSection(slug, page, tagSlug) {
    const qs = '?page=' + page + (tagSlug ? '&tag=' + encodeURIComponent(tagSlug) : '');
    const data = await api('GET', '/sections/' + encodeURIComponent(slug) + qs);
    const sec = data.section;
    const tags = new Map(data.tags.map((t) => [t.id, t]));
    const base = '?s=' + sec.slug + (data.tag ? '&tag=' + data.tag : '');
    const hrefFor = (p) => base + (p > 1 ? '&page=' + p : '');
    setTitle(sec.name + (data.page > 1 ? ' (page ' + data.page + ')' : ''));
    setCrumbs([{ label: sec.category, href: './#cat-' + slugify(sec.category) }, { label: sec.name }]);
    keepUrl(hrefFor(data.page));

    let action = null;
    if (!me && !config.read_only) action = h('a', { class: 'btn btn-red', href: '?login&next=' + encodeURIComponent('?new=' + sec.slug) }, 'Post thread');
    else if (canPost() && (!sec.staff_only || isStaff(me))) action = h('a', { class: 'btn btn-red', href: '?new=' + sec.slug }, 'Post thread');

    const head = h('div', { class: 'f-head' },
      h('div', null,
        h('h1', null, sec.name),
        sec.description ? h('p', null, sec.description) : null,
        sec.staff_only ? h('p', { class: 'small muted' }, 'Only staff start threads here. Everyone can reply.') : null,
      ),
      action,
    );

    const filter = data.tags.length ? h('div', { class: 'f-filter' },
      h('span', { class: 'f-filter-label' }, 'Quick filter:'),
      data.tags.map((t) => tagLabel(t, data.tag === t.slug ? '?s=' + sec.slug : '?s=' + sec.slug + '&tag=' + t.slug, data.tag === t.slug)),
      data.tag ? h('a', { class: 'f-filter-clear', href: '?s=' + sec.slug }, 'Show all') : null,
    ) : null;

    const rows = data.threads.map((t) => {
      // Page links after the starter's name: 1 2 3, or 1 … 7 8 9
      const pages = Math.ceil(t.post_count / POSTS_PER_PAGE);
      let mini = null;
      if (pages > 1) {
        const list = pages <= 4 ? range(1, pages) : [1, '…', pages - 2, pages - 1, pages];
        mini = h('span', { class: 'f-mini' }, list.map((p) => (p === '…' ? h('span', null, '…')
          : h('a', { href: '?t=' + t.id + (p > 1 ? '&page=' + p : ''), 'aria-label': 'Page ' + p }, p))));
      }
      return h('li', { class: 'f-thread' + (t.pinned ? ' is-pinned' : '') },
        h('a', { class: 'f-thread-av', href: t.author ? profileHref(t.author.username) : null, tabindex: '-1', 'aria-hidden': 'true' }, avatar(t.author, 36)),
        h('div', { class: 'f-thread-main' },
          h('p', { class: 'f-thread-title' },
            t.pinned ? h('span', { class: 'f-flag' }, 'Sticky') : null,
            t.locked ? h('span', { class: 'f-flag' }, 'Locked') : null,
            tagLabel(tags.get(t.tag_id)), tags.get(t.tag_id) ? ' ' : null,
            h('a', { href: '?t=' + t.id }, t.title)),
          t.blurb ? h('p', { class: 'f-thread-blurb' }, t.blurb) : null,
          h('p', { class: 'f-thread-meta' }, nameLink(t.author), ' · ', time(t.created_at), mini),
        ),
        h('dl', { class: 'f-thread-stats' },
          h('dt', null, 'Replies:'), h('dd', null, num(t.post_count - 1)),
          h('dt', null, 'Views:'), h('dd', null, num(t.view_count)),
        ),
        h('div', { class: 'f-thread-last' },
          h('a', { href: '?p=' + t.last_post_id }, time(t.last_post_at)),
          h('br'),
          nameLink(t.last_user),
        ),
      );
    });

    const empty = h('p', { class: 'f-empty' }, data.tag
      ? 'No threads with that tag yet.'
      : 'No threads yet.' + (action ? ' Start one!' : ''));

    show(head, h('section', { class: 'mod f-list', 'aria-label': 'Threads' },
      h('div', { class: 'f-bar' }, pager(data.page, data.pages, hrefFor) || h('span', { class: 'small muted' }, data.total + (data.total === 1 ? ' thread' : ' threads')), filter),
      rows.length ? h('ol', { class: 'f-threads' }, rows) : empty,
      data.pages > 1 ? h('div', { class: 'f-bar f-bar-bottom' }, pager(data.page, data.pages, hrefFor), action ? action.cloneNode(true) : null) : null,
    ));
  }

  // Threads this tab already counted a view for: paging, reloading or the redraw after a
  // reply or edit tells the API "seen", so a thread's views count visits, not page loads.
  const SEEN_KEY = 'hitclub-forum-seen';
  function seenThreads() {
    try { return JSON.parse(sessionStorage.getItem(SEEN_KEY)) || []; } catch (e) { return []; }
  }

  async function viewThread(id, pageAsked) {
    const seen = seenThreads();
    const data = await api('GET', '/threads/' + id + '?page=' + pageAsked + (seen.includes(id) ? '&seen=1' : ''));
    if (!seen.includes(id)) {
      try { sessionStorage.setItem(SEEN_KEY, JSON.stringify(seen.concat(id).slice(-200))); } catch (e) { /* storage blocked */ }
    }
    const t = data.thread;
    const tags = new Map(data.tags.map((x) => [x.id, x]));
    const hrefFor = (p) => '?t=' + t.id + (p > 1 ? '&page=' + p : '');
    const staff = isStaff(me);
    const mine = !!me && me.id === t.user_id;
    const canReply = canPost() && (!t.locked || staff);
    setTitle(t.title + (data.page > 1 ? ' (page ' + data.page + ')' : ''));
    setCrumbs([
      { label: t.section_category, href: './#cat-' + slugify(t.section_category) },
      { label: t.section_name, href: '?s=' + t.section_slug },
      { label: t.title },
    ]);
    keepUrl(hrefFor(data.page) + location.hash);

    let editor = null;

    const posts = data.posts.map((p, i) => {
      const n = (data.page - 1) * data.per_page + i + 1;
      const u = p.user;
      const own = !!me && u && me.id === u.id;
      const first = p.id === data.first_post_id;
      const body = h('div', { class: 'f-body' }, BB.render(p.body));
      const edited = h('p', { class: 'f-edited' }, p.edited_at ? ['Last edited: ', time(p.edited_at)] : null);
      const actions = h('div', { class: 'f-post-actions' });

      if (canReply) {
        actions.append(h('button', { class: 'f-act', type: 'button', onclick: () => {
          if (!editor) return;
          const ta = editor.textarea;
          ta.value = (ta.value && !ta.value.endsWith('\n') ? ta.value + '\n' : ta.value) + BB.quote(u ? u.username : 'Deleted', p.id, p.body);
          ta.dispatchEvent(new Event('input'));
          ta.focus();
          ta.scrollIntoView({ block: 'center' });
        } }, 'Quote'));
      }
      if (canPost() && (own || staff) && (!t.locked || staff)) {
        actions.append(h('button', { class: 'f-act', type: 'button', onclick: () => editPost(p, body, edited, actions) }, 'Edit'));
      }
      if (canPost() && ((own && !first) || (staff && !first))) {
        actions.append(h('button', { class: 'f-act', type: 'button', onclick: async () => {
          if (!window.confirm('Delete this post? This can’t be undone.')) return;
          try {
            await api('DELETE', '/posts/' + p.id);
            go(hrefFor(data.page));
          } catch (err) { window.alert(err.message); }
        } }, 'Delete'));
      }

      return h('article', { class: 'f-post', id: 'p' + p.id },
        h('div', { class: 'f-post-user' },
          u ? h('a', { href: profileHref(u.username), tabindex: '-1', 'aria-hidden': 'true' }, avatar(u, 96)) : avatar(null, 96),
          h('div', { class: 'f-post-who' },
            nameLink(u),
            u && u.title ? h('p', { class: 'f-utitle' }, u.title) : null,
            u ? badges(u) : null,
          ),
          u ? h('dl', { class: 'f-ustats' },
            h('dt', null, 'Joined:'), h('dd', null, day(u.created_at)),
            h('dt', null, 'Messages:'), h('dd', null, u.post_count.toLocaleString('en-US')),
          ) : null,
        ),
        h('div', { class: 'f-post-main' },
          h('div', { class: 'f-post-head' },
            time(p.created_at),
            h('a', { class: 'f-post-n', href: hrefFor(data.page) + '#p' + p.id, title: 'Link to this post' }, '#' + n),
          ),
          body,
          edited,
          actions,
        ),
      );
    });

    // Thread tools: rename (starter or staff), pin / lock / move (staff), delete.
    const tools = [];
    if (canPost() && ((mine && !t.locked) || staff)) {
      tools.push(h('button', { class: 'f-tool', type: 'button', onclick: () => editThreadForm(data, tags) }, 'Edit title'));
    }
    if (canPost() && staff) {
      tools.push(
        h('button', { class: 'f-tool', type: 'button', onclick: () => threadChange(t.id, { pinned: !t.pinned }, hrefFor(data.page)) }, t.pinned ? 'Unstick' : 'Stick'),
        h('button', { class: 'f-tool', type: 'button', onclick: () => threadChange(t.id, { locked: !t.locked }, hrefFor(data.page)) }, t.locked ? 'Unlock' : 'Lock'),
      );
      if (data.sections) {
        const sel = h('select', { class: 'f-tool', 'aria-label': 'Move to section', onchange: () => {
          if (sel.value && window.confirm('Move this thread to ' + sel.options[sel.selectedIndex].text + '?')) {
            threadChange(t.id, { section: sel.value }, hrefFor(data.page));
          } else sel.value = '';
        } },
        h('option', { value: '' }, 'Move to…'),
        data.sections.filter((s) => s.slug !== t.section_slug).map((s) => h('option', { value: s.slug }, s.name)));
        tools.push(sel);
      }
    }
    if (canPost() && (staff || (mine && t.post_count === 1))) {
      tools.push(h('button', { class: 'f-tool f-tool-danger', type: 'button', onclick: async () => {
        if (!window.confirm('Delete the whole thread “' + t.title + '” and every post in it? This can’t be undone.')) return;
        try {
          const out = await api('DELETE', '/threads/' + t.id);
          location.replace('?s=' + (out.section || t.section_slug));
        } catch (err) { window.alert(err.message); }
      } }, 'Delete thread'));
    }

    const head = h('div', { class: 'f-head f-thread-head', id: 'f-thread-head' },
      h('div', { class: 'f-thread-head-in' },
        h('h1', null, tagLabel(tags.get(t.tag_id)), tags.get(t.tag_id) ? ' ' : null, t.title),
        t.blurb ? h('p', { class: 'f-thread-sub' }, t.blurb) : null,
        h('p', { class: 'small muted' },
          'Started by ', h('a', { class: 'f-name', href: profileHref(t.author) }, t.author), ' · ', time(t.created_at),
          ' · Replies: ' + (t.post_count - 1).toLocaleString('en-US') + ' · Views: ' + t.view_count.toLocaleString('en-US'),
          t.pinned ? h('span', { class: 'f-flag' }, 'Sticky') : null,
          t.locked ? h('span', { class: 'f-flag' }, 'Locked') : null,
        ),
      ),
      tools.length ? h('div', { class: 'f-tools', role: 'group', 'aria-label': 'Thread tools' }, tools) : null,
    );

    const pg = () => pager(data.page, data.pages, hrefFor);

    let foot;
    if (canReply) {
      editor = makeEditor({
        submitLabel: 'Post reply',
        placeholder: 'Write your reply…',
        draft: draftKey('reply:' + t.id),
        onSubmit: async (text) => {
          const out = await api('POST', '/threads/' + t.id + '/posts', { body: text });
          go('?t=' + t.id + (out.page > 1 ? '&page=' + out.page : '') + '#p' + out.post_id);
        },
      });
      foot = h('section', { class: 'mod f-reply', id: 'reply' }, h('h2', { class: 'mh' }, 'Reply'), editor.form);
    } else if (!me && !config.read_only) {
      foot = h('p', { class: 'f-reply-note' }, h('a', { href: loginHref() }, 'Log in'), ' or ', h('a', { href: '?register' }, 'register'), ' to reply.');
    } else if (t.locked) {
      foot = h('p', { class: 'f-reply-note' }, 'This thread is locked. No new replies.');
    }

    show(
      head,
      pg() ? h('div', { class: 'f-bar f-bar-plain' }, pg()) : null,
      h('div', { class: 'f-posts' }, posts),
      pg() ? h('div', { class: 'f-bar f-bar-plain' }, pg()) : null,
      foot,
    );
    jumpToHash();
  }

  function editPost(p, body, edited, actions) {
    const ed = makeEditor({
      value: p.body,
      submitLabel: 'Save',
      rows: 8,
      onSubmit: async (text) => {
        const out = await api('PATCH', '/posts/' + p.id, { body: text });
        p.body = out.post.body;
        body.replaceChildren(BB.render(p.body));
        edited.replaceChildren('Last edited: ', time(out.post.edited_at));
        done();
      },
      onCancel: () => done(),
    });
    function done() {
      ed.form.replaceWith(body);
      actions.hidden = false;
      edited.hidden = false;
    }
    body.replaceWith(ed.form);
    actions.hidden = true;
    edited.hidden = true;
    ed.textarea.focus();
  }

  function editThreadForm(data, tags) {
    const t = data.thread;
    const head = document.getElementById('f-thread-head');
    const title = h('input', { type: 'text', id: 'f-et-title', maxlength: '100', value: t.title, required: true });
    const blurb = h('input', { type: 'text', id: 'f-et-blurb', maxlength: '140', value: t.blurb || '' });
    const tag = tagSelect(data.tags, t.tag_id ? (tags.get(t.tag_id) || {}).slug : '');
    const st = h('p', { class: 'f-status', role: 'status' });
    const form = h('form', { class: 'mod f-form f-form-wide', novalidate: true },
      h('h2', { class: 'mh' }, 'Edit thread'),
      h('div', { class: 'f-pad f-fields' },
        field('Tag', tag, 'f-et-tag'),
        field('Title', title, 'f-et-title'),
        field('Description (optional, one line under the title)', blurb, 'f-et-blurb'),
        h('div', { class: 'f-row' },
          h('button', { class: 'btn btn-red', type: 'submit' }, 'Save'),
          h('button', { class: 'btn', type: 'button', onclick: () => form.replaceWith(head) }, 'Cancel')),
        st,
      ),
    );
    tag.id = 'f-et-tag';
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status(st, 'Saving…');
      try {
        await api('PATCH', '/threads/' + t.id, { title: title.value, blurb: blurb.value, tag: tag.value || null });
        go('?t=' + t.id + (data.page > 1 ? '&page=' + data.page : ''));
      } catch (err) { status(st, err.message, true); }
    });
    head.replaceWith(form);
    title.focus();
  }

  async function threadChange(id, change, back) {
    try {
      await api('PATCH', '/threads/' + id, change);
      go(back);
    } catch (err) { window.alert(err.message); }
  }

  async function viewNewThread(slug) {
    const data = await api('GET', '/sections/' + encodeURIComponent(slug) + '?head=1');
    const sec = data.section;
    if (!me) { location.replace('?login&next=' + encodeURIComponent('?new=' + slug)); return; }
    setTitle('Post thread in ' + sec.name);
    setCrumbs([{ label: sec.category, href: './#cat-' + slugify(sec.category) }, { label: sec.name, href: '?s=' + sec.slug }, { label: 'Post thread' }]);
    if (!canPost()) { show(mod('Post thread', h('p', { class: 'f-pad' }, config.read_only ? 'Posting is off right now.' : 'You can’t post right now.'))); return; }
    if (sec.staff_only && !isStaff(me)) { show(mod('Post thread', h('p', { class: 'f-pad' }, 'Only staff start threads in ' + sec.name + '.'))); return; }

    const tag = tagSelect(data.tags, '');
    tag.id = 'f-nt-tag';
    const title = h('input', { type: 'text', id: 'f-nt-title', maxlength: '100', required: true, autocomplete: 'off' });
    const blurb = h('input', { type: 'text', id: 'f-nt-blurb', maxlength: '140', autocomplete: 'off' });
    const ed = makeEditor({
      submitLabel: 'Post thread',
      placeholder: 'Write the first post…',
      rows: 12,
      before: [
        h('div', { class: 'f-fields-row' },
          field('Tag', tag, 'f-nt-tag', 'f-field-tag'),
          field('Title', title, 'f-nt-title', 'f-field-grow')),
        field('Description (optional, one line under the title)', blurb, 'f-nt-blurb'),
      ],
      fields: { title, blurb, tag },
      draft: draftKey('new:' + sec.slug),
      onSubmit: async (text) => {
        if (title.value.trim().length < 3) { title.focus(); throw new Error('Give the thread a title.'); }
        const out = await api('POST', '/threads', { section: sec.slug, title: title.value, blurb: blurb.value, tag: tag.value || null, body: text });
        location.replace('?t=' + out.thread_id);
      },
    });
    show(h('div', { class: 'f-head' }, h('div', null, h('h1', null, 'Post thread'), h('p', null, 'in ', h('a', { href: '?s=' + sec.slug }, sec.name)))),
      mod(null, ed.form));
    title.focus();
  }

  async function viewProfile(name) {
    const data = await api('GET', '/users/' + encodeURIComponent(name));
    const u = data.user;
    setTitle(u.username);
    setCrumbs([{ label: 'Members' }, { label: u.username }]);

    const card = h('section', { class: 'mod f-profile' },
      h('h2', { class: 'mh' }, 'Profile'),
      h('div', { class: 'f-profile-in' },
        avatar(u, 120),
        h('div', { class: 'f-profile-info' },
          h('h1', { class: 'f-profile-name' }, nameLink(u)),
          u.title ? h('p', { class: 'f-utitle' }, u.title) : null,
          badges(u),
          h('dl', { class: 'f-profile-stats' },
            h('div', null, h('dt', null, 'Joined'), h('dd', null, day(u.created_at))),
            u.last_seen_at ? h('div', null, h('dt', null, 'Last seen'), h('dd', null, time(u.last_seen_at))) : null,
            h('div', null, h('dt', null, 'Messages'), h('dd', null, u.post_count.toLocaleString('en-US'))),
            h('div', null, h('dt', null, 'Threads'), h('dd', null, u.thread_count.toLocaleString('en-US'))),
          ),
        ),
      ),
      u.bio ? h('p', { class: 'f-bio' }, u.bio) : null,
      me && me.id === u.id ? h('p', { class: 'f-pad small' }, h('a', { href: '?account' }, 'Edit your profile »')) : null,
    );

    const recent = mod('Latest posts', data.recent.length
      ? h('ol', { class: 'f-recent' }, data.recent.map((p) => h('li', null,
        h('a', { class: 'f-recent-t', href: '?p=' + p.id }, p.thread_title),
        h('p', { class: 'f-recent-x' }, BB.strip(p.body).slice(0, 220) || '…'),
        h('p', { class: 'small muted' }, time(p.created_at)),
      )))
      : h('p', { class: 'f-pad muted' }, 'No posts yet.'));

    show(card, recent, staffPanel(u));
  }

  function staffPanel(u) {
    if (!canPost() || !isStaff(me) || me.id === u.id) return null;
    const out = [];
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const refresh = () => go(profileHref(u.username));
    const canTouch = u.role === 'member' || (u.role === 'mod' && isAdmin(me));

    if (canTouch) {
      if (u.banned) {
        out.push(h('div', { class: 'f-row' },
          h('span', null, 'Banned ' + (u.banned_until && u.banned_until < 253402300799000 ? 'until ' + day(u.banned_until) : 'for good') + (u.ban_reason ? ' (' + u.ban_reason + ')' : '') + '.'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { await api('POST', '/users/' + u.id + '/unban', {}); refresh(); } catch (err) { status(st, err.message, true); }
          } }, 'Unban')));
      } else {
        const days = h('select', { 'aria-label': 'Ban length' },
          [['1', '1 day'], ['3', '3 days'], ['7', '1 week'], ['30', '30 days'], ['365', '1 year'], ['', 'For good']].map(([v, l]) => h('option', { value: v }, l)));
        days.value = '7';
        const reason = h('input', { type: 'text', maxlength: '200', placeholder: 'Reason (they’ll see it)', 'aria-label': 'Ban reason' });
        out.push(h('form', { class: 'f-row', onsubmit: async (e) => {
          e.preventDefault();
          if (!window.confirm('Ban ' + u.username + '?')) return;
          try { await api('POST', '/users/' + u.id + '/ban', { days: days.value ? Number(days.value) : null, reason: reason.value }); refresh(); } catch (err) { status(st, err.message, true); }
        } }, h('b', null, 'Ban'), days, reason, h('button', { class: 'btn btn-red', type: 'submit' }, 'Ban')));
      }
      out.push(h('div', { class: 'f-row' },
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!window.confirm('Delete every thread and post by ' + u.username + ', and their picture? This is for spam and can’t be undone.')) return;
          try {
            const r = await api('POST', '/users/' + u.id + '/purge', {});
            status(st, 'Deleted ' + r.threads_deleted + ' threads and ' + r.replies_deleted + ' other posts.');
          } catch (err) { status(st, err.message, true); }
        } }, 'Delete all their posts'),
        h('span', { class: 'small muted' }, 'For spammers. Ban them first.')));
      if (u.avatar_url) {
        out.push(h('div', { class: 'f-row' },
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            if (!window.confirm('Remove ' + u.username + '’s picture?')) return;
            try { await api('DELETE', '/users/' + u.id + '/avatar'); refresh(); } catch (err) { status(st, err.message, true); }
          } }, 'Remove picture'),
          h('span', { class: 'small muted' }, 'For pictures that break the rules.')));
      }
    }

    if (isAdmin(me)) {
      const role = h('select', { 'aria-label': 'Role' }, [['member', 'Member'], ['mod', 'Moderator'], ['admin', 'Admin']].map(([v, l]) => h('option', { value: v }, l)));
      role.value = u.role;
      const artist = h('input', { type: 'checkbox', id: 'f-artist' });
      artist.checked = !!u.artist;
      out.push(h('form', { class: 'f-row', onsubmit: async (e) => {
        e.preventDefault();
        try { await api('PATCH', '/users/' + u.id, { role: role.value, artist: artist.checked }); refresh(); } catch (err) { status(st, err.message, true); }
      } }, h('b', null, 'Role'), role, h('label', { class: 'f-check', for: 'f-artist' }, artist, ' Artist badge'), h('button', { class: 'btn', type: 'submit' }, 'Save')));

      const shown = h('code', { class: 'f-temp' });
      out.push(h('div', { class: 'f-row' },
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!window.confirm('Give ' + u.username + ' a new temporary password? Their old one stops working and they’re logged out everywhere.')) return;
          try {
            const r = await api('POST', '/users/' + u.id + '/password', {});
            shown.textContent = r.password;
            status(st, 'New password for ' + u.username + ' (shown once; send it to them privately):');
            st.after(shown);
          } catch (err) { status(st, err.message, true); }
        } }, 'Reset password'),
        h('span', { class: 'small muted' }, 'For people who forgot theirs.')));
    }

    if (!out.length) return null;
    return h('section', { class: 'mod f-staff' }, h('h2', { class: 'mh' }, 'Moderation'), h('div', { class: 'f-pad f-fields' }, out, st));
  }

  async function viewAccount() {
    if (!token) { location.replace('?login&next=' + encodeURIComponent('?account')); return; }
    await api('GET', '/me');
    if (!me) { location.replace('?login&next=' + encodeURIComponent('?account')); return; }
    setTitle('Your account');
    setCrumbs([{ label: 'Your account' }]);

    // Profile
    const title = h('input', { type: 'text', id: 'f-ac-title', maxlength: '40', value: me.title || '' });
    // The link box only shows a linked picture; an uploaded one stays put unless the box changes.
    const linkOf = (m) => (m && m.avatar_url && !isUpload(m.avatar_url) ? m.avatar_url : '');
    let picStart = linkOf(me);
    const pic = h('input', { type: 'url', id: 'f-ac-pic', maxlength: '500', placeholder: 'https://…', value: picStart });
    const bio = h('textarea', { id: 'f-ac-bio', rows: '5', maxlength: '800' });
    bio.value = me.bio || '';
    const preview = h('div', { class: 'f-ac-preview' }, avatar(me, 96));
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const upBtn = h('button', { class: 'btn', type: 'button', disabled: !canPost(), onclick: () => file.click() }, 'Upload a picture');
    const rmBtn = h('button', { class: 'btn', type: 'button', hidden: !me.avatar_url }, 'Remove');
    const stPic = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const showPic = () => {
      preview.replaceChildren(avatar(me, 96));
      rmBtn.hidden = !me.avatar_url;
      pic.value = picStart = linkOf(me);
    };
    pic.addEventListener('change', () => preview.replaceChildren(avatar(pic.value.trim() ? { avatar_url: pic.value.trim() } : me, 96)));
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      status(stPic, '');
      let bmp;
      try { bmp = await openPicture(f); } catch (err) { status(stPic, err.message, true); return; }
      upBtn.disabled = true;
      try {
        const rect = await cropSquare(bmp); // they pick the square to keep, or cancel
        if (rect) {
          status(stPic, 'Uploading…');
          await api('POST', '/me/avatar', await encodePicture(bmp, { side: PIC_SIDE, maxBytes: PIC_MAX_BYTES, rect }));
          showPic();
          status(stPic, 'Picture saved.');
        }
      } catch (err) { status(stPic, err.message, true); }
      if (bmp.close) bmp.close();
      upBtn.disabled = !canPost();
    });
    rmBtn.addEventListener('click', async () => {
      status(stPic, 'Removing…');
      try {
        await api('DELETE', '/me/avatar');
        showPic();
        status(stPic, 'Picture removed.');
      } catch (err) { status(stPic, err.message, true); }
    });

    const st1 = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const profileForm = h('form', { class: 'f-pad f-fields', novalidate: true },
      h('div', { class: 'f-fields-row' }, preview, h('div', { class: 'f-field-grow f-fields' },
        h('div', { class: 'f-field' },
          h('span', { class: 'f-label' }, 'Picture'),
          h('div', { class: 'f-row' }, upBtn, rmBtn, file),
          h('p', { class: 'small muted' }, 'JPEG, PNG, WebP or GIF, any shape: you pick the square to keep. It’s shrunk to 256 × 256 (GIFs stop moving).'),
          stPic),
        field('Or a link to a picture (https://…)', pic, 'f-ac-pic'),
        field('Title (shows under your name on every post)', title, 'f-ac-title'))),
      field('About you', bio, 'f-ac-bio'),
      h('div', { class: 'f-row' }, h('button', { class: 'btn btn-red', type: 'submit', disabled: !canPost() }, 'Save profile')),
      st1);
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      status(st1, 'Saving…');
      const changes = { title: title.value, bio: bio.value };
      if (pic.value.trim() !== picStart) changes.avatar_url = pic.value;
      try {
        await api('PATCH', '/me', changes);
        showPic();
        status(st1, 'Saved.');
      } catch (err) { status(st1, err.message, true); }
    });

    // Password
    const cur = h('input', { type: 'password', id: 'f-ac-cur', autocomplete: 'current-password' });
    const pw1 = h('input', { type: 'password', id: 'f-ac-pw1', autocomplete: 'new-password', minlength: '8' });
    const pw2 = h('input', { type: 'password', id: 'f-ac-pw2', autocomplete: 'new-password', minlength: '8' });
    const st2 = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const pwForm = h('form', { class: 'f-pad f-fields f-narrow', novalidate: true },
      field('Current password', cur, 'f-ac-cur'),
      field('New password (8 characters or more)', pw1, 'f-ac-pw1'),
      field('New password again', pw2, 'f-ac-pw2'),
      h('div', { class: 'f-row' }, h('button', { class: 'btn', type: 'submit' }, 'Change password')),
      st2);
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (pw1.value !== pw2.value) { status(st2, 'The new passwords don’t match.', true); return; }
      status(st2, 'Changing…');
      try {
        await api('POST', '/me/password', { current: cur.value, password: pw1.value });
        cur.value = pw1.value = pw2.value = '';
        status(st2, 'Password changed. You’re logged out everywhere else.');
      } catch (err) { status(st2, err.message, true); }
    });

    const sessions = h('div', { class: 'f-pad f-row' },
      h('button', { class: 'btn', type: 'button', onclick: logout }, 'Log out'),
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!window.confirm('Log out on every device, this one too?')) return;
        try { await api('POST', '/me/logout-all', {}); } catch (e) { /* gone either way */ }
        setToken(''); setMe(null); location.href = './';
      } }, 'Log out everywhere'));

    show(
      h('div', { class: 'f-head' }, h('div', null, h('h1', null, 'Your account'), h('p', null, 'Logged in as ', nameLink(me), '.'))),
      config.email && me.email_pending && !me.email
        ? h('p', { class: 'f-note f-gap-b' }, 'Check your email: there’s a link to confirm ', h('strong', null, me.email_pending), ' (more under Email below).')
        : null,
      mod('Profile', profileForm),
      mod('Password', pwForm),
      config.email ? mod('Email', emailBox()) : null,
      mod('Log out', sessions),
    );
  }

  // Your email, only for password resets. A new one is kept once its confirm link is clicked.
  function emailBox() {
    const box = h('div', { class: 'f-pad f-fields f-narrow' });
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const render = () => {
      const addr = h('input', { type: 'email', autocomplete: 'email', maxlength: '254' });
      const pw = h('input', { type: 'password', autocomplete: 'current-password' });
      const send = h('button', { class: 'btn', type: 'submit' }, me.email ? 'Change email' : me.email_pending ? 'Use this one instead' : 'Add email');
      const remove = h('button', { class: 'btn', type: 'button', hidden: !me.email && !me.email_pending, onclick: async () => {
        if (me.email && !window.confirm('Take your email off? Then you can’t reset your password by email.')) return;
        status(st, 'Removing…');
        try { await api('DELETE', '/me/email'); render(); status(st, 'Email taken off.'); }
        catch (err) { status(st, err.message, true); }
      } }, me.email ? 'Take my email off' : 'Cancel');
      const form = h('form', { class: 'f-fields', novalidate: true },
        field(me.email ? 'New email' : me.email_pending ? 'Or a different email' : 'Email', addr, 'f-ac-email'),
        field('Your password', pw, 'f-ac-email-pw'),
        h('div', { class: 'f-row' }, send, remove));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!addr.value.trim()) { status(st, 'Enter your email address.', true); addr.focus(); return; }
        if (!pw.value) { status(st, 'Enter your password.', true); pw.focus(); return; }
        send.disabled = true;
        status(st, 'Sending…');
        try {
          await api('POST', '/me/email', { email: addr.value, password: pw.value });
          render();
          status(st, 'Sent. Click the link in that email to confirm it.');
        } catch (err) {
          status(st, err.message, true);
          send.disabled = false;
        }
      });
      const again = h('button', { class: 'f-act', type: 'button', onclick: async () => {
        again.disabled = true;
        status(st, 'Sending…');
        try { await api('POST', '/me/email/resend', {}); status(st, 'Sent again.'); }
        catch (err) { status(st, err.message, true); }
        again.disabled = false;
      } }, 'Send again');
      box.replaceChildren(...[
        me.email
          ? h('p', null, 'Your email is ', h('strong', { class: 'f-wrap' }, me.email), '. If you forget your password, a reset link goes there.')
          : me.email_pending ? null
            : h('p', null, 'There’s no email on your account. Add one so you can reset your password if you forget it.'),
        me.email_pending
          ? h('p', { class: 'f-note' }, me.email ? 'Changing to ' : 'Almost there: click the link sent to ',
            h('strong', null, me.email_pending), me.email ? ' once you click the link sent there' : '',
            ' (it works for 24 hours; check spam too). ', again)
          : null,
        form,
        st,
        h('p', { class: 'small muted' }, 'Nobody else on the forum sees your email. It’s only for password resets.'),
      ].filter(Boolean));
    };
    render();
    return box;
  }

  function viewLogin() {
    if (me) { location.replace(nextParam()); return; }
    setTitle('Log in');
    setCrumbs([{ label: 'Log in' }]);
    const name = h('input', { type: 'text', id: 'f-li-name', autocomplete: 'username', maxlength: '20', required: true });
    const pass = h('input', { type: 'password', id: 'f-li-pass', autocomplete: 'current-password', required: true });
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn btn-red', type: 'submit' }, 'Log in');
    const form = h('form', { class: 'f-pad f-fields', novalidate: true },
      field('Username', name, 'f-li-name'),
      field('Password', pass, 'f-li-pass'),
      h('div', { class: 'f-row' }, btn),
      st,
      h('p', { class: 'small muted' }, 'No account yet? ', h('a', { href: '?register' }, 'Register'), '. ',
        config.email
          ? ['Forgot your password? ', h('a', { href: '?forgot' }, 'Reset it'), '.']
          : ['Forgot your password? Email ', h('a', { href: 'mailto:HQ@hitclubrecords.com' }, 'HQ@hitclubrecords.com'), ' and an admin will reset it.']));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!name.value.trim() || !pass.value) { status(st, 'Enter your username and password.', true); return; }
      btn.disabled = true;
      status(st, 'Logging in…');
      try {
        const out = await api('POST', '/login', { username: name.value, password: pass.value });
        setToken(out.token);
        setMe(out.me);
        location.replace(nextParam());
      } catch (err) {
        status(st, err.message, true);
        btn.disabled = false;
      }
    });
    show(h('section', { class: 'mod f-form' }, h('h2', { class: 'mh' }, 'Log in'), form));
    name.focus();
  }

  function viewRegister() {
    if (me) { location.replace('./'); return; }
    setTitle('Register');
    setCrumbs([{ label: 'Register' }]);
    if (config.read_only) { show(mod('Register', h('p', { class: 'f-pad' }, 'Sign-ups are closed right now.'))); return; }
    const name = h('input', { type: 'text', id: 'f-rg-name', autocomplete: 'username', maxlength: '20', required: true });
    const pw1 = h('input', { type: 'password', id: 'f-rg-pw1', autocomplete: 'new-password', minlength: '8', required: true });
    const pw2 = h('input', { type: 'password', id: 'f-rg-pw2', autocomplete: 'new-password', minlength: '8', required: true });
    const mail = h('input', { type: 'email', autocomplete: 'email', maxlength: '254' });
    const trap = h('input', { type: 'text', id: 'f-rg-site', tabindex: '-1', autocomplete: 'off' });
    const ts = h('div', { class: 'ts-box' });
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn btn-red', type: 'submit' }, 'Register');
    const form = h('form', { class: 'f-pad f-fields', novalidate: true },
      field('Username (3–20 letters, numbers, spaces, _ . ! -). It shows on everything you post.', name, 'f-rg-name'),
      field('Password (8 characters or more)', pw1, 'f-rg-pw1'),
      field('Password again', pw2, 'f-rg-pw2'),
      config.email ? field('Email (optional: only for resetting your password, and nobody else sees it)', mail, 'f-rg-mail') : null,
      h('div', { class: 'gb-trap', 'aria-hidden': 'true' }, h('label', { for: 'f-rg-site' }, 'Website'), trap),
      ts,
      h('div', { class: 'f-row' }, btn),
      st,
      config.email
        ? h('p', { class: 'small muted' }, 'With an email on your account you can reset your password yourself. Without one, email ',
          h('a', { href: 'mailto:HQ@hitclubrecords.com' }, 'HQ@hitclubrecords.com'), ' and an admin will reset it. Be decent: spam and abuse get banned.')
        : h('p', { class: 'small muted' }, 'No email needed. If you forget your password, email ',
          h('a', { href: 'mailto:HQ@hitclubrecords.com' }, 'HQ@hitclubrecords.com'), ' and an admin will reset it. Be decent: spam and abuse get banned.'),
      h('p', { class: 'small muted' }, 'Already registered? ', h('a', { href: '?login' }, 'Log in'), '.'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!name.value.trim()) { status(st, 'Pick a username.', true); name.focus(); return; }
      if (pw1.value.length < 8) { status(st, 'Passwords need at least 8 characters.', true); pw1.focus(); return; }
      if (pw1.value !== pw2.value) { status(st, 'The passwords don’t match.', true); pw2.focus(); return; }
      btn.disabled = true;
      try {
        const payload = { username: name.value, password: pw1.value, website: trap.value };
        if (config.email && mail.value.trim()) payload.email = mail.value.trim();
        if (config.turnstile) {
          status(st, 'Checking you’re not a bot…');
          payload.turnstile = await turnstileToken(ts);
        }
        status(st, 'Making your account…');
        const out = await api('POST', '/register', payload);
        setToken(out.token);
        setMe(out.me);
        location.replace(payload.email ? '?account' : './'); // the account page says to check your email
      } catch (err) {
        status(st, err.message === 'bot-check' ? 'The bot check didn’t load. Try again.' : err.message, true);
        btn.disabled = false;
      }
    });
    show(h('section', { class: 'mod f-form' }, h('h2', { class: 'mh' }, 'Register'), form));
    name.focus();
  }

  /* ---------------- forgotten passwords and email links ---------------- */

  function viewForgot() {
    if (me) { location.replace('?account'); return; }
    setTitle('Forgot your password');
    setCrumbs([{ label: 'Log in', href: '?login' }, { label: 'Forgot your password' }]);
    const box = h('div', { class: 'f-pad f-fields' });
    const frame = h('section', { class: 'mod f-form' }, h('h2', { class: 'mh' }, 'Forgot your password'), box);
    if (!config.email) {
      box.append(h('p', null, 'Email ', h('a', { href: 'mailto:HQ@hitclubrecords.com' }, 'HQ@hitclubrecords.com'), ' from the address you’d like us to answer, say your username, and an admin will reset it.'));
      show(frame);
      return;
    }
    const name = h('input', { type: 'text', autocomplete: 'username', maxlength: '254', required: true });
    const ts = h('div', { class: 'ts-box' });
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn btn-red', type: 'submit' }, 'Send reset link');
    const form = h('form', { class: 'f-fields', novalidate: true },
      field('Your username or email', name, 'f-fg-name'),
      ts,
      h('div', { class: 'f-row' }, btn),
      st,
      h('p', { class: 'small muted' }, 'The link goes to the email on your account, if you added one and confirmed it. No email on it? Email ',
        h('a', { href: 'mailto:HQ@hitclubrecords.com' }, 'HQ@hitclubrecords.com'), ' and an admin will reset it.'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!name.value.trim()) { status(st, 'Enter your username or email.', true); name.focus(); return; }
      btn.disabled = true;
      try {
        const payload = { name: name.value.trim() };
        if (config.turnstile) {
          status(st, 'Checking you’re not a bot…');
          payload.turnstile = await turnstileToken(ts);
        }
        status(st, 'Sending…');
        await api('POST', '/password/forgot', payload);
        box.replaceChildren(
          h('p', null, 'If that account has a confirmed email, a reset link is on its way. It works for an hour.'),
          h('p', { class: 'small muted' }, 'Nothing after a few minutes? Check your spam folder. Still nothing? Email ',
            h('a', { href: 'mailto:HQ@hitclubrecords.com' }, 'HQ@hitclubrecords.com'), ' and an admin will reset it.'),
          h('p', null, h('a', { href: '?login' }, '« Back to log in')));
      } catch (err) {
        status(st, err.message === 'bot-check' ? 'The bot check didn’t load. Try again.' : err.message, true);
        btn.disabled = false;
      }
    });
    box.append(form);
    show(frame);
    name.focus();
  }

  const askAgain = () => h('p', null, h('a', { href: '?forgot' }, 'Ask for a new link'), '.');

  function viewReset(linkToken) {
    setTitle('Choose a new password');
    setCrumbs([{ label: 'Choose a new password' }]);
    const box = h('div', { class: 'f-pad f-fields' });
    show(h('section', { class: 'mod f-form' }, h('h2', { class: 'mh' }, 'Choose a new password'), box));
    if (!linkToken) {
      box.append(h('p', null, 'This page needs the link from your reset email: open it from there (each link works once).'), askAgain());
      return;
    }
    const pw1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', required: true });
    const pw2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', required: true });
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn btn-red', type: 'submit' }, 'Save new password');
    const form = h('form', { class: 'f-fields', novalidate: true },
      field('New password (8 characters or more)', pw1, 'f-rs-pw1'),
      field('New password again', pw2, 'f-rs-pw2'),
      h('div', { class: 'f-row' }, btn),
      st);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (pw1.value.length < 8) { status(st, 'Passwords need at least 8 characters.', true); pw1.focus(); return; }
      if (pw1.value !== pw2.value) { status(st, 'The passwords don’t match.', true); pw2.focus(); return; }
      btn.disabled = true;
      status(st, 'Saving…');
      try {
        const out = await api('POST', '/password/reset', { token: linkToken, password: pw1.value });
        setToken(out.token);
        setMe(out.me);
        box.replaceChildren(
          h('p', null, 'Your password is changed and you’re logged in as ', nameLink(out.me), '. Every other device was logged out.'),
          h('p', null, h('a', { href: './' }, 'Go to the forum »')));
      } catch (err) {
        if (err.data && err.data.code === 'link') box.replaceChildren(h('p', null, err.message), askAgain());
        else { status(st, err.message, true); btn.disabled = false; }
      }
    });
    box.append(form);
    pw1.focus();
  }

  async function viewConfirm(linkToken) {
    setTitle('Confirm your email');
    setCrumbs([{ label: 'Confirm your email' }]);
    const box = h('div', { class: 'f-pad' }, h('p', null, 'Confirming…'));
    show(h('section', { class: 'mod f-form' }, h('h2', { class: 'mh' }, 'Confirm your email'), box));
    const onward = () => h('p', null, me ? h('a', { href: '?account' }, 'Your account »') : h('a', { href: './' }, 'Go to the forum »'));
    if (!linkToken) {
      box.replaceChildren(h('p', null, 'This page needs the link from your email: open it from there.'), onward());
      return;
    }
    try {
      const out = await api('POST', '/email/confirm', { token: linkToken });
      box.replaceChildren(
        h('p', null, 'Done: ', h('strong', null, out.email), ' is confirmed for ', h('strong', null, out.username),
          '. If you ever forget your password, use “Forgot your password?” on the log-in page.'),
        onward());
    } catch (err) {
      box.replaceChildren(h('p', null, err.message), onward());
    }
  }

  /* ---------------- drafts ---------------- */

  // What you're writing is kept in this browser until it's posted, for each account and each
  // reply box or new thread, so leaving the page, a reload, a crash or an expired login
  // doesn't lose it. Drafts nobody came back to go after a month.
  const DRAFT_PREFIX = 'hitclub-forum-draft:';
  const DRAFT_DAYS = 30;
  const draftKey = (name) => (me ? DRAFT_PREFIX + me.id + ':' + name : null);

  function readDraft(key) {
    try {
      const d = JSON.parse(store('get', key));
      return d && typeof d.text === 'string' ? d : null;
    } catch (e) { return null; }
  }
  const writeDraft = (key, d) => store('set', key, JSON.stringify({ ...d, at: Date.now() }));
  const dropDraft = (key) => store('del', key);

  function pruneDrafts() {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(DRAFT_PREFIX)) continue;
        const d = readDraft(key);
        if (!d || !(d.at > Date.now() - DRAFT_DAYS * 864e5)) localStorage.removeItem(key);
      }
    } catch (e) { /* storage blocked: no drafts */ }
  }

  // Writing boxes on the page. Leaving the page asks first only while one holds something
  // unsent that was written or changed on this visit.
  const openEditors = new Set();
  window.addEventListener('beforeunload', (e) => {
    for (const ed of openEditors) {
      if (!ed.form.isConnected) { openEditors.delete(ed); continue; }
      if (ed.unsent() && ed.changedHere()) { e.preventDefault(); e.returnValue = ''; return; }
    }
  });

  /* ---------------- the writing box ---------------- */

  // draft: where to keep what's written (see draftKey); fields: other inputs kept with it,
  // e.g. a new thread's title.
  function makeEditor({ value = '', submitLabel, placeholder, rows = 8, before, fields, draft, onSubmit, onCancel }) {
    const ta = h('textarea', { rows: String(rows), maxlength: String(BODY_MAX), placeholder, 'aria-label': 'Message' });
    ta.value = value;
    const fieldList = Object.entries(fields || {});
    const startFields = fieldList.map(([, el]) => el.value);
    let sending = false;
    const unsent = () => !sending && (ta.value.trim() !== value.trim() || fieldList.some(([, el], i) => el.value !== startFields[i]));
    function saveDraft() {
      if (!draft) return;
      if (unsent()) writeDraft(draft, { text: ta.value, fields: Object.fromEntries(fieldList.map(([k, el]) => [k, el.value])) });
      else dropDraft(draft);
    }
    const saved = draft ? readDraft(draft) : null;
    if (saved) {
      ta.value = saved.text;
      for (const [k, el] of fieldList) if (saved.fields && typeof saved.fields[k] === 'string') el.value = saved.fields[k];
    }
    // What the box held when the page opened, a draft that came back included. Leaving only asks
    // if something changed since then: a draft that came back is still kept, so just opening a
    // page and leaving again never asks.
    const openText = ta.value;
    const openFields = fieldList.map(([, el]) => el.value);
    const changedHere = () => ta.value.trim() !== openText.trim() || fieldList.some(([, el], i) => el.value !== openFields[i]);
    for (const [, el] of fieldList) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', saveDraft);
    const preview = h('div', { class: 'f-body f-preview', hidden: true, 'aria-live': 'polite' });
    const st = h('p', { class: 'f-status', role: 'status', 'aria-live': 'polite' });
    const chars = h('span', { class: 'f-chars', 'aria-hidden': 'true' });
    const send = h('button', { class: 'btn btn-red', type: 'submit' }, submitLabel);
    let previewing = false;
    let uploading = 0;

    // Pictures: from the Upload button, pasted, or dropped on the box. Each goes up, then
    // [attach]ID[/attach] goes in where the cursor is.
    const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
    picker.addEventListener('change', () => {
      const files = [...picker.files];
      picker.value = '';
      if (files.length) addPictures(files);
    });
    function insert(text) {
      const s = ta.selectionStart;
      const before = ta.value.slice(0, s);
      ta.setRangeText((before && !before.endsWith('\n') ? '\n' : '') + text, s, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
      if (previewing) preview.replaceChildren(BB.render(ta.value));
    }
    async function addPictures(files) {
      const list = files.filter((f) => !f.type || f.type.startsWith('image/'));
      if (!list.length) { status(st, 'That isn’t a picture.', true); return; }
      uploading++;
      send.disabled = true;
      try {
        for (let i = 0; i < list.length; i++) {
          status(st, list.length > 1 ? `Uploading picture ${i + 1} of ${list.length}…` : 'Uploading picture…');
          const out = await api('POST', '/images', await postPicture(list[i]));
          insert('[attach]' + out.image.id + '[/attach]\n');
        }
        status(st, list.length > 1 ? 'Pictures added.' : 'Picture added.');
      } catch (err) {
        status(st, err.message, true);
      } finally {
        uploading--;
        send.disabled = uploading > 0;
      }
    }
    ta.addEventListener('paste', (e) => {
      const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      addPictures(files);
    });
    ta.addEventListener('dragover', (e) => {
      if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
    });
    ta.addEventListener('drop', (e) => {
      const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
      if (!files.length) return;
      e.preventDefault();
      addPictures(files);
    });

    function wrap(open, close, fallback) {
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const picked = ta.value.slice(s, e) || fallback || '';
      ta.setRangeText(open + picked + close, s, e, 'end');
      if (!ta.value.slice(s, e).length && !fallback) ta.setSelectionRange(s + open.length, s + open.length);
      ta.dispatchEvent(new Event('input'));
      ta.focus();
    }
    const tb = (label, title, fn, cls) => h('button', { class: 'f-tb' + (cls ? ' ' + cls : ''), type: 'button', title, 'aria-label': title, onclick: fn }, label);
    const pv = tb('Preview', 'Preview', () => {
      previewing = !previewing;
      pv.setAttribute('aria-pressed', String(previewing));
      if (previewing) preview.replaceChildren(ta.value.trim() ? BB.render(ta.value) : h('span', { class: 'muted' }, 'Nothing to preview.'));
      preview.hidden = !previewing;
      ta.hidden = previewing;
    }, 'f-tb-pv');
    pv.setAttribute('aria-pressed', 'false');

    const toolbar = h('div', { class: 'f-toolbar', role: 'toolbar', 'aria-label': 'Formatting' },
      tb(h('b', null, 'B'), 'Bold', () => wrap('[b]', '[/b]')),
      tb(h('i', null, 'I'), 'Italic', () => wrap('[i]', '[/i]')),
      tb(h('u', null, 'U'), 'Underline', () => wrap('[u]', '[/u]')),
      tb(h('s', null, 'S'), 'Strikethrough', () => wrap('[s]', '[/s]')),
      h('span', { class: 'f-tb-gap' }),
      tb('Link', 'Link', () => {
        const url = window.prompt('Link address (https://…)', 'https://');
        if (url && url !== 'https://') wrap('[url=' + url.trim() + ']', '[/url]', url.trim());
      }),
      tb('Upload image', 'Upload a picture (you can also paste or drop one into the box)', () => picker.click()),
      tb('Image link', 'Picture from a link', () => {
        const url = window.prompt('Image address (https://…)', 'https://');
        if (url && url !== 'https://') wrap('[img]' + url.trim(), '[/img]');
      }),
      tb('Quote', 'Quote', () => wrap('[quote]', '[/quote]')),
      tb('Spoiler', 'Spoiler', () => wrap('[spoiler]', '[/spoiler]')),
      tb('Code', 'Code', () => wrap('[code]', '[/code]')),
      h('span', { class: 'f-tb-gap' }),
      pv,
    );

    function count() {
      chars.textContent = ta.value.length.toLocaleString('en-US') + '/' + BODY_MAX.toLocaleString('en-US');
      chars.classList.toggle('is-near', ta.value.length > BODY_MAX - 500);
    }
    ta.addEventListener('input', () => { count(); saveDraft(); if (st.textContent && !st.classList.contains('is-error')) status(st, ''); });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
    });
    count();

    const form = h('form', { class: 'f-editor', novalidate: true },
      before || null,
      toolbar, picker, ta, preview,
      h('div', { class: 'f-editor-send' },
        h('div', { class: 'f-row' }, send, onCancel ? h('button', { class: 'btn', type: 'button', onclick: onCancel }, 'Cancel') : null),
        chars),
      st,
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (uploading) { status(st, 'Wait for the pictures to finish uploading.', true); return; }
      if (!ta.value.trim()) { status(st, 'Write something first.', true); if (previewing) pv.click(); ta.focus(); return; }
      send.disabled = true;
      sending = true;
      status(st, 'Posting…');
      try {
        await onSubmit(ta.value);
        if (draft) dropDraft(draft);
        status(st, '');
      } catch (err) {
        sending = false;
        saveDraft();
        status(st, err.message, true);
        send.disabled = false;
      }
    });

    if (saved) {
      st.replaceChildren('Your unsent draft is back. ', h('button', { class: 'f-act', type: 'button', onclick: () => {
        ta.value = value;
        fieldList.forEach(([, el], i) => { el.value = startFields[i]; });
        dropDraft(draft);
        count();
        status(st, '');
        if (previewing) pv.click();
        ta.focus();
      } }, 'Throw it away'));
    }

    const editor = { form, textarea: ta, unsent, changedHere };
    openEditors.add(editor);
    return editor;
  }

  function field(label, input, id, cls) {
    if (id) input.id = id;
    return h('div', { class: 'f-field' + (cls ? ' ' + cls : '') }, h('label', { for: id }, label), input);
  }

  function tagSelect(tags, selected) {
    const sel = h('select', null, h('option', { value: '' }, '(none)'), tags.map((t) => h('option', { value: t.slug }, t.label)));
    sel.value = selected || '';
    return sel;
  }

  /* ---------------- profile pictures ---------------- */

  const PIC_SIDE = 256;
  const PIC_MAX_BYTES = 100000;             // the API's AVATAR_MAX_BYTES
  const POST_PIC_SIDE = 1600;               // pictures in posts: longest side
  const POST_PIC_MAX_BYTES = 1500000;
  const GIF_MAX_BYTES = 4 * 1024 * 1024;    // the API's IMAGE_MAX_BYTES

  // Any picture the browser can open (a GIF gives its first frame).
  async function openPicture(f) {
    if (f.type && !f.type.startsWith('image/')) throw new Error('That file isn’t a picture.');
    if (f.size > 25 * 1024 * 1024) throw new Error('That picture is too big (25 MB at most).');
    try { return await createImageBitmap(f); } catch (e) { throw new Error('That picture couldn’t be opened. Try a JPEG or PNG.'); }
  }

  // The picture, or the part of it in rect ({ x, y, w, h } in its own pixels), shrunk to `side`
  // on its longest side, as WebP, or JPEG where the browser can't make WebP. Redrawing it also
  // drops hidden data such as where a photo was taken.
  async function encodePicture(bmp, { side, maxBytes, rect }) {
    const { x: sx, y: sy, w: sw, h: sh } = rect || { x: 0, y: 0, w: bmp.width, h: bmp.height };
    const scale = Math.min(1, side / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const ht = Math.max(1, Math.round(sh * scale));
    const canvas = h('canvas', { width: w, height: ht });
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, ht);
    const encode = (type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));
    for (const q of [0.88, 0.75, 0.6, 0.45]) {
      let blob = await encode('image/webp', q);
      if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg', q);
      if (blob && blob.size <= maxBytes) return blob;
    }
    throw new Error('That picture couldn’t be made small enough.');
  }

  async function shrinkPicture(f, { side, maxBytes }) {
    const bmp = await openPicture(f);
    try { return await encodePicture(bmp, { side, maxBytes }); } finally { if (bmp.close) bmp.close(); }
  }

  // A window for picking the square of a profile picture: drag the picture (or use the arrow
  // keys), zoom with the slider, the mouse wheel, two fingers or + and −. Resolves to the square
  // in the picture's own pixels ({ x, y, w, h }), or null if they cancel.
  function cropSquare(bmp) {
    return new Promise((resolve) => {
      const W = bmp.width, H = bmp.height, short = Math.min(W, H);
      const MAX_ZOOM = 4;
      let zoom = 1, cx = W / 2, cy = H / 2; // zoom 1 = the whole short side; (cx, cy) = the square's middle
      let size = 0, edge = 0, box = 0, dpr = 1; // the stage in CSS pixels, the dimmed edge, the square

      const stage = h('canvas', { class: 'f-crop-stage', tabindex: '0', 'aria-label': 'Your picture. Drag it or use the arrow keys to move it; + and − zoom.' });
      const previews = [96, 36].map((s) => {
        const c = h('canvas', { class: 'f-av', width: s * 2, height: s * 2 });
        c.style.width = c.style.height = s + 'px';
        return c;
      });
      const slider = h('input', { type: 'range', min: '1', max: String(MAX_ZOOM), step: '0.01', value: '1', 'aria-label': 'Zoom' });
      const zoomOut = h('button', { class: 'f-tool', type: 'button', 'aria-label': 'Zoom out' }, '−');
      const zoomIn = h('button', { class: 'f-tool', type: 'button', 'aria-label': 'Zoom in' }, '+');
      const saveBtn = h('button', { class: 'btn btn-red', type: 'button' }, 'Use this square');
      const cancelBtn = h('button', { class: 'btn', type: 'button' }, 'Cancel');
      const dlg = h('dialog', { class: 'mod f-crop', 'aria-labelledby': 'f-crop-h' },
        h('h2', { class: 'mh', id: 'f-crop-h' }, 'Crop your picture'),
        h('div', { class: 'f-crop-body' },
          h('div', { class: 'f-crop-main' },
            stage,
            h('div', { class: 'f-crop-zoom' }, zoomOut, slider, zoomIn)),
          h('div', { class: 'f-crop-side' },
            h('span', { class: 'f-label' }, 'How it looks'),
            h('div', { class: 'f-crop-pv' }, previews))),
        h('p', { class: 'small muted f-crop-hint' }, 'Drag the picture to place it in the square. Zoom with the slider, the mouse wheel or two fingers.'),
        h('div', { class: 'f-row f-crop-btns' }, saveBtn, cancelBtn));

      const scale = () => (box / short) * zoom; // CSS pixels per picture pixel
      function clamp() {
        const half = short / zoom / 2;
        cx = Math.min(Math.max(cx, half), W - half);
        cy = Math.min(Math.max(cy, half), H - half);
      }
      function square() {
        const side = Math.min(short, short / zoom);
        return {
          x: Math.min(Math.max(cx - side / 2, 0), W - side),
          y: Math.min(Math.max(cy - side / 2, 0), H - side),
          w: side,
          h: side,
        };
      }

      let queued = false;
      function draw() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          if (!size) return;
          const ctx = stage.getContext('2d');
          const s = scale();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#070708';
          ctx.fillRect(0, 0, size, size);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(bmp, size / 2 - cx * s, size / 2 - cy * s, W * s, H * s);
          // Dim everything outside the square, then outline it.
          ctx.fillStyle = 'rgba(0, 0, 0, .62)';
          ctx.beginPath();
          ctx.rect(0, 0, size, size);
          ctx.rect(edge, edge, box, box);
          ctx.fill('evenodd');
          ctx.strokeStyle = '#ece4d0';
          ctx.lineWidth = 1;
          ctx.strokeRect(edge - 0.5, edge - 0.5, box + 1, box + 1);
          const r = square();
          for (const c of previews) {
            const pc = c.getContext('2d');
            pc.imageSmoothingQuality = 'high';
            pc.clearRect(0, 0, c.width, c.height);
            pc.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
          }
        });
      }

      function layout() {
        size = stage.clientWidth;
        dpr = window.devicePixelRatio || 1;
        stage.width = stage.height = Math.round(size * dpr);
        edge = Math.round(size * 0.07);
        box = size - 2 * edge;
        draw();
      }

      // Zoom keeping the picture still under (px, py), a point on the screen (the middle if none).
      function zoomTo(z, px, py) {
        const r = stage.getBoundingClientRect();
        const dx = px == null ? 0 : px - r.left - size / 2;
        const dy = py == null ? 0 : py - r.top - size / 2;
        const before = scale();
        const ux = cx + dx / before, uy = cy + dy / before;
        zoom = Math.min(MAX_ZOOM, Math.max(1, z));
        cx = ux - dx / scale();
        cy = uy - dy / scale();
        clamp();
        slider.value = String(zoom);
        draw();
      }
      function move(dx, dy) { // CSS pixels, the way the picture moves
        const s = scale();
        cx -= dx / s;
        cy -= dy / s;
        clamp();
        draw();
      }

      // Dragging with a mouse or a finger; two fingers pinch to zoom.
      const pointers = new Map();
      let pinch = null;
      const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
      const middle = () => { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
      const startPinch = () => { pinch = pointers.size === 2 ? { d: spread(), zoom, ...middle() } : null; };
      stage.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        e.preventDefault();
        stage.focus({ preventScroll: true });
        stage.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        startPinch();
        stage.classList.add('is-dragging');
      });
      stage.addEventListener('pointermove', (e) => {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX;
        p.y = e.clientY;
        if (pointers.size === 1) { move(dx, dy); return; }
        if (!pinch) return;
        const m = middle();
        move(m.x - pinch.x, m.y - pinch.y);
        pinch.x = m.x;
        pinch.y = m.y;
        zoomTo(pinch.zoom * spread() / pinch.d, m.x, m.y);
      });
      const lift = (e) => {
        if (!pointers.delete(e.pointerId)) return;
        startPinch();
        if (!pointers.size) stage.classList.remove('is-dragging');
      };
      stage.addEventListener('pointerup', lift);
      stage.addEventListener('pointercancel', lift);
      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * size : e.deltaY;
        zoomTo(zoom * Math.exp(-dy * 0.0015), e.clientX, e.clientY);
      }, { passive: false });
      stage.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 50 : 10;
        const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (moves[e.key]) move(...moves[e.key]);
        else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.15);
        else if (e.key === '-' || e.key === '_') zoomTo(zoom / 1.15);
        else return;
        e.preventDefault();
      });
      slider.addEventListener('input', () => zoomTo(Number(slider.value)));
      zoomOut.addEventListener('click', () => zoomTo(zoom / 1.25));
      zoomIn.addEventListener('click', () => zoomTo(zoom * 1.25));

      let result = null;
      saveBtn.addEventListener('click', () => { result = square(); dlg.close(); });
      cancelBtn.addEventListener('click', () => dlg.close());
      const watch = new ResizeObserver(layout);
      dlg.addEventListener('close', () => {
        watch.disconnect();
        dlg.remove();
        resolve(result);
      });
      document.body.append(dlg);
      dlg.showModal();
      stage.focus();
      watch.observe(stage);
      layout();
    });
  }

  // A picture for a post: GIFs go up as they are, so they keep moving; everything else is shrunk.
  async function postPicture(f) {
    if (f.type === 'image/gif') {
      if (f.size > GIF_MAX_BYTES) throw new Error('GIFs can be 4 MB at most.');
      return f;
    }
    return shrinkPicture(f, { side: POST_PIC_SIDE, maxBytes: POST_PIC_MAX_BYTES });
  }

  /* ---------------- bot check (only if Turnstile is on in the API) ---------------- */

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

  async function turnstileToken(box) {
    await loadTurnstile();
    return new Promise((resolve, reject) => {
      if (box.dataset.wid) { try { window.turnstile.remove(box.dataset.wid); } catch (e) { /* already gone */ } }
      box.dataset.wid = window.turnstile.render(box, {
        sitekey: config.turnstile,
        theme: 'dark',
        appearance: 'interaction-only',
        callback: resolve,
        'error-callback': () => reject(new Error('bot-check')),
      });
    });
  }

  /* ---------------- odds and ends ---------------- */

  function slugify(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function range(a, b) {
    const out = [];
    for (let i = a; i <= b; i++) out.push(i);
    return out;
  }

  const ICONS = {
    bubble: 'M4 5h16v11H9l-5 4z',
    megaphone: 'M3 10v4h3l6 4V6L6 10zM15 9a4 4 0 010 6M18 6a8 8 0 010 12',
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }

  // Put the canonical address in the bar (e.g. after a page number was out of range).
  function keepUrl(search) {
    const want = search.split('#')[0];
    if (location.search !== want && want.startsWith('?')) history.replaceState(null, '', want + location.hash);
  }

  // Show the result of posting, editing or moderating without reloading the page. It replaces
  // the history entry, so Back goes to where you were before, not to the same page again.
  function go(href) {
    history.replaceState(null, '', href);
    route();
  }

  function jumpToHash() {
    const m = location.hash.match(/^#(p\d+|reply)$/);
    if (!m) { window.scrollTo(0, 0); return; }
    const target = document.getElementById(m[1]);
    if (!target) return;
    target.scrollIntoView({ block: 'start' });
    if (m[1] !== 'reply') {
      target.classList.remove('is-hl');
      void target.offsetWidth;
      target.classList.add('is-hl');
    }
  }

  /* ---------------- start ---------------- */

  async function route() {
    const q = new URLSearchParams(location.search);
    // A link from an email carries its token after the #: take it, and drop it from the address bar.
    let linkToken = '';
    if ((q.has('reset') || q.has('confirm')) && location.hash.length > 1) {
      linkToken = location.hash.slice(1);
      history.replaceState(null, '', location.pathname + location.search);
    }
    const page = (key) => {
      const v = q.get(key);
      return v === 'last' ? 'last' : Math.max(1, parseInt(v, 10) || 1);
    };
    try {
      if (q.has('t')) await viewThread(parseInt(q.get('t'), 10) || 0, page('page'));
      else if (q.has('p')) {
        const out = await api('GET', '/posts/' + (parseInt(q.get('p'), 10) || 0) + '/where');
        location.replace('?t=' + out.thread_id + (out.page > 1 ? '&page=' + out.page : '') + '#p' + q.get('p'));
      }
      else if (q.has('s')) await viewSection(q.get('s'), page('page'), q.get('tag'));
      else if (q.has('new')) await viewNewThread(q.get('new'));
      else if (q.has('u')) await viewProfile(q.get('u'));
      else if (q.has('account')) await viewAccount();
      else if (['login', 'register', 'forgot', 'reset', 'confirm'].some((k) => q.has(k))) {
        // Opened straight from a link: ask the API who's logged in and how the forum is set up.
        if ((token && !me) || !configLoaded) await api('GET', '/me').catch(() => null);
        if (q.has('login')) viewLogin();
        else if (q.has('register')) viewRegister();
        else if (q.has('forgot')) viewForgot();
        else if (q.has('reset')) viewReset(linkToken);
        else await viewConfirm(linkToken);
      }
      else await viewIndex();
      if (!q.has('t')) window.scrollTo(0, 0);
    } catch (err) {
      showError(err);
    }
  }

  renderUserBox();
  window.addEventListener('popstate', route);
  // A page the browser brings back from its back/forward cache shows what it showed when you
  // left: load it fresh instead. Unsent text needn't be asked about: its draft comes back.
  window.addEventListener('pageshow', (e) => { if (e.persisted) { openEditors.clear(); location.reload(); } });
  pruneDrafts();
  route();
})();
