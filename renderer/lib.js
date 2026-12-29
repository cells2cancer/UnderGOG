import { html, render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from './vendor/preact.js';
import DOMPurify from './vendor/purify.js';
export { html, render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect };

// ---- tiny shared store ----
const S = { games: [], jobs: [], settings: {}, collections: [], offline: [], warnings: [], toasts: [], page: { name: 'library' }, history: [], modal: null, menu: null, scan: null, player: null, filter: { q: '', show: 'all', type: '', kind: [], play: [], feat: [], os: [], src: [], done: '' }, panel: false, unpack: {}, ready: false };
const subs = new Set();
export const store = S;
export function set(patch) { Object.assign(S, typeof patch === 'function' ? patch(S) : patch); subs.forEach(f => f()); }
export function useStore() { const [, n] = useState(0); useEffect(() => { const f = () => n(x => x + 1); subs.add(f); return () => subs.delete(f); }, []); return S; }

export function toast(text, kind = 'ok') {
  const id = Math.random();
  set(s => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
  setTimeout(() => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), kind === 'ok' ? 4500 : 9000);
}
// Every request to the engine goes through here, so a failure always says something.
export async function call(name, ...a) {
  try { return await window.uc.call(name, ...a); } catch (e) { toast(e.message.replace(/^Error invoking remote method.*?Error: /, ''), 'bad'); return undefined; }
}
export function go(name, p = {}) {
  set(s => ({ history: [...s.history.slice(-30), s.page], page: { name, ...p }, menu: null }));
}
export function back() { set(s => (s.history.length ? { page: s.history[s.history.length - 1], history: s.history.slice(0, -1), menu: null } : {})); }
export const openGame = key => { if (!(S.page.name === 'game' && S.page.key === key)) go('game', { key }); };
export const gameOf = key => S.games.find(g => g.key === key);
export const jobOf = key => S.jobs.find(j => j.key === key && ['active', 'queued', 'paused', 'error'].includes(j.state));

// ---- words and numbers ----
export function size(n) {
  if (n == null) return '';
  if (n >= 1073741824) return (n / 1073741824).toFixed(n >= 107374182400 ? 0 : n >= 10737418240 ? 1 : 2) + ' GB';
  if (n >= 1048576) return Math.round(n / 1048576) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}
export function hours(s) { if (!s) return 'Not played'; if (s < 60) return 'Under a minute'; if (s < 7200) return `${Math.round(s / 60)} min`; return `${(s / 3600).toFixed(1)} hours`; }
export function ago(t) {
  if (!t) return 'Never';
  const a = new Date(t), b = new Date(), day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), n = Math.round((day(b) - day(a)) / 864e5);
  if (n === 0) return 'Today'; if (n === 1) return 'Yesterday'; if (n < 7) return `${n} days ago`;
  return a.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: a.getFullYear() === b.getFullYear() ? undefined : 'numeric' });
}
export const agoIn = t => { const a = ago(t); return /^[A-Z][a-z]{2} /.test(a) ? a : a.toLowerCase(); };   // for the middle of a sentence
export function date(t) { if (!t) return ''; const d = new Date(typeof t === 'number' && t < 1e12 ? t * 1000 : t); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
export function eta(j) { if (!j.speed || j.speed < 1000) return ''; const s = (j.total - j.done) / j.speed; return s < 60 ? 'under a minute left' : s < 3600 ? `${Math.round(s / 60)} min left` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min left`; }
export const pct = j => (j.total ? Math.min(100, Math.floor((j.done / j.total) * 100)) : 0);
export const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || w + 's'}`;
export function phase(j) {
  if (j.state === 'queued') return 'Waiting its turn'; if (j.state === 'paused') return 'Paused'; if (j.state === 'error') return 'Stopped';
  return { copy: 'Downloading', install: 'Installing', finish: 'Finishing up', read: 'Reading the installer', check: 'Checking files', uninstall: 'Removing' }[j.phase] || 'Starting';
}
export const TYPES = { docs: 'Manuals & guides', audio: 'Soundtracks & audio', video: 'Videos', art: 'Art & wallpapers', other: 'Other goodies' };
export const TYPE_ICON = { docs: 'book', audio: 'music', video: 'film', art: 'image', other: 'box', pdf: 'book', text: 'text', doc: 'book', image: 'image' };

export const cleanHtml = h => DOMPurify.sanitize(h, { ALLOWED_TAGS: ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'hr', 'a', 'img', 'span', 'div', 'blockquote', 'table', 'tr', 'td', 'th', 'tbody'], ALLOWED_ATTR: ['href', 'src', 'alt'], ALLOWED_URI_REGEXP: /^(https:|uc:|\/\/)/i });
export function Rich({ text, cls = '' }) {
  const h = useMemo(() => cleanHtml(String(text || '')), [text]);
  const onClick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); call('openUrl', a.href); } };
  return html`<div class="rich ${cls}" onClick=${onClick} onError=${e => e.target.tagName === 'IMG' && e.target.remove()} dangerouslySetInnerHTML=${{ __html: h }}></div>`;
}

