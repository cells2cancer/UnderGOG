import { html, useState, useEffect, useRef, useStore, store, set, call, openGame, Icon, Img } from './lib.js';

const el = new Audio();
let vol;
const nice = n => n.split(/[\\/]/).pop().replace(/\.\w+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}\s*[-.)]*\s+/, '').trim() || n;
export const trackName = nice;
// GOG soundtracks often carry the same songs twice (MP3 and FLAC); play one copy.
function oneOfEach(list) {
  const ext = n => n.split('.').pop().toLowerCase(), kinds = new Set(list.map(f => ext(f.name)));
  if (kinds.size < 2) return list;
  for (const e of ['flac', 'wav', 'm4a', 'ogg', 'mp3']) { const l = list.filter(f => ext(f.name) === e); if (l.length >= list.length / kinds.size * 0.8 && l.length * 2 >= list.length * 0.8) return l; }
  return list;
}
export async function playAlbum(ctx, songs, at) {
  const pick = songs[at], l = oneOfEach(songs), list = l.includes(pick) || at === 0 ? l : songs;
  set({ player: { ctx, list, at: Math.max(0, list.indexOf(pick)), playing: false, loading: true } });
  await start();
}
let token = 0;
async function start() {
  const p = store.player; if (!p) return;
  const me = ++token, f = p.list[p.at];
  set({ player: { ...p, loading: true } }); el.pause();
  const r = await call('extraOpen', p.ctx.gkey, p.ctx.x.name, [f.name]);
  if (me !== token || !store.player) return;
  if (!r) return set({ player: { ...store.player, loading: false } });
  el.src = r[f.name] || Object.values(r)[0];
  try { await el.play(); } catch {}
  if (me !== token || !store.player) return;
  set({ player: { ...store.player, loading: false } });
  const nx = p.list[p.at + 1]; if (nx) window.uc.call('extraOpen', p.ctx.gkey, p.ctx.x.name, [nx.name]).catch(() => {});
}
export function jump(i) { const p = store.player; if (!p || i < 0 || i >= p.list.length) return; set({ player: { ...p, at: i } }); start(); }
const step = d => { const p = store.player; if (!p) return; if (d < 0 && el.currentTime > 4) { el.currentTime = 0; return; } jump(p.at + d); };
el.addEventListener('ended', () => { const p = store.player; if (p && p.at + 1 < p.list.length) step(1); });
for (const ev of ['play', 'pause']) el.addEventListener(ev, () => store.player && set({ player: { ...store.player, playing: !el.paused } }));
const mm = s => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

export function Player() {
  const s = useStore(), p = s.player, [t, setT] = useState([0, 0]), [open, setOpen] = useState(false);
  useEffect(() => { const f = () => setT([el.currentTime, el.duration || 0]); for (const e of ['timeupdate', 'loadedmetadata', 'emptied']) el.addEventListener(e, f); return () => { for (const e of ['timeupdate', 'loadedmetadata', 'emptied']) el.removeEventListener(e, f); }; }, []);
  useEffect(() => { if (s.settings.volume != null && vol == null) { vol = s.settings.volume; el.volume = vol; } }, [s.settings.volume]);
  if (!p) return null;
  const f = p.list[p.at];
  return html`<div class="player" role="region" aria-label="Music player">
    ${open && html`<ol class="queue">${p.list.map((x, i) => html`<li><button class=${i === p.at ? 'on' : ''} onClick=${() => jump(i)}><span>${i + 1}</span>${nice(x.name)}</button></li>`)}</ol>`}
    <button class="p-art" title="Go to game" aria-label="Go to game" onClick=${() => openGame(p.ctx.gkey)}><${Img} src=${p.ctx.art.icon || p.ctx.art.cover} fallback=${html`<${Icon} n="music" />`} /></button>
    <div class="p-name"><b>${nice(f.name)}</b><small>${p.ctx.game}, ${p.ctx.x.title}</small></div>
    <button class="icon-btn" aria-label="Previous" onClick=${() => step(-1)}><${Icon} n="prev" /></button>
    <button class="p-play" aria-label=${p.playing ? 'Pause' : 'Play'} onClick=${() => (p.playing ? el.pause() : el.play().catch(() => start()))}>${p.loading ? html`<span class="spin"></span>` : html`<${Icon} n=${p.playing ? 'pause' : 'play'} s=${15} />`}</button>
    <button class="icon-btn" aria-label="Next" disabled=${p.at + 1 >= p.list.length} onClick=${() => step(1)}><${Icon} n="next" /></button>
    <span class="p-t">${mm(t[0])}</span><input class="p-seek" type="range" aria-label="Position" min="0" max=${t[1] || 1} step="0.1" value=${t[0]} style="--p:${t[1] ? (t[0] / t[1]) * 100 : 0}%" onInput=${e => { el.currentTime = +e.target.value; }} /><span class="p-t">${mm(t[1])}</span>
    <${Icon} n="vol" s=${15} /><input class="p-vol" type="range" aria-label="Volume" min="0" max="1" step="0.02" value=${el.volume} style="--p:${el.volume * 100}%" onInput=${e => { el.volume = +e.target.value; setT([...t]); }} onChange=${() => call('set', { volume: el.volume })} />
    <button class="link" onClick=${() => setOpen(!open)}>${open ? 'Hide list' : `${p.at + 1} of ${p.list.length}`}</button>
    <button class="icon-btn" aria-label="Close player" onClick=${() => { token++; el.pause(); el.removeAttribute('src'); set({ player: null }); }}><${Icon} n="x" s=${14} /></button></div>`;
}
export const hush = () => el.pause();
