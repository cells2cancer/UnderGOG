'use strict';
// Walkthroughs: the step-by-step pages for a game. They come from wikis that let anyone copy their pages as long as they
// are credited, and they are kept inside the game's guide. guides.js does the asking; this file knows where to look.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const H = require('./htmltree');

const AUTO = 1;                                   // goes up when the way new games are looked up changes
const FILE = path.join(__dirname, 'guides', 'walk.txt');
const CC = n => ({ lic: `CC ${n}`, licUrl: `https://creativecommons.org/licenses/${n.toLowerCase().replace(/^(\S+) (\S+)$/, '$1/$2/')}` });
// Wikis with their own address. Any other is written as "f:name" (name.fandom.com) or "g:name" (name.wiki.gg).
const KNOWN = {
  uesp: { api: 'https://en.uesp.net/w/api.php', page: 'https://en.uesp.net/wiki/', name: 'UESP, the Unofficial Elder Scrolls Pages', ...CC('BY-SA 2.5'), gap: 1000 },
  doom: { api: 'https://doomwiki.org/w/api.php', page: 'https://doomwiki.org/wiki/', name: 'DoomWiki.org', ...CC('BY-SA 4.0'), gap: 1000 },
};
const made = {};
function site(id) {
  if (KNOWN[id]) return KNOWN[id]; if (made[id]) return made[id];
  const m = /^([fg]):([a-z0-9][a-z0-9.-]*)$/.exec(id || ''); if (!m) return null;
  return (made[id] = m[1] === 'f'
    ? { api: `https://${m[2]}.fandom.com/api.php`, page: `https://${m[2]}.fandom.com/wiki/`, name: `the ${m[2]} wiki on Fandom`, lic: 'CC BY-SA', licUrl: 'https://www.fandom.com/licensing', gap: 1100, lane: 'fandom' }
    : { api: `https://${m[2]}.wiki.gg/api.php`, page: `https://${m[2]}.wiki.gg/wiki/`, name: `the ${m[2]} wiki on wiki.gg`, lic: 'CC BY-NC-SA 4.0', licUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', gap: 1100, lane: 'wikigg' });
}
// A wiki may only be copied when it says so itself: a Creative Commons licence that allows copies, or the GNU one.
const free = r => !!r && (/creativecommons\.org\/(licenses\/by(-nc)?(-sa)?\/|publicdomain\/)|gnu\.org\/(licenses\/fdl|copyleft\/fdl)|fandom\.com\/licensing/i.test(r.url || '') || /^(cc[ -]by(?![a-z-]*nd)|(creative commons )?attribution(?!.*no ?deriv)|gnu free documentation)/i.test(r.text || '')) && !/-nd\b|no ?deriv/i.test(`${r.url} ${r.text}`);

// ---- the list that comes with UnderGOG: key, key | wiki | kind | where | name ----
let list = null; const none = new Set();
function wanted(key) {
  if (!list) {
    list = new Map();
    for (const l of fs.readFileSync(FILE, 'utf8').split(/\r?\n/)) {
      if (!l.trim() || l[0] === '#') continue; const [keys, s, kind, at, title] = l.split(' | ').map(x => x.trim());
      if (s === '-') { for (const k of keys.split(',')) none.add(k.trim()); continue; }      // looked for by hand, nothing to be had: don't keep asking
      if (!site(s) && s !== 'sw' || !/^(tree|links|all|pages|cat)$/.test(kind) || !at) continue;
      for (const k of keys.split(',')) { const key = k.trim(); if (!list.has(key)) list.set(key, []); list.get(key).push({ site: s, kind, at, title: title || '' }); }
    }
  }
  return list.get(key) || [];
}
const skip = key => { wanted(key); return none.has(key); };
const id = b => `${b.site}|${b.kind}|${b.at}`;
const pre = b => (b.site === 'sw' && b.kind === 'tree' ? 'sw-' : 'w' + crypto.createHash('sha1').update(id(b)).digest('hex').slice(0, 6) + '-');

// ---- books that came with the game: clue books, hint books and official guides among its extras ----
const HINT = /clue ?books?|hint|walk-?throughs?|strategy guide|^guide$|goty guide|secret answers|play ?guide|chronicles|codex scientia|solutions?\b/i;       // not "survival guide": that is what some games call their manual
const hints = g => (g.extras || []).filter(e => e.type === 'docs' && HINT.test(e.title || ''));

// ---- a walkthrough the owner saved themselves: a text file, or a web page saved from their browser ----
// It becomes plain, safe text and pictures. Nothing in it can run, whatever the file held.
const OWN = /\.(txt|text|md|nfo|faq|html?|xhtml)$/i, OWN_MAX = 30e6;
function ownHtml(name, buf) {
  if (!OWN.test(name)) throw new Error('That kind of file can’t be added. Use a text file (.txt) or a web page saved as .html.');
  if (!buf.length) throw new Error('That file is empty.'); if (buf.length > OWN_MAX) throw new Error('That file is too big. The limit is 30 MB.');
  let s = buf.toString('utf8'); if (s.includes('\ufffd')) s = buf.toString('latin1'); s = s.replace(/^\ufeff/, '');             // old text files aren't always UTF-8
  if (!/\.(html?|xhtml)$/i.test(name) && !/^\s*(<!doctype html|<html[\s>])/i.test(s)) return `<pre class="own">${H.esc(s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''))}</pre>`;
  const doc = s.replace(/<head[\s>][\s\S]*?<\/head>/i, '').replace(/<(nav|footer|header|aside|form)[\s>][\s\S]*?<\/\1>/gi, '');
  const html = H.clean(H.parse(doc), { pre: 'own-', shift: 1, img: (src, w, h, alt) => (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/.test(src || '') ? `<img src="${src.replace(/\s+/g, '')}" alt="${H.esc(alt || '')}">` : ''), link: h => (/^https:\/\//i.test(h) ? h : null) }).trim();
  if (html.replace(/<[^>]+>/g, '').trim().length < 40) throw new Error('There was no text to read in that page. Try saving it as a text file instead.');
  return html;
}

// ---- reading a wiki page ----
const NS = /^(file|image|category|special|template|help|user|talk|mediawiki|module|forum|blog|user blog|message wall|thread|board|map|[a-z ]+ talk):/i;
const DROP = /^(references?|external links?|see also|gallery|videos?|navigation|site navigation|behind the scenes|speedrunning|current records|statistics|map data|things|technical information|inspiration and development|sources|footnotes|notes and references|appearances|trivia|deathmatch|demo files|external references|translations|achievements?( and trophies)?|trophies|soundtrack|music|media|images|screenshots|areas ?\/ ?screenshots|videos? walkthroughs?|video guides?)$/i;
const top = root => { let t = root; for (let i = 0; i < 4; i++) { const el = t.c.filter(x => typeof x !== 'string' || x.trim()); if (el.length === 1 && typeof el[0] !== 'string' && !/^h\d$/.test(el[0].t)) t = el[0]; else break; } return t; };
const head = n => { if (typeof n === 'string') return null; const h = /^h[1-6]$/.test(n.t) ? n : H.has(n, /^mw-heading\d?$/) ? H.find(n, x => /^h[1-6]$/.test(x.t))[0] : null; return h ? { lv: +h.t[1], text: H.textOf(h).replace(/\[(edit|edit source|)\]/g, '').trim() } : null; };
const title = href => { if (!href || !href.startsWith('/wiki/')) return null; try { return decodeURIComponent(href.slice(6).split('#')[0].split('?')[0]).replace(/_/g, ' ').trim(); } catch { return null; } };
const same = (a, b) => a.replace(/_/g, ' ').toLowerCase() === b.replace(/_/g, ' ').toLowerCase();
// The boxes of links at the top and bottom of a wiki page list everything the wiki has, not what this page is about.
const NAV = /^(navbox[\w-]*|va-navbox[\w-]*|va-portal[\w-]*|nav_box|navbar|toc|infobox[\w-]*|portable-infobox|va-infobox[\w-]*|mw-collapsed|hatnote|dablink|catlinks|noprint|printfooter|mbox|ambox)$/;
const txt = n => (typeof n === 'string' ? n : n.t === 'br' ? ' ' : n.c.map(txt).join('')).replace(/\s+/g, ' ');      // a link's words, with a space where the wiki broke the line
const nav = n => typeof n !== 'string' && (H.has(n, NAV) || /display:\s*none/i.test(n.a.style || ''));

// The part of a page under one heading, or the whole page.
function part(root, name) {
  const t = top(root); if (!name) return t.c;
  const out = []; let on = 0;
  for (const n of t.c) { const h = head(n); if (h) { if (on && h.lv <= on) break; if (!on && same(h.text, name)) { on = h.lv; continue; } } if (on) out.push(n); }
  return out;
}
// The pages a contents page points to, in its own order. Only links that start a line, a list entry or a table row count,
// so the people and places named in the middle of a sentence are left out. "every" takes each link there is.
function linksIn(nodes, every) {
  const out = [], seen = new Set();
  const add = a => { const t = title(a.a.href); if (!t || NS.test(t) || H.has(a, /^(new|image|mw-file-description|external|extiw)$/) || seen.has(t.toLowerCase())) return false; const x = txt(a).trim(); if (!x && !every) return false; seen.add(t.toLowerCase()); out.push({ n: t, t: x || t }); return true; };
  // The first link in a block, when nothing but a number, a bullet or a short label stands in front of it.
  const first = n => { let before = '', hit = null; const go = x => { if (hit || before.length > 22) return; if (typeof x === 'string') { before += x.replace(/\s+/g, ' '); return; } if (nav(x)) return; if (x.t === 'a' && title(x.a.href) && !NS.test(title(x.a.href)) && H.textOf(x).trim()) { hit = x; return; } if (/^(ul|ol|dl|table)$/.test(x.t)) { before += '~'.repeat(30); return; } x.c.forEach(go); }; n.c.forEach(go); return hit && before.replace(/[\s\d.:)(#•·\-–—]|mission|chapter|part|level|act|quest|episode|stage/gi, '').length <= 3 ? hit : null; };
  const walk = n => {
    if (typeof n === 'string' || nav(n)) return;
    if (every) { if (n.t === 'a') add(n); else n.c.forEach(walk); return; }
    if (n.t === 'tr') { for (const c of n.c) if (typeof c !== 'string' && (c.t === 'td' || c.t === 'th')) { const a = first(c); if (a && add(a)) break; } n.c.forEach(c => typeof c !== 'string' && c.c.forEach(walk2)); return; }
    if (/^(li|dt|dd|h[2-6])$/.test(n.t) || H.has(n, /^(gallerytext|lightbox-caption|mw-heading\d?)$/)) { const a = first(n); if (a) add(a); }
    else if (n.t === 'p') { const a = first(n), bare = x => H.textOf(x).replace(/[\s.:,;–-]/g, ''); if (a && bare(n) === bare(a)) add(a); }      // a line that is nothing but a link
    n.c.forEach(walk);
  };
  const walk2 = n => { if (typeof n === 'string' || nav(n)) return; if (/^(ul|ol|dl|table)$/.test(n.t)) walk(n); else n.c.forEach(walk2); };   // lists inside a table cell
  nodes.forEach(walk); return out;
}
// What is kept of a walkthrough page: everything except the parts that aren't help, like references and speedrun records.
function body(root) {
  const keep = []; let off = 0;
  for (const n of top(root).c) { const h = head(n); if (h) { if (off && h.lv <= off) off = 0; if (!off && DROP.test(h.text)) { off = h.lv; continue; } } if (!off) keep.push(n); }
  return { c: keep };
}
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
// "Skyrim:Unbound" and "Anathema/Walkthrough" are how a wiki files its pages; a reader wants "Unbound" and "Anathema".
const short = (t, root) => { let s = root && t.toLowerCase().startsWith(root.toLowerCase() + '/') ? t.slice(root.length + 1) : t; s = s.replace(/^[A-Za-z0-9' ]{2,30}:(?=\S)/, '').replace(/\/(walkthrough|scenario guide|guide)$/i, '').replace(/\s+walkthrough$/i, '').replace(/\s*\([^()]*\)$/, '').trim(); return s || t; };
// where: "Page", "Page#Heading", "Category @ Contents page" (in that page's order; "@!" also leaves out what it doesn't list),
// "~ words" keeps only matching titles and "~ -words" leaves matching titles out.
function spec(at) {
  let s = at, only = null, idx = '', strict = false, m;
  if ((m = /\s~\s(-?)(.+)$/.exec(s))) { const re = new RegExp(m[2], 'i'), not = !!m[1]; only = { test: n => re.test(n) !== not }; s = s.slice(0, m.index); }
  if ((m = /\s@(!?)\s(.+)$/.exec(s))) { idx = m[2].trim(); strict = !!m[1]; s = s.slice(0, m.index); }
  const i = s.indexOf('#'); return { where: (i < 0 ? s : s.slice(0, i)).trim(), sec: i < 0 ? '' : s.slice(i + 1).trim(), idx, strict, only };
}

// StrategyWiki sorts a guide's pages under headings: Getting Started, Walkthrough, Appendices. The pages under
// "Walkthrough" are the step-by-step ones. The rest are the manual: controls, weapons, lists.
function tocGroups(root) {
  const out = [], at = new Map(); let g = '', h = '';
  const go = n => {
    if (typeof n === 'string') return;
    if (H.has(n, /^toc_h2/)) { g = txt(n).trim(); h = ''; } else if (H.has(n, /^toc_h3/)) h = txt(n).trim();
    if (n.t === 'a') { const t = title(n.a.href); if (!t || NS.test(t) || H.has(n, /^new$/)) return; const k = t.toLowerCase(), was = at.get(k); if (was) { if (!was.g && g) { was.g = g; was.h = h; } return; } const e = { n: t, t: txt(n).trim() || t, g, h }; at.set(k, e); out.push(e); return; }
    n.c.forEach(go);
  };
  go(root); return out;
}
const REFGROUP = /^(getting started|gameplay|basics|the basics|appendi\w*|reference|extras?|multiplayer|miscellaneous|misc|other|general|lists?|data|introduction|about)$/i;
const REFNAME = /^(overview|gameplay|controls?|characters?|weapons?|items?|enem(y|ies)|monsters?|achievements?.*|troph.*|cheats?|multiplayer|upgrades?|skills?|perks?|units?|buildings?|getting started|basics|interface|storyline|scoring|power-?ups?|credits|versions?|tips.*|faq)$/i;
// Is this page a step of the walkthrough, or part of the manual? Pages from other wikis were picked one by one, so they all are.
function step(b, p, i) {
  if (b.site !== 'sw') return true;
  if (b.pages.some(x => x.g)) return p.g ? !REFGROUP.test(p.g) : /^walk-?through$/i.test(p.t);
  return i > 0 && !REFNAME.test(p.t);
}

// ---- which pages belong to a book ----
// io: { ask(site, params), getPage(site, title) }.  Gives [{ n: page title, t: what to call it }], or null when the book isn't there.
async function pagesOf(b, io) {
  const s = b.site, { where, sec, idx, strict, only } = spec(b.at), ok = n => !only || only.test(n);
  const listed = async (at, every) => { const x = spec(at), p = await io.getPage(s, x.where); return p ? { title: p.title, l: linksIn(part(H.parse(p.text), x.sec), every) } : null; };
  if (b.kind === 'pages') return where.split(/\s*;\s*/).filter(Boolean).map(n => ({ n, t: short(n) }));
  if (b.kind === 'cat') {
    const names = []; let more = {};
    for (let i = 0; i < 4; i++) { const j = await io.ask(s, { action: 'query', list: 'categorymembers', cmtitle: 'Category:' + where.replace(/^Category:/i, ''), cmlimit: 500, cmtype: 'page', ...more }); if (!j.query) return null; names.push(...j.query.categorymembers.filter(p => ![2, 6, 8, 10, 14].includes(p.ns) && !(p.ns % 2)).map(p => p.title)); if (!j.continue) break; more = { cmcontinue: j.continue.cmcontinue }; }
    let l = names.filter(ok).sort(natural);
    if (idx) {
      // The contents page's own list gives the order. When it has no list, any mention of a page counts.
      const by = async every => { const x = await listed(idx, every), first = []; if (x) for (const k of x.l) for (const n of l) if (!first.includes(n) && (same(n, k.n) || n.toLowerCase().startsWith(k.n.toLowerCase() + '/') || n.toLowerCase().startsWith(k.n.toLowerCase() + ' ('))) first.push(n); return first; };
      let first = await by(false); if (first.length < l.length / 2) first = await by(true);
      l = strict && first.length ? first : [...first, ...l.filter(n => !first.includes(n))];
    }
    return l.map(n => ({ n, t: short(n) }));
  }
  if (b.kind === 'tree') {
    const rq = await io.ask(s, { action: 'query', redirects: 1, titles: where }), rp = rq.query && rq.query.pages && rq.query.pages[0]; if (!rp || rp.missing || rp.ns === 14) return null;
    const root = rp.title, names = []; let more = {};
    for (let i = 0; i < 6; i++) { const j = await io.ask(s, { action: 'query', list: 'allpages', apprefix: (rp.ns ? root.replace(/^[^:]+:/, '') : root) + '/', apnamespace: rp.ns || 0, aplimit: 500, apfilterredir: 'nonredirects', ...more }); if (!j.query) throw new Error('The wiki isn’t answering.'); names.push(...j.query.allpages.map(p => p.title)); if (!j.continue) break; more = { apcontinue: j.continue.apcontinue }; }
    const toc = names.find(n => /\/Table of Contents$/i.test(n)), all = names.filter(n => n !== toc && !/\/(Table of Contents|Gallery\/.*|Header.*|Footer.*|Translations?|Videos?)$/i.test(n)), label = {};
    let order = [];
    const from = async t => { const x = await listed(t, true); if (x) for (const k of x.l) { const n = all.find(y => same(y, k.n)); if (n && !order.includes(n)) { order.push(n); if (k.t && s === 'sw') label[n] = k.t; } } };
    const group = {}; if (toc && s === 'sw') { const p = await io.getPage(s, toc); if (p) for (const k of tocGroups(H.parse(p.text))) { const n = all.find(y => same(y, k.n)); if (n && !order.includes(n)) { order.push(n); label[n] = k.t; group[n] = { g: k.g, h: k.h }; } } }
    else if (toc) await from(toc); else if (s !== 'sw') await from(idx || root);
    return [root, ...order, ...all.filter(n => !order.includes(n)).sort(natural)].filter((n, i) => !i || ok(n)).map(n => ({ n, t: label[n] || (n === root ? 'Overview' : short(n, root)), ...(group[n] || {}) }));
  }
  // links / all: a contents page, then the pages it lists
  const x = await listed(b.at.replace(/\s~\s.+$/, ''), b.kind === 'all'); if (!x) return null;
  const l = x.l.filter(k => !same(k.n, x.title) && ok(k.n));
  return [...(sec ? [] : [{ n: x.title, t: 'Overview' }]), ...l.map(k => ({ n: k.n, t: k.t.length > 2 && k.t.length < 70 && !/^(here|link|more|walkthrough|guide|main article)$/i.test(k.t) ? k.t : short(k.n) }))];
}

// ---- new games: look for a wiki of their own and see whether it has a walkthrough ----
const plain = t => String(t).toLowerCase().replace(/[™®©]/g, '').replace(/\b(the|a|an|wiki|wikia|official|fandom|community|encyclopedia)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
const base = t => String(t).replace(/[™®©]/g, '').replace(/\s*[-:–]?\s*\b(game of the year|goty|complete|ultimate|deluxe|definitive|gold|special|enhanced|remastered|redux|hd|collector'?s|anniversary|director'?s cut|one-?click)\b( edition| collection| pack)?.*$/i, '').replace(/\s*\(\d{4}\)\s*$/, '').trim();
async function discover(g, src, io) {
  const t = base(g.title), want = plain(t), wantShort = plain(t.split(/\s*[:–]\s|\s+-\s+/)[0]), ids = [], out = [];
  const put = i => { if (!ids.includes(i) && ids.length < 5) ids.push(i); };
  for (const p of (src.pc || []).slice(0, 2)) try { const j = await io.ask('pc', { action: 'parse', page: p, prop: 'externallinks', redirects: 1 }); for (const u of (j.parse && j.parse.externallinks) || []) { const m = /^https?:\/\/([a-z0-9-]+)\.(fandom\.com|wiki\.gg)(\/|$)/i.exec(u); if (m && !/^(www|community|dev|support)$/i.test(m[1])) put((/fandom/i.test(m[2]) ? 'f:' : 'g:') + m[1].toLowerCase()); } } catch (e) { if (!e.status) throw e; }
  const words = t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length && words.length < 7) { put('g:' + words.join('')); put('f:' + words.join('')); put('f:' + words.join('-')); }
  for (const i of ids) {
    if (out.length) break;
    let info; try { const j = await io.ask(i, { action: 'query', meta: 'siteinfo', siprop: 'general|rightsinfo' }, true); info = j.query; } catch { continue; }
    if (!info || !info.general || !free(info.rightsinfo) || !/^en\b/i.test(info.general.lang || 'en')) continue;
    const name = plain(info.general.sitename), own = name && (name === want || name === wantShort);
    const pages = async prefix => { const j = await io.ask(i, { action: 'query', list: 'allpages', apprefix: prefix, aplimit: 60, apfilterredir: 'nonredirects' }).catch(() => null); return ((j && j.query && j.query.allpages) || []).map(p => p.title); };
    if (own) {
      const w = (await pages('Walkthrough')).filter(n => !/\/(header|footer)/i.test(n));
      if (w.some(n => /^walkthrough$/i.test(n))) { out.push({ site: i, kind: 'tree', at: w.find(n => /^walkthrough$/i.test(n)), title: 'Walkthrough' }); continue; }
      if (w.length) { out.push({ site: i, kind: 'pages', at: w.sort(natural).slice(0, 80).join('; '), title: 'Walkthrough' }); continue; }
      for (const c of ['Walkthrough', 'Walkthroughs', 'Main quests', 'Main Quests', 'Story missions', 'Story Missions', 'Missions', 'Chapters', 'Levels', 'Quests']) {
        const j = await io.ask(i, { action: 'query', prop: 'categoryinfo', titles: 'Category:' + c }).catch(() => null), n = j && j.query && j.query.pages[0] && j.query.pages[0].categoryinfo ? j.query.pages[0].categoryinfo.pages : 0;
        if (n >= 3 && n <= 250) { out.push({ site: i, kind: 'cat', at: c, title: c.replace(/s$/, '') === 'Walkthrough' ? 'Walkthrough' : c }); break; }
      }
    } else if (name && want.includes(name)) {         // a wiki for the whole series: only pages that carry this game's name
      const w = (await pages(t)).filter(n => /walkthrough/i.test(n)); if (w.length) out.push({ site: i, kind: 'pages', at: w.sort(natural).slice(0, 80).join('; '), title: 'Walkthrough' });
    }
  }
  return out;
}

module.exports = { AUTO, KNOWN, site, free, wanted, skip, hints, ownHtml, OWN, OWN_MAX, step, tocGroups, id, pre, pagesOf, linksIn, part, body, short, spec, discover, natural, _: { title, head, top, base, plain, put: (key, books) => { wanted(key); list.set(key, books); } } };
