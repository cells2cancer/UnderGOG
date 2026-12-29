import { html, useState, useEffect, useLayoutEffect, useMemo, useRef, useStore, cleanHtml, store, set, call, go, openGame, gameOf, jobOf, size, hours, ago, date, eta, pct, plural, phase, TYPES, TYPE_ICON, Rich, Icon, Img, Toggle, Modal, toast, confirm, Stars, OS } from './lib.js';
import { playAlbum } from './player.js';

// ---------- actions shared by buttons and right-click menus ----------
export async function play(key, pick) {
  const r = await call('play', key, pick);
  if (r && r.ask) set({ modal: { type: 'ask', key, tasks: r.ask } });
}
export const install = key => set({ modal: { type: 'install', key } });
export const props = (key, tab = 'general') => set({ modal: { type: 'props', key, tab } });
export function uninstall(g) {
  confirm(`Uninstall ${g.title}?`, html`<p>This removes the game from this PC${g.isize ? html` and frees about <b>${size(g.isize)}</b>` : ''}. Your backup isn't touched, so you can install it again any time.</p>`, 'Uninstall', () => call('uninstall', g.key), 'danger');
}
const toggleCol = (g, c) => call('game', g.key, { cols: g.cols.includes(c) ? g.cols.filter(x => x !== c) : [...g.cols, c] });
export function newCollection(g) { set({ modal: { type: 'newcol', key: g && g.key } }); }

export function gameMenu(e, g) {
  e.preventDefault(); e.stopPropagation();
  const j = jobOf(g.key), busy = j && j.lane === 'install';
  const s = store;
  const items = [
    g.running ? { t: 'Stop', ic: 'stop', do: () => stopGame(g) } : g.installed ? { t: 'Play', ic: 'play', cls: 'go', off: busy, do: () => play(g.key) } : g.backedUp ? { t: 'Install…', ic: 'down', cls: 'get', off: busy || g.offline, do: () => install(g.key) } : null,
    g.update && { t: 'Update', ic: 'refresh', off: busy, do: () => call('update', g.key) },
    '-',
    g.installed && { t: 'Open game folder', ic: 'folder', do: () => call('browse', g.key, 'game') },
    g.backedUp && !g.remote && { t: 'Open backup folder', ic: 'folder', do: () => call('browse', g.key, 'backup') },
    { t: 'Open game guide', ic: 'book', do: () => call('gameGuide', g.key) },
    g.nx > 0 && { t: 'Manuals, music & extras', ic: 'book', do: () => { openGame(g.key); setTimeout(() => document.getElementById('extras')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350); } },
    g.installed && !g.native && { t: 'Verify integrity of files', ic: 'shield', off: g.running || busy, do: () => { call('verify', g.key); toast(`Checking ${g.title}. See Downloads for progress.`); } },
    g.installed && { t: 'Create desktop shortcut', ic: 'ext', do: () => call('shortcut', g.key) },
    '-',
    { t: g.fav ? 'Remove from favorites' : 'Add to favorites', ic: 'star', do: () => call('game', g.key, { fav: !g.fav }) },
    { t: g.rating ? `Change rating (${g.rating} of 5)` : 'Rate and review', ic: 'text', do: () => { openGame(g.key); setTimeout(() => document.getElementById('review')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350); } },
    { head: 'Collections' },
    ...s.collections.map(c => ({ t: c, ic: g.cols.includes(c) ? 'check' : null, do: () => toggleCol(g, c) })),
    { t: 'New collection…', ic: 'plus', do: () => newCollection(g) },
    '-',
    { t: g.hidden ? 'Unhide' : 'Hide from library', ic: 'eye', do: () => call('game', g.key, { hidden: !g.hidden }) },
    g.installed && !g.running && { t: 'Uninstall…', ic: 'trash', off: busy, do: () => uninstall(g) },
    { t: 'Properties…', ic: 'gear', do: () => props(g.key) },
  ].filter(Boolean);
  set({ menu: { x: e.clientX, y: e.clientY, items } });
}
export function stopGame(g) {
  confirm(`Close ${g.title}?`, html`<p>Anything you haven't saved in the game will be lost.</p>`, 'Close game', async () => { await call('stop', g.key); setTimeout(() => { const n = gameOf(g.key); if (n && n.running) confirm(`${g.title} is still running`, html`<p>It didn't close by itself. You can force it to close.</p>`, 'Force close', () => call('stop', g.key, true), 'danger'); }, 7000); }, 'danger');
}

// ---------- big button ----------
export function MainButton({ g }) {
  const j = jobOf(g.key);
  if (g.running) return html`<button class="big run" onClick=${() => stopGame(g)}><${Icon} n="stop" s=${15} />Stop</button>`;
  if (j && j.lane === 'install') return html`<button class="big wait" onClick=${() => go('downloads')}><span class="bar"><i style="width:${pct(j)}%"></i></span><em>${j.state === 'error' ? 'Needs attention' : j.phase === 'uninstall' ? 'Removing…' : `${phase(j)}${j.state === 'active' || j.state === 'paused' ? ` ${pct(j)}%` : ''}`}</em></button>`;
  if (g.update) return html`<button class="big get" onClick=${() => call('update', g.key)}><${Icon} n="refresh" s=${16} />Update</button>`;
  if (g.installed) return html`<button class="big go" onClick=${() => play(g.key)}><${Icon} n="play" s=${16} />Play</button>`;
  if (!g.backedUp) return html`<button class="big off" disabled>Not in your backup yet</button>`;
  return html`<button class="big get" disabled=${g.offline} title=${g.offline ? 'The backup can’t be reached right now' : ''} onClick=${() => install(g.key)}><${Icon} n="down" s=${16} />Install</button>`;
}

