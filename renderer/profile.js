import { html, useState, useEffect, useMemo, useStore, set, call, go, openGame, size, hours, agoIn, date, plural, Icon, Img, Stars } from './lib.js';

const hrs = s => (s ? (s / 3600 >= 100 ? Math.round(s / 3600).toLocaleString() : (s / 3600).toFixed(1)) : '0');
const year = r => { if (!r) return 0; const d = new Date(typeof r === 'number' && r < 1e12 ? r * 1000 : r); return isNaN(d) ? 0 : d.getFullYear(); };

function Bars({ rows, unit }) {
  const m = Math.max(...rows.map(r => r[1]), 1);
  return html`<ul class="hbars">${rows.map(([t, n, f]) => html`<li><span>${t}</span><i><b style="width:${(n / m) * 100}%"></b></i><em>${f || n}</em></li>`)}</ul>`;
}
function Days({ days }) {
  const m = Math.max(...days.map(d => d.s), 3600);
  return html`<div class="days" role="img" aria-label="Hours played each day, last 14 days">${days.map(d => { const x = new Date(d.t); return html`<span title=${`${date(d.t)}: ${d.s ? hours(d.s) : 'nothing'}`}><i style="height:${d.s ? Math.max(6, (d.s / m) * 100) : 0}%"></i><small>${x.toLocaleDateString(undefined, { weekday: 'narrow' })}</small></span>`; })}</div>`;
}

