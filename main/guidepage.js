'use strict';
// Puts one game's guide together as a single file: text, pictures and all. Nothing in it needs the internet.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { esc } = require('./htmltree');

// ---- our own writing, kept as plain text files ----
const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*\s][^*]*)\*/g, '<i>$1</i>');
const keys = s => s.split(/\s+or\s+/).map(a => a.split(/\s\+\s/).map(b => b.split(/\s*,\s*/).map(k => `<kbd>${esc(k.trim())}</kbd>`).join(' ')).join(' + ')).join(' <small>or</small> ');
function md(text, { control = false } = {}) {
  const out = []; let p = [], l = null, t = null;
  const flush = () => {
    if (p.length) out.push(`<p>${inline(p.join(' '))}</p>`); p = [];
    if (l) out.push(`<${l.k}>${l.i.map(x => `<li>${inline(x)}</li>`).join('')}</${l.k}>`); l = null;
    if (t) { const head = t.head ? t.rows.shift() : null; out.push(`<div class="tw"><table class="${control ? 'keys' : ''}">${head ? `<thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${t.rows.map(r => `<tr>${r.map((c, i) => `<td>${control && !i ? keys(c) : inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); } t = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.trim(); let m;
    if (!s) { flush(); continue; }
    if ((m = /^>>\s+(.*)/.exec(s))) { flush(); out.push(`<div class="tip">${inline(m[1])}</div>`); continue; }
    if ((m = /^(#{3,4})\s+(.*)/.exec(s))) { flush(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if ((m = /^-\s+(.*)/.exec(s)) || (m = /^\d+\.\s+(.*)/.exec(s))) { const k = /^-/.test(s) ? 'ul' : 'ol'; if (p.length || t || (l && l.k !== k)) flush(); (l = l || { k, i: [] }).i.push(m[1]); continue; }
    if (/^[-| ]{3,}$/.test(s) && t) { t.head = true; continue; }
    if (/ \| /.test(s)) { if (p.length || l) flush(); (t = t || { rows: [] }).rows.push(s.split(/ \| /).map(x => x.trim())); continue; }
    if (l || t) flush(); p.push(s);
  }
  flush(); return out.join('\n');
}
// "## Controls" starts a part; each part goes to its place in the guide.
function parts(text) { const o = {}; let k = null; for (const l of String(text || '').split(/\r?\n/)) { const m = /^##\s+(.+)$/.exec(l); if (m) { k = m[1].trim().toLowerCase(); o[k] = o[k] ? o[k] + '\n' : ''; } else if (k) o[k] += l + '\n'; } return o; }

const FONT = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'renderer', 'vendor', 'archivo.woff2')).toString('base64'); } catch { return ''; } })();
const CSS = fs.readFileSync(path.join(__dirname, 'guides', 'page.css'), 'utf8'), JS = fs.readFileSync(path.join(__dirname, 'guides', 'page.js'), 'utf8');
const low = t => md(t).replace(/<(\/?)h3>/g, '<$1h4>');
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function make({ g, m, data, pics, shots, special, own, fixes, install, hero, cover, zim, sites, slug, hints }) {
  const O = parts(own), F = parts(fixes), I = parts(install), P = [];      // P: { id, t, html, under }
  const put = (id, t, html, under, kind) => { if (html && html.trim()) P.push({ id, t, html, under: under || null, kind: kind || '' }); };
  const wp = data.wp || [], pc = data.pc || [], books = ((data.walk && data.walk.l) || []).filter(b => b && b.pages && b.pages.length), sw = books.filter(b => b.site === 'sw').map(b => ({ ...b, title: b.root || b.at })), SP = special || {};
  const year = (() => { const r = m.release || g.release; if (!r) return 0; const d = new Date(typeof r === 'number' && r < 1e12 ? r * 1000 : r); return isNaN(d) ? 0 : d.getUTCFullYear(); })();
  const dos = !!m.dos, old = dos || (year && year < 2006), all = (l, re) => l.flatMap(x => x.secs.filter(s => re.test(s.t)).map(s => ({ ...s, from: x.title })));
  const from = (site, t) => `<p class="src">From <a class="web" target="_blank" rel="noopener noreferrer" href="${esc(sites[site].page + encodeURIComponent(t.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':'))}">${esc(t)}</a> on ${sites[site].name} (${sites[site].lic})</p>`;
  const join = (l, site, one) => l.map(s => `${one && l.length < 2 ? '' : `<h3>${esc(s.t)}</h3>`}${s.html}`).join('\n') + (l.length ? [...new Set(l.map(s => s.from))].map(t => from(site, t)).join('') : '');
  const swPages = sw.flatMap(x => x.pages.map(p => ({ ...p, root: x.title }))), swHas = re => swPages.filter(p => re.test(p.n.slice(p.root.length + 1)));
  const links = (l, pre = 'sw-') => (l.length ? `<ul class="go">${l.map(p => `<li><a href="#${pre}${esc(slug(p.n))}">${esc(p.t)}</a></li>`).join('')}</ul>` : '');
  const addr = (b, t) => esc((b.page || sites.sw.page) + encodeURIComponent(t.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':')), who = b => esc(b.name || sites.sw.name);
  const fromBook = (b, p) => `<p class="src">From <a class="web" target="_blank" rel="noopener noreferrer" href="${addr(b, p.as || p.n)}">${esc(p.as || p.n)}</a> on ${who(b)} (${esc(b.lic || sites.sw.lic)})</p>`;
  const manuals = (g.extras || []).filter(e => e.type === 'docs');
  const manual = manuals.length ? `<div class="tip"><b>This game came with ${manuals.length === 1 ? 'a book' : 'books'}:</b> ${manuals.map(e => esc(e.title)).join(', ')}. Open ${manuals.length === 1 ? 'it' : 'them'} from Extras on the game’s page in UnderGOG.</div>` : '';

  // --- start here ---
  const facts = [['Made by', (m.developers || []).join(', ')], ['Released', year || ''], ['Kind of game', ((m.genres || []).length ? m.genres : [g.genre]).filter(Boolean).join(', ')], ['Players', (m.features || []).filter(f => /player|co-op|multi/i.test(f)).join(', ')]].filter(x => x[1]);
  const lead = O.start ? md(O.start) : wp[0] && wp[0].secs[0] && !wp[0].secs[0].t ? wp[0].secs[0].html : m.summary ? md(String(m.summary)) : '';
  put('start', 'Start here', `${cover ? `<img class="cover" src="${cover}" alt="">` : ''}${lead}${facts.length ? `<dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : ''}<!--jump-->${zim ? '<div class="tip">There is also a whole wiki for this game that you can keep offline. Get it on the game’s page in UnderGOG, right under the guide.</div>' : ''}${O.tips && O.play ? `<h3>Good to know before you start</h3>${md(O.tips)}` : ''}`);

  // --- how to play ---
  const how = all(wp, /^(gameplay|game ?play|features|overview|combat|multiplayer|modes|game modes|game mechanics|mechanics)/i), basics = swHas(/^(getting started|gameplay|basics|how to play|hints|tips|tactics|strategy|character creation|combat|walkthrough)$/i);
  put('play', 'How to play', `${O.play || O.tips ? md(O.play || O.tips) : ''}${SP.play || ''}${how.length ? `${O.play || O.tips || SP.play ? '<h3>How the game works</h3>' : ''}${join(how, 'wp', true)}` : ''}${basics.length ? `<h3>Read next</h3>${links(basics)}` : ''}${!O.play && !how.length && !basics.length && m.description ? `<h3>From the store page</h3>${plainDesc(m.description)}` : ''}`);

  // --- controls ---
  const ctl = swHas(/control|interface|^keys|keyboard/i);
  put('controls', 'Controls', `${O.controls && !ctl.length ? md(O.controls, { control: true }) + (/\*\*Controls\*\*/.test(O.controls) ? '' : '<p>These are the keys the game starts with. If one is different on your PC, look in the game’s <b>Options</b> under <b>Controls</b>.</p>') : ''}${ctl.map(p => `<h3>${esc(p.t)}</h3>${p.html}${from('sw', p.n)}`).join('')}${manual}${!O.controls && !ctl.length ? `<p>${manuals.length ? 'The full list of keys is in the book above.' : 'We couldn’t find a complete key list we trust for this game, so it isn’t guessed here.'} Every key is also shown inside the game: open its <b>Options</b> or <b>Settings</b> menu and look for <b>Controls</b> or <b>Keyboard</b>.${dos ? ' Many games this old also show their keys if you press <kbd>F1</kbd>.' : ''}</p>` : ''}<h3>Keys that work in every game</h3>${md(dos ? I['keys dos'] : I.keys, { control: true })}`);

  // --- parts only some games have ---
  if (O.craft) put('craft', 'Crafting', md(O.craft));
  for (const s of SP.parts || []) put(s.id, s.t, s.html, s.under);
  const craft = O.craft || (SP.parts || []).some(s => s.id === 'craft') ? [] : swHas(/craft|recipe|alchem|smith|enchant|cooking|synthesis|customiz/i);
  if (craft.length) put('craft', 'Crafting', `<p>These pages explain how to make things.</p>${links(craft)}`);
  if (O.terms || SP.terms) put('terms', 'What everything means', `${O.terms ? md(O.terms) : ''}${SP.terms || ''}`);

  // --- cheats, console and admin commands ---
  const cheats = swHas(/cheat|console|command|\bcodes?\b|secret|unlock|easter/i), CC = /cheat|console command|command.line|launch option|debug/i;
  const pcCheat = all(pc, /^other information/i).flatMap(s => s.html.split(/(?=<h[34]\b)/).filter(h => CC.test((/^<h[34][^>]*>([\s\S]*?)<\/h/.exec(h) || [])[1] || '')).map(html => ({ t: '', html, from: s.from })));
  if (O.cheats || cheats.length || SP.cheats || pcCheat.length) put('cheats', 'Cheats and commands', `${O.cheats ? md(O.cheats) : ''}${SP.cheats || ''}${cheats.map(p => `<h3>${esc(p.t)}</h3>${p.html}${from('sw', p.n)}`).join('')}${pcCheat.length ? pcCheat.map(s => s.html).join('') + [...new Set(pcCheat.map(s => s.from))].map(t => from('pc', t)).join('') : ''}`);

  else put('cheats', 'Cheats and commands', '<p>No cheat codes or console commands turned up for this game.</p>');

  // --- walkthrough ---
  {
    const q = encodeURIComponent(`${g.title} walkthrough`.replace(/[™®©]/g, '')), n = books.reduce((x, b) => x + b.pages.length, 0), H2 = hints || [];
    const online = `<p class="src">Still stuck? Look online: <a class="web" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${q}">search the web</a> or <a class="web" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=${q}">watch one on YouTube</a>. Those two need internet.</p>`;
    const book = H2.length ? `<div class="tip"><b>This game came with ${H2.length === 1 ? 'its own hint book' : 'its own hint books'}:</b> ${H2.map(e => esc(e.title)).join(', ')}. Open ${H2.length === 1 ? 'it' : 'them'} from Extras on the game’s page in UnderGOG. No internet needed.</div>` : '';
    const walk = require('./walk'), mine = data.own || [], parts = books.map(b => ({ b, steps: b.pages.filter((p, i) => walk.step(b, p, i)), rest: b.pages.filter((p, i) => !walk.step(b, p, i)) }));
    const shown = parts.filter(x => x.steps.length), manual = parts.filter(x => x.rest.length), steps = shown.reduce((x, y) => x + y.steps.length, 0);
    const name = b => b.title || (b.site === 'sw' ? `${b.root || b.at}, from StrategyWiki` : 'Walkthrough');
    // In order, numbered, under the wiki's own headings ("Knee-Deep in the Dead") where it has them.
    const list = (b, l) => { let out = '', at = null; for (const p of l) { const h = p.h || ''; if (h !== at) { out += `${at === null ? '' : '</ol>'}${h ? `<h4>${esc(h)}</h4>` : ''}<ol class="go">`; at = h; } out += `<li><a href="#${b.pre || 'sw-'}${esc(slug(p.n))}">${esc(p.t)}</a></li>`; } return out + (at === null ? '' : '</ol>'); };
    const lead = steps ? `<p>Step by step, in order: ${steps} ${steps === 1 ? 'part' : 'parts'}, saved here for reading offline. Pick where you are, or search this guide for the place or the person you’re stuck on.</p>` : `<p>${H2.length ? 'No walkthrough pages are saved for this game, but the book above covers it.' : data.walk && data.walk.done ? 'No walkthrough could be saved for this game by itself. UnderGOG only copies from wikis that let their pages be copied, and none of them has one for it yet. It looks again from time to time. You can add your own: find one with the links below, save it as a text file or a web page, then on the game’s page in UnderGOG press the three dots on the green Walkthrough bar and choose Add your own walkthrough.' : 'The walkthrough hasn’t been fetched yet. It arrives by itself when there’s internet.'}</p>`;
    const yours = mine.length ? `<h3>${mine.length === 1 ? 'Your own walkthrough' : 'Your own walkthroughs'}</h3><ul class="go">${mine.map((o, i) => `<li><a href="#own-${i}">${esc(o.t)}</a></li>`).join('')}</ul>` : '';
    put('wiki', 'Walkthrough', `${book}${mine.length && !steps ? '<p>You added a walkthrough for this game. It’s saved here for reading offline.</p>' : lead}${yours}${shown.map(x => `${shown.length > 1 ? `<h3>${esc(name(x.b))}</h3>` : ''}${list(x.b, x.steps)}`).join('')}${manual.length ? '<p class="src">Controls, weapons, lists and the like are under <a href="#more">More from the wiki</a>.</p>' : ''}${online}`);
    for (const [i, o] of mine.entries()) put('own-' + i, o.t, `${o.html}<p class="src">Added by you on ${new Date(o.at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}. It belongs to whoever wrote it, and this copy is for your own use at home.</p>`, 'wiki');
    const title = (x, p) => (p === x.b.pages[0] && books.length > 1 ? (x.b.site === 'sw' ? p.n : p.t === 'Overview' ? name(x.b) : p.t) : p.t);
    for (const x of shown) for (const p of x.steps) put((x.b.pre || 'sw-') + slug(p.n), title(x, p), p.html + fromBook(x.b, p), 'wiki');
    // The manual side of the same wikis: not steps, so not in the walkthrough.
    if (manual.length) { put('more', 'More from the wiki', `<p>Pages about the game that aren’t steps: controls, weapons, lists and background.</p>${manual.map(x => `${manual.length > 1 ? `<h3>${esc(x.b.root || x.b.at)}</h3>` : ''}${links(x.rest, x.b.pre || 'sw-')}`).join('')}`); for (const x of manual) for (const p of x.rest) put((x.b.pre || 'sw-') + slug(p.n), title(x, p), p.html + fromBook(x.b, p), 'more'); }
  }
  const story = all(wp, /^(plot|story|synopsis|setting|characters|premise|scenario|campaign|content|world|quests|expansion|downloadable|add-?ons|episodes|levels)/i);
  if (O.story || story.length) put('story', 'Story and world', `<p class="warn">This part gives the story away.</p>${O.story ? md(O.story) : ''}${join(story, 'wp')}`);

  // --- installing ---
  const need = (m.requirements || []).flatMap(r => (r.rows || []).filter(x => String(x[1] || '').trim()).map(x => [r.type === 'recommended' ? 'Recommended' : 'Minimum', x[0], x[1]]));
  const better = all(pc, /^essential improvements/i), where = all(pc, /^game data/i);
  put('install', 'Install and set up', `${O.install ? md(O.install) : ''}${md(I.install)}${dos ? md(I.dos) : ''}${better.length ? `<h3>Make it run its best</h3>${join(better, 'pc', true)}` : ''}${where.length ? `<h3>Where your saves and settings are</h3>${join(where, 'pc', true)}` : ''}${need.length ? `<h3>What your computer needs</h3><div class="tw"><table><thead><tr><th></th><th>Minimum</th><th>Recommended</th></tr></thead><tbody>${[...new Set(need.map(r => r[1]))].map(n => `<tr><th>${esc(String(n).replace(/:$/, ''))}</th>${['Minimum', 'Recommended'].map(k => `<td>${esc(strip(String((need.find(r => r[1] === n && r[0] === k) || [])[2] || '')).trim())}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}`);

  // --- fixing things ---
  const fixed = all(pc, /^issues fixed/i), open = all(pc, /^issues unresolved/i);
  put('fix', 'Fix a problem', `${O.fix ? md(O.fix) : ''}${fixed.length ? `<h3>Problems other players had, and what fixed them</h3>${join(fixed, 'pc', true)}` : ''}${open.length ? `<h3>Known problems without a full fix yet</h3>${join(open, 'pc', true)}` : ''}<h3>If it won’t start, or something is wrong</h3>${low(F.start)}${dos ? `<h3>Games that run in DOSBox</h3>${low(F.dos)}` : old ? `<h3>Older games on new Windows</h3>${low(F.old)}` : ''}<h3>Picture, sound and controllers</h3>${low(F.general)}`);
  const set = all(pc, /^(video|input|audio|vr support|network|other information)/i);
  if (set.length) put('settings', 'Every setting explained', join(set, 'pc'));

  if (shots.length) put('pictures', 'Pictures', `<div class="shots">${shots.map((u, i) => `<img src="${u}" alt="Screenshot ${i + 1}" loading="lazy" decoding="async">`).join('')}</div>`);
  const rest = all(wp, /./).filter(s => !how.includes(s) && !how.some(h => h.t === s.t) && !story.some(h => h.t === s.t) && !(s.t === '')); 
  if (rest.length) put('background', 'How it was made', join(rest, 'wp'));

  // --- credit ---
  const used = [...pc.map(x => ['pc', x.title]), ...wp.map(x => ['wp', x.title])];
  put('credit', 'Where this came from', `<p>UnderGOG made this guide on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}. Some of it is written for UnderGOG. The rest was written by the people who run and edit these wikis, who let others copy their work as long as they are credited. UnderGOG rearranged their pages and left out menus and footnotes.</p>${used.length || books.length ? `<ul>${used.map(([s, t]) => `<li><a class="web" target="_blank" rel="noopener noreferrer" href="${esc(sites[s].page + encodeURIComponent(t.replace(/ /g, '_')))}">${esc(t)}</a>, by the contributors of ${sites[s].name}. Licence: <a class="web" target="_blank" rel="noopener noreferrer" href="${sites[s].licUrl}">${sites[s].lic}</a>.</li>`).join('')}${books.map(b => `<li>${b.pages.length === 1 ? `<a class="web" target="_blank" rel="noopener noreferrer" href="${addr(b, b.pages[0].as || b.pages[0].n)}">${esc(b.pages[0].as || b.pages[0].n)}</a>` : `${b.pages.length} walkthrough pages, starting at <a class="web" target="_blank" rel="noopener noreferrer" href="${addr(b, b.pages[0].as || b.pages[0].n)}">${esc(b.pages[0].as || b.pages[0].n)}</a>`}, by the contributors of ${who(b)}. Licence: <a class="web" target="_blank" rel="noopener noreferrer" href="${esc(b.licUrl || sites.sw.licUrl)}">${esc(b.lic || sites.sw.lic)}</a>.</li>`).join('')}</ul>` : ''}${SP.credit || ''}<p>The game, its name and its pictures belong to ${esc((m.publishers || [])[0] || (m.developers || [])[0] || 'the people who made it')}. This copy is for your own use at home.</p>`);

  // Quick ways in, on the first page.
  const jump = [['controls', 'Controls'], ['play', 'How to play'], ['craft', 'Crafting'], ['wiki', 'Walkthrough'], ['cheats', 'Cheats'], ['fix', 'Fix a problem']].filter(([id]) => P.some(p => p.id === id));
  P[0].html = P[0].html.replace('<!--jump-->', `<div class="jump">${jump.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</div>`);

  const fill = h => h.replace(/<img data-p="([0-9a-f]{16})"([^>]*)>/g, (_, id, rest) => { const u = pics.get(id); return u ? `<img data-p="${id}" src="${u}"${rest} loading="lazy" decoding="async">` : ''; }).replace(/<figure>\s*<figcaption>[\s\S]*?<\/figcaption>\s*<\/figure>/g, '');
  const ids = new Set(P.map(p => p.id)), known = h => h.replace(/<a href="#((?:sw|w[0-9a-f]{6})-[^"]*)">([\s\S]*?)<\/a>/g, (a, id, t) => (ids.has(id) ? a : t));
  const hash = 'sha256-' + crypto.createHash('sha256').update(JS).digest('base64'), top = P.filter(p => !p.under);
  const nav = top.map(p => { const kids = P.filter(x => x.under === p.id); return `<li><a href="#${esc(p.id)}">${esc(p.t)}</a>${kids.length ? `<ul>${kids.map(k => `<li><a href="#${esc(k.id)}">${esc(k.t)}</a></li>`).join('')}</ul>` : ''}</li>`; }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src '${hash}'; base-uri 'none'; form-action 'none'">
<title>${esc(g.title)} guide</title><style>${FONT ? `@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${FONT}) format('woff2');font-weight:100 900;font-stretch:62% 125%}` : ''}${CSS}</style></head>
<body><header${hero ? ` style="--hero:url(${hero})"` : ''}><div><p>Game guide</p><h1>${esc(g.title)}</h1></div></header>
<div class="wrap"><nav aria-label="Guide"><input type="search" id="q" placeholder="Search this guide" aria-label="Search this guide"><div id="hits" hidden></div><ul id="menu">${nav}</ul></nav>
<main>${P.map(p => `<section id="${esc(p.id)}" data-t="${esc(p.t)}"${p.under ? ` data-under="${p.under}"` : ''}><h2>${esc(p.t)}</h2>${known(fill(p.html))}</section>`).join('\n')}</main></div>
<script>${JS}</script></body></html>`;
}
const plainDesc = d => String(d).replace(/<(script|style|iframe|video)[\s\S]*?<\/\1>/gi, '').replace(/<(?!\/?(p|br|ul|ol|li|b|strong|i|em|h4)\b)[^>]*>/gi, '').replace(/<(\/?)(p|br|ul|ol|li|b|strong|i|em|h4)\b[^>]*>/gi, '<$1$2>');
module.exports = { make, md, parts };