// ---------- extras ----------
const VERB = { audio: 'Play', docs: 'Read', video: 'Watch', art: 'View', other: 'Open' };
// Opens an extra the way it's meant to be used. Returns false when there's a choice of files to make.
async function openExtra(ctx, f) {
  const { x } = ctx, songs = f.filter(a => a.kind === 'audio'), pdfs = f.filter(a => a.kind === 'pdf'), pics = f.filter(a => a.kind === 'image');
  if (songs.length && x.type === 'audio') { playAlbum(ctx, songs, 0); return true; }
  if (f.length === 1) { openFile(ctx, f, f[0]); return true; }
  if (x.type === 'docs' && pdfs.length === 1) { openFile(ctx, f, pdfs[0]); return true; }
  if (pics.length && pics.length >= f.length / 2) { openFile(ctx, f, pics[0]); return true; }
  return false;
}
export function ExtraRow({ gkey, game, x, art, showGame }) {
  const s = useStore(), [open, setOpen] = useState(false), [files, setFiles] = useState(null), [busy, setBusy] = useState(false);
  const up = s.unpack[gkey + '|' + x.name];
  const load = async () => { if (files) return files; setBusy(true); const f = await call('extraList', gkey, x.name); setBusy(false); if (f) setFiles(f); return f; };
  const toggle = async () => { if (!open) await load(); setOpen(!open); };
  const ctx = { gkey, game, x, art };
  const main = async () => { const f = await load(); if (f && !(await openExtra(ctx, f))) setOpen(true); };
  const verb = VERB[x.type];
  const menu = e => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items: [{ t: verb, ic: TYPE_ICON[x.type], do: main }, { t: open ? 'Hide files inside' : 'Show files inside', ic: 'chev', do: toggle }, { t: 'Save a copy to…', ic: 'save', do: () => call('extraSave', gkey, x.name) }, !(gameOf(gkey) || {}).remote && { t: 'Open backup folder', ic: 'folder', do: () => call('browse', gkey, 'backup') }, showGame && { t: 'Go to game', ic: 'grid', do: () => openGame(gkey) }] } }); };
  return html`<div class="xrow ${x.type} ${open ? 'open' : ''}" onContextMenu=${menu}>
    <div class="xhead"><button class="xmain" onClick=${main}><span class="xic ${x.type}"><${Icon} n=${TYPE_ICON[x.type]} s=${18} /></span><span class="xname">${x.title}${showGame && html`<small>${game}</small>`}</span></button>
      ${up != null && up < 1 ? html`<span class="xup"><i style="width:${Math.round(up * 100)}%"></i></span>` : html`<span class="xsize">${busy ? 'Opening…' : size(x.size)}</span>`}
      ${x.short && html`<span class="warn-t" title="This file is smaller than it should be. Download it again with your backup tool.">Incomplete</span>`}
      <button class="icon-btn" aria-label=${open ? 'Hide files' : 'Show files'} onClick=${toggle}><span class="turn ${open ? 'up' : ''}"><${Icon} n="chev" s=${14} /></span></button></div>
    ${open && files && html`<ul class="xfiles">${files.map(f => html`<li><button onClick=${() => openFile(ctx, files, f)}><${Icon} n=${TYPE_ICON[f.kind] || { audio: 'music', video: 'film' }[f.kind] || 'box'} s=${13} /><span>${f.name}</span><small>${size(f.size)}</small></button><button class="icon-btn" title="Save a copy to…" aria-label="Save a copy" onClick=${() => call('extraSave', gkey, x.name, [f.name])}><${Icon} n="save" s=${13} /></button></li>`)}</ul>`}
  </div>`;
}
export async function openFile(ctx, files, f) {
  const { gkey, x } = ctx;
  if (f.kind === 'audio') { const l = files.filter(a => a.kind === 'audio'); return playAlbum(ctx, l, l.indexOf(f)); }
  if (f.kind === 'pdf') return call('extraRead', gkey, x.name, f.name);
  if (f.kind === 'image') { const l = files.filter(a => a.kind === 'image'); return set({ modal: { type: 'view', ctx, list: l, at: l.indexOf(f) } }); }
  if (f.kind === 'video' && f.inApp) return set({ modal: { type: 'watch', ctx, file: f } });
  if (f.kind === 'text') return set({ modal: { type: 'text', ctx, file: f } });
  return call('extraExternal', gkey, x.name, f.name);
}

