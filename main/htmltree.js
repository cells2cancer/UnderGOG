'use strict';
// Reads a wiki page's HTML and keeps only what belongs in a guide: text, lists, tables and pictures.
const VOID = new Set(['br', 'hr', 'img', 'link', 'meta', 'input', 'wbr', 'col', 'source', 'track', 'area', 'base', 'embed']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ndash: '–', mdash: '—', times: '×', hellip: '…', copy: '©', reg: '®', trade: '™', deg: '°', frac12: '½' };
const decode = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (a, e) => { if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? a; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n); } catch { return ''; } });
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!(?:doctype)[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;

function parse(html) {
  const root = { t: 'root', a: {}, c: [] }, up = [root]; let at = 0, m;
  const text = s => { if (s) up[up.length - 1].c.push(decode(s)); };
  TAG.lastIndex = 0;
  while ((m = TAG.exec(html))) {
    text(html.slice(at, m.index)); at = TAG.lastIndex;
    if (!m[2]) continue;
    const t = m[2].toLowerCase();
    if (m[1]) { for (let i = up.length - 1; i > 0; i--) if (up[i].t === t) { up.length = i; break; } continue; }
    const a = {}; for (const x of m[3].matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) a[x[1].toLowerCase()] = decode(x[2] ?? x[3] ?? x[4] ?? '');
    if (t === 'script' || t === 'style') { const e = html.toLowerCase().indexOf('</' + t, at); if (e < 0) break; at = TAG.lastIndex = html.indexOf('>', e) + 1; continue; }
    const n = { t, a, c: [] }; up[up.length - 1].c.push(n);
    if (!VOID.has(t) && !/\/\s*$/.test(m[3])) up.push(n);
  }
  text(html.slice(at));
  return root;
}
const classes = n => (n.a && n.a.class ? n.a.class.split(/\s+/) : []);
const has = (n, re) => classes(n).some(c => re.test(c));
const textOf = n => (typeof n === 'string' ? n : n.c.map(textOf).join(''));
const find = (n, fn, out = []) => { for (const x of n.c || []) if (typeof x !== 'string') { if (fn(x)) out.push(x); find(x, fn, out); } return out; };

const KEEP = new Set('p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table thead tbody tfoot tr th td caption b strong i em u s del ins sub sup br hr img a code kbd pre blockquote figure figcaption small'.split(' '));
const DROP = new Set('script style link meta audio video object iframe form input button select textarea noscript svg math map'.split(' '));
const JUNK = /^(noprint|navbox|navbox-styles|navbar|nav_box|section-ad|toc|reference|reflist|references|mw-references-wrap|mw-editsection|sistersitebox|side-box|ambox|metadata|portalbox|portal-bar|catlinks|mw-cite-backlink|shortdescription|Z3988|authority-control|stub|infobox|game-infobox-container|template-infobox|mw-empty-elt|noviewer|hatnote|video-game-reviews|vgr-reviews|series_box|t_tag|mbox-small|Template-Fact|more-info|official-website|mw-kartographer-container|listen|haudio|achievement|portable-infobox|va-navbox[\w-]*|va-infobox[\w-]*|va-notice[\w-]*|va-portal[\w-]*|navigation-box|nomobile|mw-collapsible-toggle|wds-tabs__wrapper|dablink|messagebox|mbox|printfooter|article-table-nav|plainlinks-noprint|quest-nav|walkthrough-nav)$/;
const TICK = [[/tickcross-true/, 'yes', 'Yes'], [/tickcross-false/, 'no', 'No'], [/tickcross-hackable/, 'fix', 'With a fix'], [/tickcross-limited/, 'fix', 'Limited'], [/tickcross-always/, 'yes', 'Always on'], [/tickcross-unknown/, 'un', 'Not known'], [/tickcross-na/, 'un', 'Doesn’t apply']];
const BLOCK = new Set('div section article center header footer aside main figure'.split(' '));

// o: { pre: prefix for ids, img(src, w, h, alt) -> text or null, link(href) -> "#id", address or null, shift: how far headings move down, drop(node) }
function clean(node, o) {
  const go = n => {
    if (typeof n === 'string') return esc(n);
    const a = n.a;
    if (DROP.has(n.t) || has(n, JUNK) || /display:\s*none/i.test(a.style || '') || (o.drop && o.drop(n))) return '';
    if (has(n, /^svg-icon$/)) { const k = TICK.find(x => has(n, x[0])); return k ? `<span class="t-${k[1]}">${k[2]}</span>` : ''; }
    if (n.t === 'img') {
      const set = (a.srcset || '').split(',').map(x => x.trim().split(/\s+/)).filter(x => x[1] === '2x')[0], w = +a.width || 0, h = +a.height || 0;
      if (w && w < 24 && h < 24 && !(a.alt || '').trim()) return '';
      const src = a['data-src'] && (/^data:/.test(a.src || '') || !a.src) ? a['data-src'] : a.src;       // some wikis only fill in a picture's address once it scrolls into view
      return o.img ? o.img((set && !/^data:/.test(set[0]) && set[0]) || src, w, h, a.alt || '') || (w < 60 && a.alt ? esc(a.alt) : '') : '';
    }
    if (n.t === 'sup' && /^\s*\[.*\]\s*$/.test(textOf(n))) return '';                       // [citation needed] and friends
    const inner = n.c.map(go).join('');
    if (n.t === 'br' || n.t === 'hr') return `<${n.t}>`;
    if (n.t === 'a') {
      if (!inner) return ''; if (/<img/.test(inner) && !/^https?:/.test(a.href || '')) return inner;
      const to = a.href && o.link ? o.link(a.href, classes(n)) : null; if (!to) return inner;
      return to[0] === '#' ? `<a href="${esc(to)}">${inner}</a>` : /^https?:\/\//i.test(to) ? `<a class="web" href="${esc(to)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
    }
    if (/^h[1-6]$/.test(n.t)) {
      const s = textOf(n).trim(); if (!s) return '';
      const kid = find(n, x => x.a.id)[0], id = a.id || (kid && kid.a.id), lv = Math.min(6, +n.t[1] + (o.shift || 0));
      return `<h${lv}${id ? ` id="${esc(o.pre + id)}"` : ''}>${inner.replace(/<\/?(?:b|strong|br|p)>/g, '').trim()}</h${lv}>`;
    }
    if (n.t === 'table') {
      if (!inner.replace(/<(?!img)[^>]+>/g, '').trim()) return '';
      if (has(n, /^fixbox$/)) { const th = find(n, x => has(x, /^fixbox-title$/))[0], td = find(n, x => has(x, /^fixbox-body$/))[0]; return `<div class="fix"><div class="fix-t">${th ? th.c.map(go).join('').trim() : ''}</div>${td ? td.c.map(go).join('') : ''}</div>`; }
      return `<div class="tw"><table>${inner}</table></div>`;
    }
    if (n.t === 'td' || n.t === 'th') { const c = x => (/^\d{1,2}$/.test(a[x] || '') && +a[x] > 1 ? ` ${x}="${a[x]}"` : ''); return `<${n.t}${c('colspan')}${c('rowspan')}>${inner.trim()}</${n.t}>`; }
    if (KEEP.has(n.t)) { if (!inner.trim() && n.t !== 'td') return ''; return `<${n.t}>${inner}</${n.t}>`; }
    if (has(n, /^template-infotable-monospace$/)) return `<code>${inner}</code>`;
    if (n.t === 'li' || !BLOCK.has(n.t)) return inner;
    return inner && !/<(p|div|ul|ol|table|h\d|dl|figure|blockquote)\b/.test(inner) && inner.trim() ? `<p>${inner}</p>` : inner;
  };
  return node.c.map(go).join('').replace(/<p>\s*(<br>\s*)*<\/p>/g, '').replace(/(\s*\n){3,}/g, '\n\n');
}

// Cuts a page into { title, id, nodes } at its level 2 headings. The first piece, before any heading, has an empty title.
function sections(root) {
  let top = root; for (let i = 0; i < 4; i++) { const el = top.c.filter(x => typeof x !== 'string' || x.trim()); if (el.length === 1 && typeof el[0] !== 'string') top = el[0]; else break; }
  const out = [{ title: '', nodes: [] }];
  for (const n of top.c) {
    const h = typeof n === 'string' ? null : n.t === 'h2' ? n : has(n, /^mw-heading2$/) ? find(n, x => x.t === 'h2')[0] : null;
    if (h) out.push({ title: textOf(h).replace(/\[edit\]/, '').trim(), nodes: [] }); else out[out.length - 1].nodes.push(n);
  }
  return out;
}
module.exports = { parse, clean, sections, decode, esc, textOf, find, has };