export function Profile() {
  const s = useStore(), [p, setP] = useState(null), [most, setMost] = useState(false), [allRev, setAllRev] = useState(false);
  useEffect(() => { let on = true; call('profile').then(r => on && r && setP(r)); return () => { on = false; }; }, [s.games]);
  const v = useMemo(() => {
    if (!p) return null;
    const played = p.rows.filter(r => r.played > 0).sort((a, b) => b.played - a.played), recent = p.rows.filter(r => r.last).sort((a, b) => b.last - a.last), never = p.rows.filter(r => !r.played && !r.last);
    const gen = {}, dec = {}; p.rows.forEach(r => { ((s.games.find(x => x.key === r.key) || {}).kinds || []).forEach(g => (gen[g] = (gen[g] || 0) + 1)); const y = year(r.release); if (y > 1970) { const d = `${Math.floor(y / 10) * 10}s`; dec[d] = (dec[d] || 0) + 1; } });
    return { played, recent, never, genres: Object.entries(gen).sort((a, b) => b[1] - a[1]).slice(0, 8), decades: Object.entries(dec).sort((a, b) => a[0].localeCompare(b[0])), time: played.reduce((n, r) => n + r.played, 0), two: Object.values(p.two).reduce((a, b) => a + b, 0) };
  }, [p]);
  if (!v) return html`<div class="page"></div>`;
  const top = v.played[0], face = top || v.recent[0] || p.rows.find(r => r.fav) || p.rows.find(r => r.installed && r.art.hero) || p.rows[0], x = p.extras, favs = p.rows.filter(r => r.fav), rated = p.rows.filter(r => r.rating), revs = p.rows.filter(r => r.rating || r.review).sort((a, b) => b.ratedAt - a.ratedAt);
  const stat = (n, t, f) => html`<li>${f ? html`<button onClick=${f}><span>${t}</span><b>${n}</b></button>` : html`<div><span>${t}</span><b>${n}</b></div>`}</li>`;
  const show = k => () => { set({ filter: { ...s.filter, q: '', show: k, type: '', kind: [], play: [], feat: [], src: [], done: '' } }); go('library'); };
  const surprise = () => { const r = v.never[Math.floor(Math.random() * v.never.length)]; if (r) openGame(r.key); };
  return html`<div class="prof">
    <header class="p-head">${face && html`<${Img} cls="p-back" src=${face.art.hero} />`}<div class="p-veil"></div><span class="p-face">${face && html`<${Img} src=${face.art.icon || face.art.cover} />`}</span>
      <div class="p-who"><h1>Your profile</h1><p>${plural(p.rows.length, 'game')}, ${hrs(v.time)} hours played</p></div></header>
    <div class="cols"><div class="col-a">
      ${top && html`<section><h3>Most played game</h3><button class="fav-game" onClick=${() => openGame(top.key)}><${Img} src=${top.art.cover} fallback=${html`<span></span>`} /><span class="fg-t"><b>${top.title}</b><small>Last played ${agoIn(top.last)}</small></span><span class="fg-n"><b>${hrs(top.played)}</b><small>hours</small></span></button></section>`}
      <section><h3>Recent activity ${v.two > 0 && html`<small>${hrs(v.two)} hours in the past 2 weeks</small>`}</h3>
        ${v.recent.length ? v.recent.slice(0, 5).map(r => html`<button class="rrow" key=${r.key} onClick=${() => openGame(r.key)}><span class="act-art"><${Img} src=${r.art.wide || r.art.hero} /></span><span class="act-t"><b>${r.title}</b></span><span class="act-n">${r.played ? hours(r.played) : ''}<small>Last played ${agoIn(r.last)}</small></span></button>`) : html`<p class="dim">Play something and it shows up here, with hours and dates.</p>`}
        ${p.days.some(d => d.s) && html`<${Days} days=${p.days} />`}</section>
      ${v.played.length > 1 && html`<section><h3>Most played</h3><${Bars} rows=${v.played.slice(0, most ? 50 : 10).map(r => [html`<button onClick=${() => openGame(r.key)}>${r.title}</button>`, r.played, hours(r.played)])} />${v.played.length > 10 && html`<button class="link" onClick=${() => setMost(!most)}>${most ? 'Show fewer' : `Show all ${v.played.length}`}</button>`}</section>`}
      ${revs.length > 0 && html`<section><h3>Your reviews <small>${revs.length}</small></h3>${revs.slice(0, allRev ? 500 : 4).map(r => html`<button class="rev" key=${r.key} onClick=${() => openGame(r.key)}><span class="act-art"><${Img} src=${r.art.wide || r.art.hero} /></span><span class="act-t"><span class="rev-h"><b>${r.title}</b><${Stars} n=${r.rating} size=${13} /><small>${date(r.ratedAt)}</small></span>${r.review && html`<span class="rev-t">${r.review}</span>`}</span></button>`)}${revs.length > 4 && html`<button class="link" onClick=${() => setAllRev(!allRev)}>${allRev ? 'Show fewer' : `Show all ${revs.length}`}</button>`}</section>`}
      ${p.shots.length > 0 && html`<section><h3>Your screenshots <small>${p.shotCount}</small></h3><div class="strip">${p.shots.map((q, i) => html`<button class="shot" aria-label=${q.name} onClick=${() => set({ modal: { type: 'gallery', list: p.shots, at: i } })}><${Img} src=${q.url} /></button>`)}</div></section>`}
    </div><aside class="col-b">
      <section><ul class="pstats">${stat(p.rows.length, 'Games', show('all'))}${stat(p.rows.filter(r => r.installed).length, 'Installed', show('ready'))}${stat(v.played.length, 'Played')}${stat(v.never.length, 'Never played', () => { set({ filter: { ...s.filter, q: '', show: 'all', type: '', kind: [], play: [], feat: [], src: [], done: 'new' } }); go('library'); })}${stat(hrs(v.time), 'Hours played')}${stat(p.shotCount, 'Screenshots taken')}${stat(favs.length, 'Favorites')}${stat(rated.length, 'Games rated')}${rated.length > 0 && stat(`${(rated.reduce((n, r) => n + r.rating, 0) / rated.length).toFixed(1)} of 5`, 'Average rating')}</ul></section>
      ${v.never.length > 0 && html`<section><button class="btn" onClick=${surprise}><${Icon} n="dice" s=${15} />Pick me something new</button></section>`}
      <section><h3>Your collection</h3><ul class="pstats">${stat(size(p.backup), 'Backup size')}${stat(size(p.disk) || '0', 'Installed size')}${stat(x.docs || 0, 'Manuals & guides', () => go('extras', { type: 'docs' }))}${stat(x.audio || 0, 'Soundtracks', () => go('extras', { type: 'audio' }))}${stat(x.video || 0, 'Videos', () => go('extras', { type: 'video' }))}${stat(x.art || 0, 'Art & wallpapers', () => go('extras', { type: 'art' }))}</ul></section>
      ${v.genres.length > 0 && html`<section><h3>What you own</h3><${Bars} rows=${v.genres.map(([t, n]) => [html`<button onClick=${() => { set({ filter: { ...s.filter, q: '', show: 'all', type: '', kind: [t], play: [], feat: [], src: [], done: '' } }); go('library'); }}>${t}</button>`, n])} /></section>`}
      ${v.decades.length > 0 && html`<section><h3>Games by decade</h3><${Bars} rows=${v.decades} /></section>`}
    </aside></div></div>`;
}