// Some games have a whole wiki. With a server it is read from there by every computer. This PC can also keep its own copy.
function Wiki({ name }) {
  const s = useStore(), w = name && s.wikis && s.wikis[name]; if (!w) return null;
  const srv = w.at === 'server', here = srv ? w.here : w, live = srv && !w.off && !w.old, there = live && w.ready, ready = there || here.ready, busy = here.busy || (live && w.busy) || null, n = size(w.size);
  const toPc = () => call('wikiGet', name, 'here'), toSrv = () => call('wikiGet', name, 'server'), tail = html`<p>It comes from Kiwix, a free library of offline wikis. If it gets cut off, it carries on by itself.</p>`;
  const get = () => (live ? confirm(`Get ${w.name}?`, html`<p><b>On the server:</b> saved once, ${n} with pictures. Every computer and phone at home reads it from there, and it takes no space on this PC.</p><p><b>On this PC:</b> only this computer has it, and it works even when the server is off.</p>${tail}`, 'On the server', toSrv, 'primary', { t: 'On this PC', fn: toPc })
    : confirm(`Get ${w.name}?`, html`<p>This saves the whole wiki with its pictures on this PC, ${n}, so you can read it without internet.</p>${tail}`, 'Download', toPc));
  const menu = e => { e.preventDefault(); e.stopPropagation(); const items = [{ t: 'Open the wiki', ic: 'book', off: !ready, do: () => call('wikiOpen', name) }];
    if (live) items.push({ t: there ? 'Get the newest copy on the server' : 'Put it on the server', ic: there ? 'refresh' : 'down', off: !!w.busy, do: toSrv });
    items.push({ t: here.ready ? 'Get the newest copy on this PC' : there ? 'Keep a copy on this PC too' : 'Download to this PC', ic: here.ready ? 'refresh' : 'down', off: !!here.busy, do: toPc });
    if (here.ready) items.push({ t: `Delete it from this PC (${size(here.size)})`, ic: 'trash', do: () => call('wikiRemove', name) }); set({ menu: { x: e.clientX, y: e.clientY, items } }); };
  const line = here.busy ? `${there ? 'Copying to this PC' : 'Downloading to this PC'}, ${size(busy.done)} of ${size(busy.total)}` : busy ? `Your server is downloading it, ${size(busy.done)} of ${size(busy.total)}` : here.error || (live && w.error) ? here.error || w.error
    : there ? (here.ready ? 'On your server, and on this PC' : 'The whole wiki, on your server') : here.ready ? (srv && w.off ? 'On this PC. Your server is off' : 'The whole wiki, on this PC') : srv && w.off ? `Your server is off. You can get it on this PC, ${n}` : `Get the whole wiki for offline, ${n}`;
  return html`<div class="xrow wikirow" onContextMenu=${menu}><div class="xhead"><button class="xmain" onClick=${() => (ready ? call('wikiOpen', name) : busy ? null : get())}><span class="xic"><${Icon} n=${ready ? 'text' : 'down'} s=${18} /></span><span class="xname">${w.name}<small>${line}</small></span></button>${busy && html`<button class="link" onClick=${() => call('wikiStop', name, here.busy ? 'here' : 'server')}>Stop</button>`}<button class="icon-btn" aria-label="Wiki options" onClick=${e => { const b = e.currentTarget.getBoundingClientRect(); menu({ preventDefault() {}, stopPropagation() {}, clientX: b.right - 230, clientY: b.bottom + 4 }); }}><${Icon} n="more" s=${14} /></button></div>${busy && html`<span class="jbar"><i style="width:${Math.floor((busy.done / busy.total) * 100)}%"></i></span>`}</div>`;
}

// Step-by-step help for when you're stuck. Only a game that has a walkthrough gets the green bar. The pages are part of the game's guide,
// so they're saved with it and need no internet. A hint book that came with the game sits right under it.
function Walk({ d, g, n, mine, wait, more }) {
  const books = (d.extras || []).filter(x => (d.hints || []).includes(x.name)), open = () => call('gameGuide', d.key, 'wiki');
  const menu = e => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items: [{ t: 'Open the walkthrough', ic: 'flag', do: open }, ...more] } }); };
  const line = wait ? 'Saving your walkthrough…' : mine ? (n ? `${n} ${n === 1 ? 'page' : 'pages'} and your own, saved for offline` : 'Your own walkthrough, saved for offline') : `${n} ${n === 1 ? 'page' : 'pages'}, saved for offline`;
  return html`${(n > 0 || mine > 0) && html`<div class="xrow guide walk" onContextMenu=${menu}><div class="xhead"><button class="xmain" onClick=${open}><span class="xic"><${Icon} n="flag" s=${18} /></span><span class="xname">Walkthrough<small>${line}</small></span></button>${wait && html`<span class="spin"></span>`}<button class="icon-btn" aria-label="Walkthrough options" onClick=${e => { const b = e.currentTarget.getBoundingClientRect(); menu({ preventDefault() {}, stopPropagation() {}, clientX: b.right - 230, clientY: b.bottom + 4 }); }}><${Icon} n="more" s=${14} /></button></div></div>`}
    ${books.map(x => html`<${ExtraRow} key=${d.key + 'hint' + x.name} gkey=${d.key} game=${g.title} x=${x} art=${g.art} />`)}`;
}