// ---- icons: one stroke style, drawn on a 20 grid ----
const I = {
  play: 'M6 4l10 6-10 6z', stop: 'M5 5h10v10H5z', down: 'M10 3v9M6 8.500l4 4 4-4M4 16.500h12', search: 'M9 3.500a5.500 5.500 0 110 11 5.500 5.500 0 010-11zM13 13l4 4', gear: 'M10 7a3 3 0 110 6 3 3 0 010-6zM10 2v2.200M10 15.800V18M2 10h2.200M15.800 10H18M4.300 4.300l1.600 1.600M14.100 14.100l1.600 1.600M15.700 4.300l-1.600 1.600M5.900 14.100l-1.600 1.600',
  dice: 'M3.500 3.500h13v13h-13zM7 7h.1M13 7h.1M10 10h.1M7 13h.1M13 13h.1',
  funnel: 'M3 4h14l-5.500 6.500V16l-3 1.500v-7z', flip: 'M6.500 4v12M3.500 13l3 3 3-3M13.500 16V4M10.500 7l3-3 3 3',
  star: 'M10 2.800l2.200 4.700 5 .7-3.600 3.500.9 5-4.500-2.400-4.500 2.400.9-5L2.800 8.200l5-.7z', flag: 'M4.500 17.500V3M4.500 3.800h10.500l-2.300 3.400 2.300 3.400H4.500', folder: 'M2.500 5h5l1.500 2h8.500v9h-15z', book: 'M10 5.500C8 4 5 3.800 2.500 4.200v11c2.500-.4 5.500-.2 7.500 1.300 2-1.500 5-1.700 7.500-1.300v-11C15 3.800 12 4 10 5.500zM10 5.500v11', music: 'M7.500 15V4.500l9-1.500v10M7.500 15a2.200 2.200 0 11-4.400 0 2.200 2.200 0 014.400 0zM16.500 13a2.200 2.200 0 11-4.400 0 2.200 2.200 0 014.400 0z', film: 'M2.500 4h15v12h-15zM6 4v12M14 4v12M2.500 8H6M2.500 12H6M14 8h3.500M14 12h3.500', image: 'M2.500 4h15v12h-15zM2.500 13.500l4-4 3.500 3.500 2.500-2.500 5 4.500M13.200 7.500h.1', box: 'M10 2.500l7 3.500v8l-7 3.500L3 14V6zM3 6l7 3.500L17 6M10 9.500v8', text: 'M4 2.500h8l4 4v11H4zM7 9h6M7 12h6M7 15h4',
  check: 'M4 10.500l4 4 8-9', x: 'M5 5l10 10M15 5L5 15', back: 'M12.500 4L6.500 10l6 6', chev: 'M5.500 7.500L10 12l4.500-4.500', right: 'M7.500 5.500L12 10l-4.500 4.500', more: 'M4.500 10h.1M10 10h.1M15.500 10h.1', pause: 'M7 4v12M13 4v12', next: 'M5 4l8 6-8 6zM15 4v12', prev: 'M15 4l-8 6 8 6zM5 4v12', vol: 'M3 8v4h3l4 3.500v-11L6 8zM13 7.500a3.500 3.500 0 010 5M15 5.500a6.500 6.500 0 010 9', shield: 'M10 2.500l6.500 2.500v5c0 4-3 6.500-6.500 7.500-3.500-1-6.500-3.500-6.500-7.500V5zM7 10l2.200 2.200L13 8.200', trash: 'M3.500 5.500h13M8 5.500V3.500h4v2M5 5.500l.8 11h8.400l.8-11M8.500 8.500v5M11.500 8.500v5', ext: 'M8 4H4v12h12v-4M11 3.500h5.500V9M16.500 3.500L9 11', save: 'M3.500 3.500h10l3 3v10h-13zM6.500 3.500v4h6v-4M6.500 16.500v-5h7v5', refresh: 'M16.300 8A6.700 6.700 0 1016.700 11M16.800 3.800V8h-4.200', plus: 'M10 4v12M4 10h12', grid: 'M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z', warn: 'M10 3l8 14H2zM10 8v4M10 14.500h.1', key: 'M7 9.500a3.500 3.500 0 110 7 3.500 3.500 0 010-7zM9.500 10.500L16.500 3.500M13.500 6.500l2.500 2.500', cam: 'M2.500 6h3.500l1.500-2h5L14 6h3.500v10h-15zM10 8a3 3 0 110 6 3 3 0 010-6z', clock: 'M10 2.500a7.500 7.500 0 110 15 7.500 7.500 0 010-15zM10 5.500V10l3 2', eye: 'M1.500 10S4.500 4.500 10 4.500 18.500 10 18.500 10 15.500 15.500 10 15.500 1.500 10 1.500 10zM10 7.500a2.500 2.500 0 110 5 2.500 2.500 0 010-5z', home: 'M3 9.500l7-6 7 6M5 8v8.500h10V8',
};
const SOLID = new Set(['play', 'stop']);
export const Icon = ({ n, s = 16, fill }) => html`<svg class="ic" width=${s} height=${s} viewBox="0 0 20 20" fill=${SOLID.has(n) || fill ? 'currentColor' : 'none'} stroke="currentColor" stroke-width=${n === 'more' || n === 'dice' ? 2.6 : 1.5} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${I[n] || I.box} /></svg>`;

