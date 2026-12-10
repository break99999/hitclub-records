/* Hitclub forum — post formatting (BBCode).
 *
 *   [b]bold[/b]  [i]italic[/i]  [u]underline[/u]  [s]strike[/s]
 *   [url]https://…[/url]  [url=https://…]text[/url]  (bare https:// addresses become links too)
 *   [img]https://…[/img]  [attach]ID[/attach] (a picture uploaded to the forum)
 *   [quote]…[/quote]  [quote=Name]…[/quote]  [quote="Name, post: 123"]…[/quote]
 *   [spoiler]…[/spoiler]  [spoiler=title]…[/spoiler]
 *   [code]…[/code]
 *
 * Everything is built as DOM nodes with text set as text, never as HTML, so a
 * post can't inject markup. Tags that don't close, or addresses that aren't
 * http(s), are shown as the plain text that was typed.
 */
(function () {
  'use strict';

  const KINDS = { b: 'inline', i: 'inline', u: 'inline', s: 'inline', url: 'inline', img: 'literal', attach: 'literal', code: 'literal', quote: 'block', spoiler: 'block' };
  const BLOCKS = new Set(['quote', 'spoiler', 'code']);
  const TAG_RE = /\[(\/?)(b|i|u|s|url|img|attach|quote|spoiler|code)(?:=("[^"\]\n]{0,300}"|[^\]\n]{0,300}))?\]/gi;
  const LINK_RE = /\bhttps?:\/\/[^\s<>"'[\]]+/gi;
  const MAX_DEPTH = 12;

  const unquote = (arg) => (arg == null ? null : arg.replace(/^"(.*)"$/, '$1').trim());

  /* ---------------- text -> tree ---------------- */

  function parse(text) {
    const root = { tag: null, children: [], closed: true };
    const stack = [root];
    const re = new RegExp(TAG_RE.source, 'gi');
    let pos = 0;
    let m;
    while ((m = re.exec(text))) {
      const [raw, closing, nameRaw, argRaw] = m;
      const name = nameRaw.toLowerCase();
      const top = stack[stack.length - 1];
      if (m.index > pos) top.children.push(text.slice(pos, m.index));
      pos = m.index + raw.length;

      if (closing) {
        let i = stack.length - 1;
        while (i > 0 && stack[i].tag !== name) i--;
        if (i === 0) { top.children.push(raw); continue; } // a closing tag with nothing open
        while (stack.length - 1 > i) stack.pop();          // tags opened in between stay unclosed (shown as text)
        stack.pop().closed = true;
        continue;
      }

      // [code], [img], [attach] and a plain [url]: everything up to the closing tag is taken as it is.
      if (KINDS[name] === 'literal' || (name === 'url' && argRaw == null)) {
        const end = new RegExp('\\[/' + name + '\\]', 'gi');
        end.lastIndex = pos;
        const e = end.exec(text);
        if (!e) { top.children.push(raw); continue; }
        top.children.push({ tag: name, arg: unquote(argRaw), raw, closeRaw: e[0], text: text.slice(pos, e.index), closed: true, literal: true });
        pos = e.index + e[0].length;
        re.lastIndex = pos;
        continue;
      }

      if (stack.length > MAX_DEPTH) { top.children.push(raw); continue; }
      const node = { tag: name, arg: unquote(argRaw), raw, children: [], closed: false };
      top.children.push(node);
      stack.push(node);
    }
    if (pos < text.length) stack[stack.length - 1].children.push(text.slice(pos));
    return root;
  }

  /* ---------------- tree -> DOM ---------------- */

  function el(tag, className) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    return n;
  }

  function safeHref(value, httpsOnly) {
    let url;
    try { url = new URL(String(value).trim()); } catch (e) { return null; }
    if (url.protocol !== 'https:' && (httpsOnly || url.protocol !== 'http:')) return null;
    return url.href;
  }

  function link(href, label) {
    const a = el('a');
    a.href = href;
    a.rel = 'nofollow ugc noopener noreferrer';
    a.target = '_blank';
    if (label != null) a.textContent = label;
    return a;
  }

  // Plain text, with bare web addresses turned into links (not inside other links).
  function addText(parent, text, inLink) {
    if (!text) return;
    if (inLink) { parent.append(text); return; }
    let pos = 0;
    let m;
    const re = new RegExp(LINK_RE.source, 'gi');
    while ((m = re.exec(text))) {
      let url = m[0];
      const trail = url.match(/[.,!?;:)'"]+$/);
      if (trail) url = url.slice(0, -trail[0].length);
      const href = safeHref(url);
      if (!href) continue;
      parent.append(text.slice(pos, m.index), link(href, url));
      pos = m.index + url.length;
      re.lastIndex = pos;
    }
    parent.append(text.slice(pos));
  }

  const isBlock = (n) => n && typeof n === 'object' && n.closed && BLOCKS.has(n.tag);

  function renderChildren(children, parent, inLink) {
    children.forEach((child, i) => {
      if (typeof child === 'string') {
        let t = child;
        // A line break right next to a quote/spoiler/code box would add an empty line: drop it.
        if (isBlock(children[i - 1])) t = t.replace(/^\n/, '');
        if (isBlock(children[i + 1])) t = t.replace(/\n$/, '');
        addText(parent, t, inLink);
        return;
      }
      renderNode(child, parent, inLink);
    });
  }

  function asText(node) {
    return node.raw + (node.literal ? node.text + node.closeRaw : '');
  }

  // Inside a box, the first and last line breaks are just the typing around the tags.
  function trimEdges(children) {
    const list = children.slice();
    if (typeof list[0] === 'string') list[0] = list[0].replace(/^\n/, '');
    const last = list.length - 1;
    if (typeof list[last] === 'string') list[last] = list[last].replace(/\n$/, '');
    return list;
  }

  function renderNode(node, parent, inLink) {
    if (!node.closed) {
      addText(parent, node.raw, inLink);
      renderChildren(node.children, parent, inLink);
      return;
    }
    let out;
    switch (node.tag) {
      case 'b': out = el('strong'); break;
      case 'i': out = el('em'); break;
      case 'u': out = el('u'); break;
      case 's': out = el('s'); break;
      case 'url': {
        // A link inside a link: keep the words, drop the inner link.
        if (inLink) {
          if (node.literal) addText(parent, node.text, true);
          else renderChildren(node.children, parent, true);
          return;
        }
        const href = safeHref(node.literal ? node.text : node.arg);
        if (!href) {
          addText(parent, node.raw, inLink);
          if (node.literal) addText(parent, node.text + node.closeRaw, inLink);
          else { renderChildren(node.children, parent, inLink); addText(parent, '[/url]', inLink); }
          return;
        }
        const a = link(href, node.literal ? node.text.trim() : null);
        if (!node.literal) renderChildren(node.children, a, true);
        parent.append(a);
        return;
      }
      case 'img': {
        const src = safeHref(node.text, true);
        if (!src) { addText(parent, asText(node), inLink); return; }
        const img = el('img', 'bb-img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        parent.append(img);
        return;
      }
      case 'attach': {
        // Uploaded pictures live on the forum API (imageBase, set by the page). Click for full size.
        const id = node.text.trim().toLowerCase();
        if (!/^[a-f0-9]{16}$/.test(id) || !api.imageBase) { addText(parent, asText(node), inLink); return; }
        const src = api.imageBase + '/images/' + id;
        const img = el('img', 'bb-img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        if (inLink) { parent.append(img); return; }
        const a = link(src);
        a.className = 'bb-attach';
        a.title = 'Open the full picture';
        a.append(img);
        parent.append(a);
        return;
      }
      case 'code': {
        const pre = el('pre', 'bb-code');
        const code = el('code');
        code.textContent = node.text.replace(/^\n/, '').replace(/\n$/, '');
        pre.append(code);
        parent.append(pre);
        return;
      }
      case 'quote': {
        const q = el('blockquote', 'bb-quote');
        if (node.arg) {
          const by = el('div', 'bb-quote-by');
          const m = node.arg.match(/^(.*?),\s*post:\s*(\d+)\s*$/);
          const who = (m ? m[1] : node.arg).trim();
          by.append(who + ' said:');
          if (m) {
            const jump = el('a', 'bb-quote-jump');
            jump.href = '?p=' + m[2];
            jump.textContent = '↑';
            jump.title = 'Go to the quoted post';
            by.append(' ', jump);
          }
          q.append(by);
        }
        const body = el('div', 'bb-quote-body');
        renderChildren(trimEdges(node.children), body, inLink);
        q.append(body);
        parent.append(q);
        return;
      }
      case 'spoiler': {
        const d = el('details', 'bb-spoiler');
        const s = el('summary');
        s.textContent = node.arg ? 'Spoiler: ' + node.arg : 'Spoiler';
        const body = el('div');
        renderChildren(trimEdges(node.children), body, inLink);
        d.append(s, body);
        parent.append(d);
        return;
      }
      default:
        addText(parent, asText(node), inLink);
        return;
    }
    renderChildren(node.children, out, inLink);
    parent.append(out);
  }

  function render(text) {
    const frag = document.createDocumentFragment();
    renderChildren(parse(String(text || '')).children, frag, false);
    return frag;
  }

  /* ---------------- helpers for the page ---------------- */

  // Takes out quotes (innermost first), so a quote of a quote doesn't pile up.
  function stripQuotes(text) {
    let prev;
    let out = String(text || '');
    do {
      prev = out;
      out = out.replace(/\[quote(?:=[^\]\n]*)?\](?:(?!\[quote)[\s\S])*?\[\/quote\]\n?/gi, '');
    } while (out !== prev);
    return out.trim();
  }

  // Short plain-text version, for previews of a post.
  function strip(text) {
    return stripQuotes(text)
      .replace(/\[(img|attach)\][\s\S]*?\[\/\1\]/gi, '[image]')
      .replace(/\[spoiler(?:=[^\]\n]*)?\][\s\S]*?\[\/spoiler\]/gi, '[spoiler]')
      .replace(new RegExp(TAG_RE.source, 'gi'), '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function quote(name, postId, body) {
    return '[quote="' + name + ', post: ' + postId + '"]\n' + stripQuotes(body) + '\n[/quote]\n';
  }

  const api = { render, strip, quote, imageBase: '' };
  window.HitclubBB = api;
})();