// The way into a game's own guide. It opens in its own window, so it can sit on another monitor while you play.
// A game with no walkthrough has no green bar: looking for one, or adding your own, is under the three dots here.
function Guide({ d, g }) {
  const s = useStore(), [busy, setBusy] = useState(false), [now, setNow] = useState(null), [wait, setWait] = useState(false), me = s.guides && s.guides.now && s.guides.now.title === d.title;
  const r = now && now.key === d.key ? now.r : d.guide, n = r ? r.walk || 0 : 0, mine = r ? r.mine || 0 : 0, has = n > 0 || mine > 0;
  const again = async () => { setBusy(true); toast(`Getting the guide for ${g.title} again.`); await call('gameGuideAgain', d.key); setBusy(false); };
  const save = async () => { if (await call('gameGuideSave', d.key)) toast('Guide saved.'); };
  const add = async () => { setWait(true); try { const x = await call('walkAdd', d.key); if (x) { setNow({ key: d.key, r: x }); toast('Your walkthrough is saved with this game. It works offline.'); } } finally { setWait(false); } };
  const drop = () => confirm('Remove your own walkthrough?', html`<p>This takes out the walkthrough you added for ${g.title}. The file you picked it from stays where it is.</p>`, 'Remove', async () => { const x = await call('walkRemove', d.key); if (x !== undefined) { setNow({ key: d.key, r: x || {} }); toast('Removed.'); } });
  const more = [{ t: has ? 'Look for another one online' : 'Look for a walkthrough online', ic: 'ext', do: () => call('walkFind', d.key) }, { t: mine ? 'Add another of your own…' : 'Add your own walkthrough…', ic: 'plus', off: wait, do: add }, mine > 0 && { t: mine === 1 ? 'Remove your own walkthrough' : 'Remove your own walkthroughs', ic: 'trash', do: drop }];
  const menu = e => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items: [{ t: 'Open the guide', ic: 'book', do: () => call('gameGuide', d.key) }, { t: 'Get this guide again', ic: 'refresh', off: busy, do: again }, { t: 'Save it as a file…', ic: 'down', do: save }, ...(has ? [] : more)] } }); };
  const line = wait && !has ? 'Saving your walkthrough…' : busy || me ? 'Getting more for it now…' : r && r.stage >= 2 ? `Saved for offline, ${size(r.size)}` : r && r.stage ? 'Saved. More is on its way' : 'Ready. More gets added when there’s internet';
  return html`<section id="guide"><h3>${has ? 'Guide and walkthrough' : 'Guide'}</h3><div class="xrow guide" onContextMenu=${menu}><div class="xhead"><button class="xmain" onClick=${() => call('gameGuide', d.key)}><span class="xic"><${Icon} n="book" s=${18} /></span><span class="xname">Open the guide<small>${line}</small></span></button>
    ${(busy || me || (wait && !has)) && html`<span class="spin"></span>`}<button class="icon-btn" aria-label="Guide options" onClick=${e => { const b = e.currentTarget.getBoundingClientRect(); menu({ preventDefault() {}, stopPropagation() {}, clientX: b.right - 230, clientY: b.bottom + 4 }); }}><${Icon} n="more" s=${14} /></button></div></div>
    <${Walk} d=${d} g=${g} n=${n} mine=${mine} wait=${wait} more=${more} />
    <${Wiki} name=${d.wiki} />
    <div class="gjump">${[['play', 'How to play'], ['controls', 'Controls'], ['cheats', 'Cheats'], ['fix', 'Fix a problem']].map(([id, t]) => html`<button onClick=${() => call('gameGuide', d.key, id)}>${t}</button>`)}</div></section>`;
}

// Big picture with the strip underneath, like a store page. Trailers sit at the front of the strip.
function Shots({ d }) {
  const [at, setAt] = useState(0), n = d.screens.length, strip = useRef();
  useEffect(() => setAt(0), [d.key]);
  useEffect(() => { const b = strip.current && strip.current.querySelector('.on'); if (b) strip.current.scrollTo({ left: b.offsetLeft - strip.current.clientWidth / 2 + b.clientWidth / 2, behavior: 'smooth' }); }, [at]);
  if (!n && !d.videos.length) return null;
  const move = x => setAt(a => (a + x + n) % n);
  return html`<section class="shots"><h3>Screenshots</h3>
    ${n > 0 && html`<div class="stage" tabindex="0" role="group" aria-label="Screenshots" onKeyDown=${e => { if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1); }}><button class="stage-pic" aria-label="Open screenshot ${at + 1} full screen" onClick=${() => set({ modal: { type: 'gallery', list: d.screens.map(x => ({ url: x.f })), at } })}><${Img} key=${'b' + at} cls="stage-back" src=${d.screens[at].t} /><${Img} key=${at} cls="stage-img" src=${d.screens[at].f} loading="eager" /></button>
      ${n > 1 && html`<button class="st-prev" aria-label="Previous" onClick=${() => move(-1)}><${Icon} n="back" s=${20} /></button><button class="st-next" aria-label="Next" onClick=${() => move(1)}><${Icon} n="right" s=${20} /></button>`}</div>`}
    <div class="strip" ref=${strip}>${d.videos.map(v => html`<button class="shot vid" title=${v.name} onClick=${() => call('openUrl', 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id))}><span class="vidface"><${Icon} n="play" s=${15} /><em>${v.name}</em><small>YouTube</small></span></button>`)}
      ${d.screens.map((s, i) => html`<button class="shot ${i === at ? 'on' : ''}" aria-label="Screenshot ${i + 1}" onClick=${() => setAt(i)}><${Img} src=${s.t} /></button>`)}</div></section>`;
}