export function Img({ src, cls = '', alt = '', fallback = null, ...p }) {
  const [bad, setBad] = useState(null);
  if (!src || bad === src) return fallback;
  return html`<img class=${cls} src=${src} alt=${alt} loading="lazy" decoding="async" draggable=${false} onError=${() => setBad(src)} ...${p} />`;
}
export function Menu({ items, x, y }) {
  const ref = useRef(), [pos, setPos] = useState({ left: x, top: y, visibility: 'hidden' });
  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect();
    setPos({ left: Math.max(6, Math.min(x, innerWidth - r.width - 6)), top: Math.max(42, Math.min(y, innerHeight - r.height - 6)) });
    ref.current.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [x, y, items]);
  const key = e => {
    const b = [...ref.current.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { b[(i + 1) % b.length].focus(); e.preventDefault(); } if (e.key === 'ArrowUp') { b[(i - 1 + b.length) % b.length].focus(); e.preventDefault(); }
  };
  const item = it => (it === '-' ? html`<hr />` : it.head ? html`<div class="menu-head">${it.head}</div>` : html`<button role="menuitem" disabled=${it.off} class=${it.cls || ''} onClick=${() => { set({ menu: null }); it.do(); }}><span class="menu-ic">${it.ic && html`<${Icon} n=${it.ic} s=${14} />`}</span>${it.t}</button>`);
  return html`<div class="menu-veil" onMouseDown=${() => set({ menu: null })} onContextMenu=${e => { e.preventDefault(); set({ menu: null }); }}><div class="menu" role="menu" ref=${ref} style=${pos} onKeyDown=${key} onMouseDown=${e => e.stopPropagation()}>${items.filter(Boolean).map(item)}</div></div>`;
}
export function Modal({ title, children, wide, foot, onClose, cls = '' }) {
  const close = onClose || (() => set({ modal: null }));
  const ref = useRef();
  useEffect(() => { const prev = document.activeElement; ref.current.focus(); return () => prev && prev.focus && prev.focus({ preventScroll: true }); }, []);
  const trap = e => {
    if (e.key !== 'Tab') return;
    const f = [...ref.current.querySelectorAll('button:not(:disabled),input,select,textarea,a[href]')].filter(x => x.offsetParent); if (!f.length) return;
    if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === ref.current)) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { f[0].focus(); e.preventDefault(); }
  };
  return html`<div class="veil" onMouseDown=${e => e.target === e.currentTarget && close()}><div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" ref=${ref} onKeyDown=${trap}>
    <header><h2>${title}</h2><button class="icon-btn" aria-label="Close" onClick=${close}><${Icon} n="x" /></button></header>
    <div class="modal-body">${children}</div>${foot && html`<footer>${foot}</footer>`}</div></div>`;
}
export const confirm = (title, body, yes, fn, kind = 'primary', alt) => set({ modal: { type: 'confirm', title, body, yes, fn, kind, alt } });
export const Toggle = ({ on, set: s, label, note }) => html`<label class="toggle"><input type="checkbox" checked=${on} onChange=${e => s(e.target.checked)} /><i></i><span>${label}${note && html`<small>${note}</small>`}</span></label>`;