// Turns GOG's description into a page: an opening paragraph, then text set beside pictures, using the full width.
function layout(raw, shots) {
  const root = new DOMParser().parseFromString(cleanHtml(raw), 'text/html').body, blocks = [];
  let cur = document.createElement('div');
  const flush = () => {
    // "Bold line, then the text" is how GOG writes most of its headings.
    const f = cur.firstChild, n = f && f.nextSibling;
    if (f && /^(B|STRONG)$/.test(f.nodeName) && n && n.nodeName === 'BR' && f.textContent.trim().length < 90 && blocks.length) { blocks.push({ k: 'head', text: f.textContent.trim() }); f.remove(); n.remove(); }
    if (cur.textContent.trim() || cur.querySelector('img')) blocks.push({ k: 'text', el: cur }); cur = document.createElement('div'); };
  const add = node => {
    if (node.nodeType === 3) { if (node.textContent.trim()) cur.append(node.cloneNode()); else if (cur.childNodes.length) cur.append(' '); return; }
    if (node.nodeType !== 1) return;
    const t = node.tagName, imgs = [...node.querySelectorAll('img')];
    if (t === 'BR') { if (cur.lastChild && cur.lastChild.nodeName === 'BR') { cur.lastChild.remove(); flush(); } else if (cur.childNodes.length) cur.append(node.cloneNode()); return; }
    if (t === 'HR') return flush();
    if (t === 'IMG') { flush(); blocks.push({ k: 'pic', src: node.getAttribute('src') }); return; }
    if (/^H[1-6]$/.test(t) && !imgs.length) { flush(); if (node.textContent.trim()) blocks.push({ k: 'head', text: node.textContent.trim() }); return; }
    if (/^(UL|OL)$/.test(t) && !imgs.length) { flush(); blocks.push({ k: 'list', items: [...node.children].map(li => li.innerHTML).filter(x => x.replace(/<[^>]+>/g, '').trim()) }); return; }
    if (imgs.length || /^(P|DIV|BLOCKQUOTE|SPAN)$/.test(t)) { if (t !== 'SPAN') flush(); [...node.childNodes].forEach(add); if (t !== 'SPAN') flush(); return; }
    cur.append(node.cloneNode(true));
  };
  [...root.childNodes].forEach(add); flush();
  // A short bold line on its own is a heading in all but name.
  for (const b of blocks) if (b.k === 'text') { const t = b.el.textContent.trim(), c = [...b.el.childNodes].filter(x => x.textContent.trim()); if (t.length < 90 && c.length === 1 && /^(B|STRONG)$/.test(c[0].nodeName)) { b.k = 'head'; b.text = t; } }
  const out = [], pics = shots.slice(); let lead = false, run = [], len = 0, side = 0;
  const end = () => {
    if (!run.length) return;
    const pic = len > 150 || run.some(b => b.k === 'list' && b.items.length > 2) ? pics.shift() : null;
    out.push({ k: pic ? 'pair' : 'plain', run, pic, flip: pic && side++ % 2 === 1 }); run = []; len = 0;
  };
  blocks.forEach((b, i) => {
    if (b.k === 'pic') { end(); out.push(b); return; }
    if (!lead && b.k === 'text') { end(); lead = true; out.push({ k: 'lead', html: b.el.innerHTML }); return; }
    if (b.k === 'head' && len > 200) end();
    run.push(b); len += b.k === 'text' ? b.el.textContent.length : b.k === 'list' ? b.items.join('').length : 0;
    if (len > 620 && b.k !== 'head') end();
  });
  end();
  return out;
}
function About({ d }) {
  const parts = useMemo(() => layout(d.about || `<p>${d.summary}</p>`, d.screens.map(s => s.f)), [d.key, d.about, d.summary, d.screens.length]);
  const onClick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); call('openUrl', a.href); } };
  const raw = (h, c) => html`<div class=${c} dangerouslySetInnerHTML=${{ __html: h }}></div>`;
  const body = run => run.map(b => (b.k === 'head' ? html`<h4>${b.text}</h4>` : b.k === 'list' ? html`<ul class="ab-list">${b.items.map(i => html`<li dangerouslySetInnerHTML=${{ __html: i }}></li>`)}</ul>` : raw(b.el.innerHTML, 'ab-p')));
  return html`<section class="ab" onClick=${onClick}><h3>About</h3>${parts.map(p => (p.k === 'lead' ? raw(p.html, 'ab-lead') : p.k === 'pic' ? html`<div class="ab-w"><${Img} cls="ab-wide" src=${p.src} /></div>` : p.k === 'pair' ? html`<div class="ab-pair ${p.flip ? 'flip' : ''}"><div class="ab-t">${body(p.run)}</div><div class="ab-pic"><${Img} src=${p.pic} /></div></div>` : html`<div class="ab-plain">${body(p.run)}</div>`))}</section>`;
}
function Patches({ d }) {
  const [all, setAll] = useState(false), [long, setLong] = useState(false), ref = useRef();
  useLayoutEffect(() => { if (ref.current) setLong(ref.current.scrollHeight > 330); }, [d.key, d.changelog]);
  if (!d.changelog && !d.changelogText) return null;
  return html`<section><h3>Patch notes</h3><div class="log ${all || !long ? 'all' : ''}" ref=${ref}>${d.changelog ? html`<${Rich} text=${d.changelog} />` : html`<pre>${d.changelogText}</pre>`}</div>${long && html`<button class="link" onClick=${() => setAll(!all)}>${all ? 'Show less' : 'Show all patch notes'}</button>`}</section>`;
}
function Captures({ g }) {
  const [l, setL] = useState([]), s = useStore();
  const load = () => call('shots', g.key).then(r => r && setL(r));
  useEffect(() => { load(); }, [g.key, s.captured, g.running]);
  if (!l.length) return null;
  return html`<section><h3>Your screenshots <button class="link" onClick=${() => call('browse', g.key, 'shots')}>Open folder</button></h3><div class="strip">${l.slice(0, 40).map((x, i) => html`<button class="shot" aria-label=${x.name} onClick=${() => set({ modal: { type: 'gallery', list: l, at: i } })} onContextMenu=${e => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items: [{ t: 'Move to Recycle Bin', ic: 'trash', do: async () => { await call('deleteShot', g.key, x.name); load(); } }] } }); }}><${Img} src=${x.url} /></button>`)}</div></section>`;
}
const WORDS = ['', 'Not for me', 'Just okay', 'Good', 'Great', 'All-time favorite'];
function Review({ d, g }) {
  const [v, setV] = useState(d.review), [edit, setEdit] = useState(false), ref = useRef();
  useEffect(() => { setV(d.review); setEdit(false); }, [d.key]);
  useEffect(() => { if (edit) ref.current.focus(); }, [edit]);
  const save = async () => { await call('game', d.key, { review: v.trim() }); setV(v.trim()); d.review = v.trim(); d.ratedAt = Date.now(); setEdit(false); toast(v.trim() ? 'Review saved.' : 'Review removed.'); };
  return html`<section id="review"><h3>Your rating & review</h3><div class="rate"><${Stars} n=${g.rating} size=${22} set=${n => call('game', d.key, { rating: n })} /><span class="dim">${g.rating ? WORDS[g.rating] : 'Pick a star to rate it'}</span></div>
    ${edit ? html`<textarea ref=${ref} class="notes review-box" aria-label="Your review" placeholder="What did you think of it?" value=${v} onInput=${e => setV(e.target.value)}></textarea><div class="row"><button class="btn primary" onClick=${save}>Save review</button><button class="btn" onClick=${() => { setV(d.review); setEdit(false); }}>Cancel</button></div>`
      : v ? html`<p class="review-t">${v}</p><p class="dim small">${d.ratedAt ? `${date(d.ratedAt)}. ` : ''}Only you can see this. <button class="link" onClick=${() => setEdit(true)}>Edit</button></p>` : html`<button class="btn" onClick=${() => setEdit(true)}>Write a review</button>`}</section>`;
}
function Notes({ d }) {
  const [v, setV] = useState(d.notes), t = useRef();
  useEffect(() => setV(d.notes), [d.key]);
  const ch = e => { const x = e.target.value; setV(x); clearTimeout(t.current); t.current = setTimeout(() => call('game', d.key, { notes: x }), 500); };
  return html`<section><h3>Notes</h3><textarea class="notes" aria-label="Notes" placeholder="Passwords, quest reminders, where you left off…" value=${v} onInput=${ch}></textarea></section>`;
}

function Series({ s, k }) {
  const st = useStore(), [all, setAll] = useState(false), mine = s.rows.filter(r => r.key && gameOf(r.key)).length;
  const face = (t, y) => html`<span class="sface"><b>${t}</b><small>${y || ''}</small></span>`;
  return html`<section class="series"><h3>${/series$/i.test(s.name) ? s.name : `${s.name} series`} <small>You have ${mine} of ${s.rows.length}</small></h3><div class="srow">${(all || s.rows.length <= 18 ? s.rows : s.rows.filter(r => r.key || r.store)).map(r => {
    const g = r.key && gameOf(r.key);
    if (g) return html`<button key=${r.key} class="sg ${r.key === k ? 'here' : ''}" onClick=${() => openGame(r.key)} onContextMenu=${e => gameMenu(e, g)} title=${g.title}><span class="sart"><${Img} src=${g.art.cover} fallback=${face(g.title)} /></span><b>${g.title}</b><small>${r.year || ''}${r.key === k ? ', this game' : g.installed ? ', installed' : ''}</small></button>`;
    if (r.key) return null;
    const soon = r.year > new Date().getFullYear(), tip = r.store ? 'See it on GOG' : r.pc ? 'Not sold on GOG' : 'Never released on PC';
    return html`<button key=${r.title + r.year} class="sg gone" disabled=${!r.store} title=${`${r.title}\n${tip}`} onClick=${() => call('openUrl', r.store)}><span class="sart"><${Img} src=${r.img} fallback=${face(r.title, r.year)} /></span><b>${r.title}</b><small>${r.year}, ${soon ? 'not out yet' : 'missing'}${soon ? '' : r.store ? ', on GOG' : r.pc ? '' : ', not on PC'}</small></button>`;
  })}</div>${s.rows.length > 18 && html`<button class="link" onClick=${() => setAll(!all)}>${all ? 'Show only mine and ones on GOG' : `Show all ${s.rows.length}`}</button>`}</section>`;
}
// The Luanti world UnderGOG Server keeps open for everyone at home: whether it is open, who is in it, and the way in.
function HomeWorld({ g }) {
  const s = useStore(), [h, setH] = useState(null), me = s.settings.playerName || '';
  useEffect(() => { let on = true; const look = () => window.uc.call('host').then(r => on && setH(r || null), () => {}); look(); const t = setInterval(look, 5000); return () => { on = false; clearInterval(t); }; }, [g.key, s.settings.mode]);
  if (!h) return null;
  if (h.old) return html`<div class="note"><${Icon} n="home" /><span>Your server can keep a Luanti world open for everyone at home. Update UnderGOG Server first.</span></div>`;
  if (!h.can) return null;
  const n = h.players.length, ask = () => set({ modal: { type: 'join', key: g.key, name: me } });
  if (h.busy) return html`<div class="note"><i class="spin"></i><span>The home world on ${h.server} is getting ready.</span></div>`;
  if (!h.open) return html`<div class="note"><${Icon} n="home" /><span>${h.set ? `The home world on ${h.server} is closed right now.` : `${h.server} can keep a world open for everyone at home.`} To open it, press <b>Start the world</b> in the UnderGOG Server window.</span></div>`;
  return html`<div class="note home"><i class="dot on"></i><span><b>The home world is open</b> on ${h.server}, with ${h.game}. ${n ? `${plural(n, 'player')} in it: ${h.players.join(', ')}.` : 'Nobody is in it yet.'}${me && !g.running ? html` You play as <b>${me}</b>. <button class="link" onClick=${ask}>Change name</button>` : ''}</span>
    ${g.running ? null : g.installed ? html`<button class="btn primary" onClick=${() => (me ? call('hostJoin', g.key, me) : ask())}><${Icon} n="play" s=${13} />Join</button>` : html`<small>Install Luanti to join.</small>`}</div>`;
}