// ---- what kind of game is it? GOG uses several names for the same thing, so they are folded together here ----
const KINDS = [['Action', /^(action|hack and slash|beat 'em up|fighting)/i], ['Adventure', /^adventure/i], ['Role-playing (RPG)', /role.?playing|^rpg|\brpg\b/i], ['Strategy', /strateg|tactic|^rts$|^4x$/i], ['Simulator', /simulat|management|^building$|city.?build/i], ['Shooter', /shooter|^fps$/i], ['Point & click', /point.?(and|&|-).?click/i], ['Puzzle', /puzzle|hidden object|escape room/i], ['Platformer', /platform|metroidvania/i], ['Horror', /horror/i], ['Survival', /survival(?! horror)/i], ['Roguelike', /rogue/i], ['Stealth', /stealth/i], ['Visual novel', /visual novel|interactive fiction/i], ['Racing', /racing|driving/i], ['Sports', /sport/i], ['Arcade & pinball', /arcade|pinball/i], ['Card & board', /card|board game/i], ['Open world', /open world|sandbox/i], ['Turn-based', /turn.?based/i], ['Fantasy', /fantasy/i], ['Sci-fi', /sci.?fi|cyberpunk|space/i], ['Mystery & detective', /detective|mystery|investigation|noir/i], ['Historical', /histor/i]];
const PLAY = [['Single player', /single/i], ['Co-op', /co.?op/i], ['Multiplayer', /multi|pvp|online/i]];
const FEAT = [['Controller support', /controller|gamepad/i], ['VR', /^vr/i]];
const match = (list, words) => list.filter(([, re]) => words.some(w => re.test(w))).map(x => x[0]);
export const OS = { windows: 'Windows', osx: 'Mac', linux: 'Linux' };
export const sortOf = g => ({ kinds: match(KINDS, [g.genre, ...g.genres, ...g.tags].filter(Boolean)), plays: match(PLAY, [...g.feats, ...g.tags]), gfeats: match(FEAT, g.feats), oses: (g.os || []).map(x => OS[x]), srcs: [g.own ? 'My own GOG account' : 'The server'] });
export const FILTERS = { kind: ['Type of game', KINDS.map(x => x[0]), 'kinds'], play: ['Players', PLAY.map(x => x[0]), 'plays'], feat: ['Features', FEAT.map(x => x[0]), 'gfeats'], os: ['System', Object.values(OS), 'oses'], src: ['Comes from', ['The server', 'My own GOG account'], 'srcs'] };

// Five stars. Picking the same star again clears it.
export function Stars({ n, set: pick, size: z = 18 }) {
  const [over, setOver] = useState(0), v = over || n;
  if (!pick) return n ? html`<span class="stars" role="img" aria-label=${`${n} out of 5 stars`}>${[1, 2, 3, 4, 5].map(i => html`<span class=${i <= n ? 'on' : ''}><${Icon} n="star" s=${z} fill=${i <= n} /></span>`)}</span>` : null;
  return html`<span class="stars pick" role="group" aria-label="Your rating" onMouseLeave=${() => setOver(0)}>${[1, 2, 3, 4, 5].map(i => html`<button class=${i <= v ? 'on' : ''} aria-label=${plural(i, 'star')} aria-pressed=${i === n} onMouseEnter=${() => setOver(i)} onClick=${() => { setOver(0); pick(i === n ? 0 : i); }}><${Icon} n="star" s=${z} fill=${i <= v} /></button>`)}</span>`;
}

// ---------- keys ----------
const CODES = { PrintScreen: 'PrintScreen', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Pause: 'Pause', ScrollLock: 'ScrollLock', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
  NumpadMultiply: 'NumMult', NumpadAdd: 'NumAdd', NumpadSubtract: 'NumSub', NumpadDecimal: 'NumDec', NumpadDivide: 'NumDiv', Semicolon: ';', Equal: '=', Comma: ',', Minus: '-', Period: '.', Slash: '/', Backquote: '`', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Quote: "'" };
// The pressed keys written the way they are saved, such as Ctrl+Shift+S. Null while only Ctrl, Alt or Shift is down.
export function combo(e) {
  const c = e.code || e.key || '', l = e.key && e.key.length === 1 && /[a-z0-9]/i.test(e.key) ? e.key.toUpperCase() : null;
  const main = /^Numpad\d$/.test(c) ? 'Num' + c.slice(6) : /^F\d{1,2}$/.test(c) ? c : CODES[c] || CODES[e.key] || (/^Key[A-Z]$/.test(c) ? (l && /[A-Z]/.test(l) ? l : c.slice(3)) : /^Digit\d$/.test(c) ? c.slice(5) : l);
  return main ? [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', main].filter(Boolean).join('+') : null;
}
export const keyName = k => (k || '').split('+').map(p => ({ PrintScreen: 'Print Screen', PageUp: 'Page Up', PageDown: 'Page Down', ScrollLock: 'Scroll Lock', Left: 'Left arrow', Right: 'Right arrow', Up: 'Up arrow', Down: 'Down arrow', NumMult: 'Numpad *', NumAdd: 'Numpad +', NumSub: 'Numpad -', NumDec: 'Numpad .', NumDiv: 'Numpad /' }[p] || p.replace(/^Num(\d)$/, 'Numpad $1'))).join(' + ');

// ---------- updates ----------
const tryIt = async n => { try { return await window.uc.call(n); } catch (e) { toast(e.message, 'bad'); } };
export function UpdatePill({ u }) {
  if (!u || u.at === 'none') return null;
  if (u.at === 'loading') return html`<span class="upd" role="status"><span class="spin"></span>Updating… ${Math.round((u.p || 0) * 100)}%</span>`;
  if (u.at === 'ready') return html`<button class="upd hot" onClick=${() => tryIt('updateApply')}>Restart to finish</button>`;
  const body = html`<p>Version ${u.version} is ready.${u.size && u.at === 'found' ? ` It’s a ${size(u.size)} download.` : ''}</p>${u.notes.length > 0 && html`<h4>What’s new</h4><ul class="new">${u.notes.map(n => html`<li>${n}</li>`)}</ul>`}<p class="dim">${u.at === 'setup' ? 'This one needs the new setup file. Download it, then run it over this version.' : 'Your games, play time and settings stay as they are.'}</p>`;
  return html`<button class="upd hot" onClick=${() => confirm(`Update to ${u.version}`, body, u.at === 'setup' ? 'Open the download page' : 'Update now', () => tryIt(u.at === 'setup' ? 'updatePage' : 'updateGet'))}>Update</button>`;
}
export function UpdateRow({ u, version }) {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState('');
  const look = async () => { setBusy(true); setSaid(''); try { const r = await window.uc.call('updateCheck'); setSaid(r.at === 'none' ? 'You have the newest version.' : ''); } catch (e) { setSaid(/net::|fetch/i.test(e.message) ? 'There’s no internet right now.' : e.message); } setBusy(false); };
  return html`<div class="row upd-row"><span>Version ${version}</span>${u && u.at !== 'none' ? html`<${UpdatePill} u=${u} />` : html`<button class="btn" disabled=${busy} onClick=${look}>${busy ? 'Looking…' : 'Check for updates'}</button>`}${said && !(u && u.at !== 'none') && html`<span class="dim" role="status">${said}</span>`}<button class="btn" onClick=${() => tryIt('guide')}>Open the guide</button></div>`;
}

// ---- the folder for reinstalling without internet, the same in both programs ----
const when = t => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
const Bar = ({ b }) => html`<p role="status">${b.what}${b.total ? `, ${size(b.done)} of ${size(b.total)}` : '…'}</p><span class="jbar keepbar"><i style="width:${b.total ? Math.min(100, (b.done / b.total) * 100) : 0}%"></i></span>`;
export function KeepFound({ k }) {
  if (!k || !k.found) return null; const f = k.found;
  return html`<section class="kfound"><h3>Your saved UnderGOG is here</h3>${k.busy ? html`<${Bar} b=${k.busy} />` : html`<p>From ${when(f.at)}: ${plural(f.games, 'game')} with pictures and guides${f.wikis ? `, ${plural(f.wikis, 'whole wiki')}` : ''}, and your settings. It needs no internet.</p><p class="dim">${f.dir}</p><div class="row"><button class="btn primary" onClick=${() => call('keepBack')}>Put everything back</button><button class="btn" onClick=${() => confirm('Start fresh?', html`<p>The settings saved in that folder will be replaced by the new ones.</p>`, 'Start fresh', () => call('keepSkip'))}>Start fresh</button></div>`}</section>`;
}
export function Keep({ k, server, H = 'h3' }) {
  if (!k) return null;
  return html`<section><${H}>If you ever have to reinstall<//><p>${server ? 'One folder holds everything UnderGOG needs: both installers, every guide, picture and wiki, and your settings. With it you can reinstall with no internet.' : 'Save everything UnderGOG needs in one folder, like on a USB stick: the installers, guides, pictures, wikis, play time, ratings and notes. With it you can reinstall with no internet.'}</p>
    ${k.dir && html`<p class="sel">${k.dir}</p>`}${k.busy ? html`<${Bar} b=${k.busy} />` : k.dir && html`<p class="dim">${!k.on ? 'Turned off.' : k.at ? `Saved ${agoIn(k.at)}, ${size(k.size)}${k.setups ? `, with both installers` : ''}.` : 'It gets saved in a few minutes.'}</p>`}
    ${k.error && !k.busy && html`<p class="warn-t">${k.error}</p>`}${k.sameDrive && html`<p class="warn-t">This is on the same drive as the system. If that drive dies or gets wiped, this goes too. Another drive is safer.</p>`}
    <div class="row">${k.dir ? html`<button class="btn" disabled=${!!k.busy || !k.on} onClick=${() => call('keepNow')}>Save now</button><button class="btn" onClick=${() => call('keepOpen')}>Open folder</button><button class="btn" onClick=${() => call('keepPick')}>Keep it somewhere else…</button>` : html`<button class="btn" onClick=${() => call('keepPick')}>Pick where to save it…</button>`}<button class="btn" disabled=${!!k.busy} onClick=${() => call('keepBackFrom')}>Put back from a folder…</button></div>
    ${k.dir && html`<${Toggle} on=${k.on} set=${v => call('keepOn', v)} label="Keep this folder up to date" />`}</section>`;
}
// ---- free games UnderGOG can fetch for the library, the same list in both programs ----
// f: { at: 'here' | 'server', can, off, old, list }. run(id, 'get' | 'stop' | 'check'). show(id) opens the game's page, where there is one.
export function Free({ f, H = 'h3', server, run, show }) {
  if (!f || !f.list) return null; const stuck = !!(f.old || f.off || (f.at === 'here' && !f.can));
  return html`<section><${H}>Free games<//><p class="dim">Good games that cost nothing. UnderGOG fetches them from the people who make them and keeps them ${server ? 'on this computer, beside your GOG backup. Everyone at home installs them from here' : f.at === 'server' ? 'on your server' : 'beside your GOG backup'}, so they install with no internet, like your GOG games.</p>
    ${f.old && html`<p class="warn-t">Update UnderGOG Server first. Then it can add free games.</p>`}${f.off && html`<p class="warn-t">The server can't be reached right now. Check that UnderGOG Server is running.</p>`}${f.at === 'here' && !f.can && html`<p class="warn-t">${server ? 'Pick your GOG backup folder first.' : 'Pick where your games are first.'} Free games are kept beside them.</p>`}
    <ul class="paths act wikis free">${Object.entries(f.list).map(([id, g]) => html`<li><span><b>${g.title}</b> <small>${g.busy ? `${g.busy.what}${g.busy.total > 1 ? `, ${size(g.busy.done)} of ${size(g.busy.total)}` : '…'}` : g.added ? `in your library${g.version ? `, version ${g.version}` : ''}, ${size(g.size)}` : `free, about ${size(g.size)} to download`}</small>
      ${g.busy && html`<span class="jbar"><i style="width:${g.busy.total > 1 ? Math.min(100, (g.busy.done / g.busy.total) * 100) : 0}%"></i></span>`}<small class="blurb">${g.blurb}${g.by ? ` From ${g.by}, ${g.site}.` : ''}</small>${g.error && !g.busy && html`<small class="blurb warn-t">${g.error.replace(/([^.])$/, '$1.')}</small>`}</span>
      <div class="acts">${g.busy ? html`<button class="link" onClick=${() => run(id, 'stop')}>Stop</button>` : g.added ? html`${show && html`<button class="btn" onClick=${() => show(id)}>Show it</button>`}<button class="link" disabled=${stuck} title="Looks for a newer version now. UnderGOG also does this by itself once a day." onClick=${() => run(id, 'check')}>Check for a new version</button>` : html`<button class="btn primary" disabled=${stuck} onClick=${() => run(id, 'get')}><${Icon} n="down" s=${14} />Add to my library</button>`}</div></li>`)}</ul></section>`;
}
// Which guides still miss something, and what got in the way.
// How many games have step-by-step help saved, and which ones don't.
export const WalkLeft = ({ g }) => g && g.total > 0 && g.walk != null && html`<p><b>${g.walk} of ${g.total} games have a walkthrough</b> saved for offline.${g.nowalk && g.nowalk.length ? html` <details class="nowalk"><summary>${g.nowalk.length} ${g.nowalk.length === 1 ? 'game has' : 'games have'} none yet</summary><span class="dim">${g.nowalk.join(', ')}. UnderGOG only copies walkthroughs from wikis that let their pages be copied, and it looks again from time to time. Each of these has links to look online in its guide.</span></details>` : ''}</p>`;
export const GuidesLeft = ({ g }) => g && !g.busy && g.left && g.left.length > 0 && html`<p class="dim">Still missing a part: ${g.left.map(x => x.title).join(', ')}${g.total - g.ready > g.left.length ? ' and more' : ''}.${[...new Set(g.left.map(x => x.why).filter(Boolean).map(w => (/ERR_|fetch failed|ENOTFOUND|aborted/i.test(w) ? 'There was no internet.' : w)))].slice(0, 2).map(w => ' ' + w)} It tries again by itself.</p>`;