export function GamePage({ k }) {
  const s = useStore(), g = gameOf(k), [d, setD] = useState(null), [docs, setDocs] = useState([]);
  useEffect(() => { let on = true; call('detail', k).then(r => on && setD(r)); return () => { on = false; }; }, [k, g && JSON.stringify([g.installed, g.update, g.art, g.title, g.offline, g.isize, g.nx, g.series])]);
  useEffect(() => { setDocs([]); if (g && g.installed) call('tasks', k).then(t => t && setDocs(t.filter(x => x.kind === 'document' || x.kind === 'tool' || x.kind === 'link'))); }, [k, g && g.installed]);
  // About gets the whole width. Only when the right side runs much longer than the screenshots does it start beside it, so there's never a hole in the page.
  const cols = useRef(), [beside, setBeside] = useState(false);
  useEffect(() => {
    const c = cols.current; if (!c) return; const a = c.querySelector('.col-b'), b = c.querySelector('.c-shots');
    const fit = () => setBeside(a.offsetHeight - b.offsetHeight > 140); fit();
    const o = new ResizeObserver(fit); o.observe(a); o.observe(b); return () => o.disconnect();
  }, [k, !!d && d.key === k]);
  if (!g) return html`<div class="empty"><h2>That game isn't in your library any more</h2></div>`;
  const j = jobOf(k), ok = d && d.key === k ? d : null, dlc = ok ? ok.units.filter(u => u.kind === 'dlc') : [], serials = ok ? Object.entries(ok.serials) : [];
  const groups = ok ? Object.keys(TYPES).map(t => [t, ok.extras.filter(x => x.type === t)]).filter(x => x[1].length) : [];
  const facts = ok ? [['Developer', ok.developers.join(', ')], ['Publisher', ok.publishers.join(', ')], ['Released', date(ok.release)], ['Series', (ok.series || []).join(', ')], ['Genre', (ok.genres.length ? ok.genres : [ok.genre]).filter(Boolean).join(', ')], ['Runs on', (g.os || []).map(x => OS[x]).join(', ')], ['Features', ok.features.join(', ')], ['Critics', ok.score ? ok.score + ' / 100' : ''], ['Backup version', ok.backupVersion], ['Installed version', ok.version], ['Backup size', size(ok.size)]].filter(x => x[1]) : [];
  return html`<div class="game" key=${k}>
    <div class="hero ${g.art.hero ? '' : 'plain'}" onContextMenu=${e => gameMenu(e, g)}><${Img} key=${g.art.hero} cls="hero-img" src=${g.art.hero} /><div class="hero-fade"></div>
      <${Img} key=${g.art.logo} cls="hero-logo" src=${g.art.logo} alt=${g.title} fallback=${html`<h1 class="hero-title">${g.title}</h1>`} /></div>
    <div class="actbar"><${MainButton} g=${g} />
      <dl class="stats"><div><dt>Last played</dt><dd>${ago(g.last)}</dd></div><div><dt>Play time</dt><dd>${hours(g.played)}</dd></div><div><dt>${g.installed ? 'On this PC' : 'Download size'}</dt><dd>${g.installed ? (g.isize ? size(g.isize) : 'Measuring…') : size(g.size) || 'Unknown'}</dd></div></dl>
      <span class="grow"></span>
      ${g.installed && html`<button class="sq" title="Open game folder" aria-label="Open game folder" onClick=${() => call('browse', k, 'game')}><${Icon} n="folder" /></button>`}
      <button class="sq ${g.fav ? 'lit' : ''}" title=${g.fav ? 'Remove from favorites' : 'Add to favorites'} aria-label="Favorite" aria-pressed=${g.fav} onClick=${() => call('game', k, { fav: !g.fav })}><${Icon} n="star" fill=${g.fav} /></button>
      <button class="sq" title="Properties" aria-label="Properties" onClick=${() => props(k)}><${Icon} n="gear" /></button>
      <button class="sq" title="More" aria-label="More" onClick=${e => { const r = e.currentTarget.getBoundingClientRect(); gameMenu({ preventDefault() {}, stopPropagation() {}, clientX: r.right - 220, clientY: r.bottom + 4 }, g); }}><${Icon} n="more" /></button></div>
    ${g.free === 'luanti' && s.settings.mode === 'server' && html`<${HomeWorld} g=${g} />`}
    ${j && j.state === 'error' && html`<div class="note bad"><${Icon} n="warn" /><span>${j.error}</span><button class="btn" onClick=${() => go('downloads')}>Show in Downloads</button></div>`}
    ${j && j.state === 'active' && j.phase === 'copy' && html`<div class="note"><span>${size(j.done)} of ${size(j.total)} at ${size(j.speed)}/s${eta(j) ? `, ${eta(j)}` : ''}</span></div>`}
    ${g.incomplete && html`<div class="note warn"><${Icon} n="warn" /><span>${g.other ? 'Part of this game’s files is missing from the backup. In Settings, under Free games, press “Check for a new version” to fetch them again.' : "Part of this game's backup is missing or only half downloaded. Run your GOG backup again to fix it."}</span></div>`}
    ${ok && ok.verify && ok.installed && (ok.verify.missing.length + ok.verify.changed.length > 0) && html`<div class="note warn"><${Icon} n="shield" /><span>The last check found ${plural(ok.verify.missing.length + ok.verify.changed.length, 'damaged or missing file')}.</span><button class="btn" onClick=${() => props(k, 'files')}>See files</button><button class="btn primary" onClick=${() => call('repair', k)}>Repair</button></div>`}
    ${g.newer && html`<div class="note"><${Icon} n="refresh" /><span>GOG has version ${g.newer}. Your backup has ${ok ? ok.backupVersion : 'an older one'}. Run your GOG backup to fetch it.</span></div>`}
    ${ok && html`<div class="cols ${beside ? 'beside' : ''}" ref=${cols}>
<aside class="col-b">
      <${Guide} d=${ok} g=${g} />
      ${(groups.length > 0 || docs.length > 0) && html`<section id="extras"><h3>Extras</h3>${groups.map(([t, l]) => html`<div class="xgroup"><h4>${TYPES[t]}</h4>${l.map(x => html`<${ExtraRow} key=${k + x.name} gkey=${k} game=${g.title} x=${x} art=${g.art} />`)}</div>`)}
        ${docs.length > 0 && html`<div class="xgroup"><h4>In the game folder</h4><ul class="plainlist">${docs.slice(0, 10).map(t => html`<li><button onClick=${() => call('runTask', k, t.name)}><${Icon} n=${{ document: 'book', tool: 'gear', link: 'ext' }[t.kind]} s=${14} />${t.name}</button></li>`)}</ul></div>`}</section>`}
      <${Notes} d=${ok} />
      <section><h3>Details</h3><dl class="facts">${facts.map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl>
        ${ok.tags.length > 0 && html`<p class="tags">${ok.tags.slice(0, 12).join(', ')}</p>`}</section>
    </aside>
      <div class="c-shots"><${Shots} d=${ok} /></div>
      <div class="c-main">
      ${(ok.about || ok.summary) && html`<${About} d=${ok} />`}
      <${Patches} key=${'p' + k} d=${ok} />
      <${Review} d=${ok} g=${g} />
      <${Captures} g=${g} />
      <div class="band">
      ${dlc.length > 0 && html`<section><h3>${ok.addons || 'DLC'}</h3><ul class="dlc">${dlc.map(u => html`<li class=${u.installed ? 'on' : ''}><${Icon} n=${u.installed ? 'check' : 'box'} s=${14} /><span>${u.desc}</span><small>${u.installed ? 'Installed' : size(u.size)}</small></li>`)}</ul>${g.installed && g.backedUp && dlc.some(u => !u.installed) && html`<button class="btn" disabled=${g.offline} onClick=${() => set({ modal: { type: 'install', key: k, dlc: true } })}>${g.other ? 'Add more…' : 'Add DLC…'}</button>`}</section>`}
      ${serials.length > 0 && html`<section><h3>Serial keys</h3>${serials.map(([n, v]) => html`<${Serial} n=${serials.length > 1 ? n : null} v=${v} />`)}</section>`}
      ${ok.requirements.some(r => r.rows.some(x => String(x[1] || "").trim())) && html`<section><h3>System requirements</h3><dl class="facts">${ok.requirements[0].rows.filter(r => String(r[1] || "").trim()).map(([a, b]) => html`<div><dt>${a.replace(/:$/, '')}</dt><dd>${b}</dd></div>`)}</dl></section>`}
      <section class="links">${[['store', g.other ? 'Website' : 'Store page'], ['forum', 'Forum'], ['support', g.other ? 'Help pages' : 'Support']].filter(([a]) => ok.links[a]).map(([a, b]) => html`<button class="link" onClick=${() => call('openUrl', ok.links[a])}>${b}</button>`)}</section>
      </div></div>
    ${ok.seriesList.length > 0 && html`<div class="col-all">${ok.seriesList.map(x => html`<${Series} key=${'s' + k + x.name} s=${x} k=${k} />`)}</div>`}</div>`}
  </div>`;
}
function Serial({ n, v }) {
  const [show, setShow] = useState(false), t = String(v).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
  return html`<div class="serial">${n && html`<small>${n}</small>`}<code>${show ? t : '•••• •••• ••••'}</code><button class="link" onClick=${() => setShow(!show)}>${show ? 'Hide' : 'Show'}</button><button class="link" onClick=${() => { call('copy', t); toast('Serial key copied.'); }}>Copy</button></div>`;
}
