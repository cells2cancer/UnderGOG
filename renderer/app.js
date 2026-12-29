import { html, render, useState, useEffect, useRef, useMemo, useStore, store, set, call, go, back, openGame, gameOf, jobOf, size, hours, ago, date, eta, pct, plural, phase, TYPES, TYPE_ICON, Icon, Img, Menu, Toggle, toast, confirm, sortOf, FILTERS, combo, keyName, UpdatePill, UpdateRow, Keep, KeepFound, GuidesLeft, WalkLeft, Free } from './lib.js';
import { GamePage, gameMenu, play, install, ExtraRow, newCollection } from './game.js';
import { Modals } from './modals.js';
import { Profile } from './profile.js';
import { Player } from './player.js';

const sorters = {
  title: (a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }), last: (a, b) => b.last - a.last || sorters.title(a, b), played: (a, b) => b.played - a.played || sorters.title(a, b),
  added: (a, b) => b.added - a.added || sorters.title(a, b), size: (a, b) => (b.isize || b.size) - (a.isize || a.size), release: (a, b) => time(b.release) - time(a.release), score: (a, b) => (b.score || 0) - (a.score || 0) || sorters.title(a, b),
  series: (a, b) => ((a.series || [])[0] || '~~').localeCompare((b.series || [])[0] || '~~') || time(a.release) - time(b.release),
  rating: (a, b) => b.rating - a.rating || sorters.title(a, b),
  kind: (a, b) => (a.kinds[0] || 'zz').localeCompare(b.kinds[0] || 'zz') || sorters.title(a, b), dev: (a, b) => (a.dev || 'zz').localeCompare(b.dev || 'zz') || sorters.title(a, b),
};
const SORT = { title: 'Alphabetical', last: 'Last played', played: 'Play time', added: 'Recently backed up', release: 'Release date', kind: 'Type of game', dev: 'Developer', series: 'Series', rating: 'My rating', size: 'Size', score: 'Critic score' };
const time = r => { if (!r) return 0; const d = new Date(typeof r === 'number' && r < 1e12 ? r * 1000 : r); return isNaN(d) ? 0 : d.getTime(); };
const words = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// On Linux the library opens with the games that have a Linux version. Until any are known, everything shows.
const isLinux = g => g.oses.includes('Linux'), firstLinux = f => !!store.linux && f.os.length === 1 && f.os[0] === 'Linux';
const system = v => set({ filter: { ...store.filter, os: v } });
function visible(s, ignoreQ) {
  const f = s.filter, { q, show, type } = f, w = ignoreQ ? [] : words(q).split(/\s+/).filter(Boolean), none = firstLinux(f) && !s.games.some(isLinux);
  return s.games.filter(g => {
    if (show === 'hidden') { if (!g.hidden) return false; } else if (g.hidden) return false;
    if (show === 'missing' ? g.backedUp || g.installed : !g.backedUp && !g.installed && s.settings.hideMissing) return false;
    if (show === 'ready' && !g.installed) return false;
    if (show === 'not' && g.installed) return false;
    if (type && !g.extras[type]) return false;
    if (f.done === 'rated' && !g.rating) return false;
    if (f.done === 'new' ? g.played || g.last : f.done === 'played' && !g.played && !g.last) return false;
    for (const k in FILTERS) if (f[k].length && !(k === 'os' && none) && !f[k].some(x => g[FILTERS[k][2]].includes(x))) return false;
    return w.every(x => g.hay.includes(x));
  });
}

// ---------- frame ----------
function Top() {
  const s = useStore(), busy = s.jobs.filter(j => ['active', 'queued', 'paused'].includes(j.state)), a = busy.find(j => j.state === 'active'), p = s.page.name === 'game' ? 'library' : s.page.name;
  const tab = (n, t, x) => html`<button class=${p === n ? 'on' : ''} aria-current=${p === n ? 'page' : undefined} onClick=${() => go(n)}>${t}${x}</button>`;
  return html`<header class="top"><button class="icon-btn" aria-label="Back" disabled=${!s.history.length} onClick=${back}><${Icon} n="back" s=${15} /></button><span class="brand"><${Img} src="logo.png" />UnderGOG</span>
    <nav>${tab('library', 'Library')}${tab('profile', 'Profile')}${tab('extras', 'Extras')}${tab('downloads', 'Downloads', busy.length > 0 && html`<i class="pip">${busy.length}</i>`)}${tab('settings', 'Settings')}</nav><span class="drag"></span>
    ${s.scan && s.scan.busy && html`<span class="scan"><span class="spin"></span>${s.scan.text}</span>`}
    ${!(s.scan && s.scan.busy) && s.pics && s.pics.busy && html`<span class="scan" title="Screenshots and pictures are being saved on this computer"><span class="spin"></span>Saving for offline… ${Math.floor((s.pics.have / s.pics.total) * 100)}%</span>`}
    ${a && html`<button class="mini" onClick=${() => go('downloads')}><span>${a.title}</span><i><b style="width:${pct(a)}%"></b></i></button>`}
    ${s.offline.length > 0 && html`<button class="off-pill" onClick=${() => { call('rescan'); }}><${Icon} n="warn" s=${13} />${s.offline.includes('server') ? 'Server' : s.settings.mode === 'server' ? 'Your own folder' : 'Backup'} offline. Try again</button>`}<${UpdatePill} u=${s.update} /></header>`;
}

function Side() {
  const s = useStore(), f = s.filter, list = useMemo(() => visible(s).sort(sorters.title), [s.games, f, s.settings.hideMissing]), [shut, setShut] = useState({});
  const groups = [];
  const fav = list.filter(g => g.fav); if (fav.length) groups.push(['Favorites', fav]);
  for (const c of s.collections) { const l = list.filter(g => g.cols.includes(c)); if (l.length || !f.q) groups.push([c, l, true]); }
  const rest = list.filter(g => !g.fav && !g.cols.length); groups.push([groups.length ? 'Uncategorized' : 'All games', rest]);
  const setF = p => set({ filter: { ...f, ...p } });
  const colMenu = (e, c) => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items: [{ t: 'Delete collection', ic: 'trash', do: () => confirm(`Delete “${c}”?`, html`<p>The games stay in your library.</p>`, 'Delete', () => call('collections', 'remove', c), 'danger') }] } }); };
  return html`<aside class="side"><div class="side-top"><div class="seg" role="group" aria-label="Show">${[['all', 'All'], ['ready', 'Installed'], ['not', 'Not installed']].map(([k, t]) => html`<button aria-pressed=${f.show === k} class=${f.show === k ? 'on' : ''} onClick=${() => setF({ show: k })}>${t}</button>`)}</div>
    <div class="find"><${Icon} n="search" s=${14} /><input id="q" type="search" placeholder="Search your games" aria-label="Search your games" value=${f.q} onInput=${e => setF({ q: e.target.value })} onKeyDown=${e => { if (e.key === 'Enter' && list[0]) openGame(list[0].key); if (e.key === 'Escape') setF({ q: '' }); }} /><button class="icon-btn ${picked(f).length ? 'lit' : ''}" title="Filter by type, players and more" aria-label="Filter" aria-pressed=${s.panel} onClick=${() => { const on = s.page.name === 'library' && s.panel; if (s.page.name !== 'library') go('library'); set({ panel: !on }); }}><${Icon} n="funnel" s=${14} /></button></div></div>
    <div class="tree">${groups.map(([t, l, col]) => html`<div class="grp" key=${t}><button class="grp-h" aria-expanded=${!shut[t]} onClick=${() => setShut({ ...shut, [t]: !shut[t] })} onContextMenu=${col ? e => colMenu(e, t) : undefined}><span class="turn ${shut[t] ? 'in' : ''}"><${Icon} n="chev" s=${11} /></span>${t}<small>${l.length}</small></button>
      ${!shut[t] && l.map(g => { const j = jobOf(g.key), busy = j && j.lane === 'install'; return html`<button key=${g.key} class="gi ${g.installed ? 'in' : ''} ${g.running ? 'run' : ''} ${busy ? 'busy' : ''} ${s.page.key === g.key ? 'on' : ''}" onClick=${() => openGame(g.key)} onDblClick=${() => (g.installed ? play(g.key) : g.backedUp && !busy && !g.offline && install(g.key))} onContextMenu=${e => gameMenu(e, g)}><${Img} src=${g.art.icon} fallback=${html`<span class="noicon">${g.title[0]}</span>`} /><span>${g.title}</span>${g.running ? html`<small>Running</small>` : busy ? html`<small>${j.state === 'error' ? '!' : j.state === 'queued' ? 'Queued' : pct(j) + '%'}</small>` : g.update ? html`<small>Update</small>` : null}</button>`; })}</div>`)}
      ${!list.length && s.ready && html`<p class="dim pad">${f.q ? `Nothing matches “${f.q}”.` : 'No games to show here.'}</p>`}${firstLinux(f) && s.ready && s.games.some(isLinux) && html`<p class="dim pad">${plural(visible({ ...s, filter: { ...f, os: [] } }).length - list.length, 'more game')} for Windows. <button class="link" onClick=${() => system([])}>Show them too</button></p>`}</div>
    <div class="side-foot"><button class="link" onClick=${() => newCollection()}><${Icon} n="plus" s=${12} />New collection</button></div></aside>`;
}

export function Cover({ g }) {
  const j = jobOf(g.key), busy = j && j.lane === 'install';
  const face = html`<span class="face"><${Img} src=${g.art.wide || g.art.hero} /><b>${g.title}</b></span>`;
  return html`<div class="cover ${g.installed ? 'in' : ''}" onContextMenu=${e => gameMenu(e, g)}><button class="cv" title=${g.title} onClick=${() => openGame(g.key)}><${Img} src=${g.art.cover} alt=${g.title} fallback=${face} />${busy && html`<span class="cvbar"><i style="width:${pct(j)}%"></i></span>`}${g.running && html`<span class="tag">Running</span>`}${g.update && !busy && html`<span class="tag">Update ready</span>`}</button>
    ${!busy && !g.running && (g.installed || (g.backedUp && !g.offline)) && html`<button class="cvgo ${g.installed ? 'go' : 'get'}" title=${g.installed ? 'Play' : 'Install'} aria-label=${`${g.installed ? 'Play' : 'Install'} ${g.title}`} onClick=${() => (g.installed ? play(g.key) : install(g.key))}><${Icon} n=${g.installed ? 'play' : 'down'} s=${14} /></button>`}</div>`;
}

const EMPTY = { type: '', kind: [], play: [], feat: [], os: [], src: [], done: '' };
const SHOWN = { hidden: 'Hidden games', missing: 'Not backed up yet' }, DONE = { new: 'Never played', played: 'Already played', rated: 'Rated by me' };
// Every filter that is on right now, with a way to take just that one off.
function picked(f) {
  const l = []; for (const k in FILTERS) if (!(k === 'os' && firstLinux(f))) for (const x of f[k]) l.push([x, { [k]: f[k].filter(y => y !== x) }]);
  if (f.done) l.push([DONE[f.done], { done: '' }]); if (f.type) l.push([`With ${TYPES[f.type].toLowerCase()}`, { type: '' }]); if (SHOWN[f.show]) l.push([SHOWN[f.show], { show: 'all' }]);
  return l;
}
function linuxNote(s) {
  const l = s.games.filter(g => isLinux(g) && g.backedUp), n = l.filter(g => g.lin).length;
  return n === l.length ? 'Your backup has the Linux version of all of these.' : `GOG sells a Linux version of these. Your backup has ${n || 'none'} of them${s.settings.mode === 'server' ? ', and UnderGOG Server can add the rest' : ''}.`;
}
function FilterPanel() {
  const s = useStore(), f = s.filter, put = p => set({ filter: { ...f, ...p } });
  // Counts answer "how many would I see", given everything picked in the other rows.
  const count = (row, test) => visible({ ...s, filter: { ...f, [row]: Array.isArray(f[row]) ? [] : '' } }).filter(test).length;
  const opt = (t, on, n, fn) => (n || on) && html`<button class="opt ${on ? 'on' : ''}" aria-pressed=${on} onClick=${fn}>${on && html`<${Icon} n="check" s=${11} />`}${t}<small>${n}</small></button>`;
  const line = (t, l) => { const x = l.filter(Boolean); return x.length > 0 && html`<div class="f-row"><h4>${t}</h4><div>${x}</div></div>`; };
  return html`<div class="f-panel">${Object.entries(FILTERS).filter(([k]) => k !== 'src' || store.games.some(g => g.own)).map(([k, [t, names, at]]) => line(t, names.map(n => opt(n, f[k].includes(n), count(k, g => g[at].includes(n)), () => put({ [k]: f[k].includes(n) ? f[k].filter(y => y !== n) : [...f[k], n] })))))}
    ${f.os.includes('Linux') ? html`<p class="f-note">${linuxNote(s)}</p>` : f.os.includes('Mac') && html`<p class="f-note">GOG sells a Mac version of these. The installers in your backup are for Windows.</p>`}
    ${line('Yours', [opt(DONE.new, f.done === 'new', count('done', g => !g.played && !g.last), () => put({ done: f.done === 'new' ? '' : 'new' })), opt(DONE.played, f.done === 'played', count('done', g => g.played || g.last), () => put({ done: f.done === 'played' ? '' : 'played' })), opt(DONE.rated, f.done === 'rated', count('done', g => g.rating), () => put({ done: f.done === 'rated' ? '' : 'rated' }))])}
    ${line('Comes with', Object.entries(TYPES).map(([k, t]) => opt(t, f.type === k, count('type', g => g.extras[k]), () => put({ type: f.type === k ? '' : k }))))}
    ${line('Also show', [opt(SHOWN.hidden, f.show === 'hidden', s.games.filter(g => g.hidden).length, () => put({ show: f.show === 'hidden' ? 'all' : 'hidden' })), opt(SHOWN.missing, f.show === 'missing', s.games.filter(g => !g.backedUp && !g.installed).length, () => put({ show: f.show === 'missing' ? 'all' : 'missing' }))])}</div>`;
}

function Home() {
  const s = useStore(), f = s.filter, all = useMemo(() => visible(s), [s.games, f, s.settings.hideMissing]), sort = s.settings.sort || 'title', cs = s.settings.coverSize || 148, t = useRef();
  const rev = !!s.settings.sortRev, on = picked(f), shown = useMemo(() => { const l = all.slice().sort(sorters[sort] || sorters.title); return rev ? l.reverse() : l; }, [all, sort, rev]);
  const plain = !f.q && f.show === 'all' && !on.length && !s.panel, recent = s.games.filter(g => g.last && !g.hidden).sort(sorters.last).slice(0, 12), hero = recent[0];
  const inst = s.games.filter(g => g.installed).length, size_ = v => { set({ settings: { ...s.settings, coverSize: v } }); clearTimeout(t.current); t.current = setTimeout(() => call('set', { coverSize: v }), 400); };
  if (s.ready && !s.games.some(g => g.backedUp || g.installed)) return html`<${Empty} />`;
  return html`<div class="home" style="--cv:${cs}px">
    ${!s.settings.mode && s.games.length > 0 && html`<${KeepFound} k=${s.keep} />`}${s.ready && !s.settings.mode && html`<div class="note in"><span>These are the games on this computer. To install more, connect to a server or pick your GOG folder.</span><button class="btn primary" onClick=${connect}>Connect to a server…</button><button class="btn" onClick=${pickRoot}>Use a folder…</button></div>`}
    ${plain && hero && html`<section><h2>Recently played</h2><div class="recent"><button class="last" onClick=${() => openGame(hero.key)} onContextMenu=${e => gameMenu(e, hero)}><${Img} src=${hero.art.hero || hero.art.wide} /><span><b>${hero.title}</b><small>${ago(hero.last)}, ${hours(hero.played)}</small></span></button>${recent.slice(1).map(g => html`<${Cover} key=${g.key} g=${g} />`)}</div></section>`}
    <section><div class="bar-h"><h2>${f.q ? 'Search results' : { all: 'All games', ready: 'Installed', not: 'Not installed', hidden: 'Hidden', missing: 'Owned, not backed up yet' }[f.show]}</h2><small>${plural(shown.length, 'game')}${plain ? `, ${inst} installed` : ''}</small>${on.map(([t, off]) => html`<button class="chip" key=${t} title="Remove this filter" onClick=${() => set({ filter: { ...f, ...off } })}>${t}<${Icon} n="x" s=${11} /></button>`)}${on.length > 0 && html`<button class="link" onClick=${() => set({ filter: { ...f, ...EMPTY, os: firstLinux(f) ? f.os : [], show: SHOWN[f.show] ? 'all' : f.show } })}>Clear</button>`}${s.linux && s.games.some(isLinux) && html`<div class="seg sys" role="group" aria-label="Which games"><button aria-pressed=${firstLinux(f)} class=${firstLinux(f) ? 'on' : ''} onClick=${() => system(['Linux'])}>Linux games</button><button aria-pressed=${!f.os.length} class=${!f.os.length ? 'on' : ''} onClick=${() => system([])}>Windows games too</button></div>`}<span class="grow"></span>
      <button class="btn ${s.panel ? 'lit' : ''}" aria-expanded=${s.panel} onClick=${() => set({ panel: !s.panel })}><${Icon} n="funnel" s=${13} />Filter</button><label class="inl">Sort by<select value=${sort} onChange=${e => call('set', { sort: e.target.value })}>${Object.entries(SORT).map(([k, v]) => html`<option value=${k} selected=${sort === k}>${v}</option>`)}</select></label><button class="icon-btn ${rev ? 'lit' : ''}" title="Reverse the order" aria-label="Reverse the order" aria-pressed=${rev} onClick=${() => call('set', { sortRev: !rev })}><${Icon} n="flip" s=${15} /></button><input type="range" aria-label="Cover size" title="Cover size" min="100" max="230" value=${cs} style="--p:${(cs - 100) / 1.3}%" onInput=${e => size_(+e.target.value)} /></div>
      ${s.panel && html`<${FilterPanel} />`}
      <div class="grid">${shown.map(g => html`<${Cover} key=${g.key} g=${g} />`)}</div>${!shown.length && s.ready && html`<p class="dim">${f.q ? `Nothing matches “${f.q}”.` : 'Nothing here right now.'}</p>`}</section></div>`;
}
const connect = () => set({ modal: { type: 'connect' } });
const pickRoot = async () => { const d = await call('pickFolder', 'Pick your GOG backup folder'); if (d) call('set', { roots: [d], mode: 'folder' }); };
function Empty() {
  const s = useStore(), c = s.settings;
  if (s.scan && s.scan.busy) return html`<div class="empty"><span class="spin big"></span><h2>${s.scan.text}</h2><p class="dim">${c.mode === 'server' ? 'Getting the list from your server.' : 'The first look takes a minute or two. After that it opens right away.'}</p></div>`;
  if (!c.mode) return html`<div class="empty"><img src="logo.png" width="56" height="56" alt="" /><${KeepFound} k=${s.keep} /><h2>Where are your games?</h2><div class="two"><button onClick=${connect}><b>Connect to a server</b><span>The games are on another computer at home that runs UnderGOG Server.</span></button><button onClick=${pickRoot}><b>Use a folder</b><span>The GOG backup is on this computer, or on a drive it can open.</span></button></div></div>`;
  const srv = c.mode === 'server';
  return html`<div class="empty"><h2>${s.offline.length ? (srv ? 'Your server can’t be reached' : 'Your backup can’t be reached') : 'No games found yet'}</h2><p class="dim">${s.warnings[0] || (s.offline.length ? (srv ? `Check that UnderGOG Server is running on ${c.server ? c.server.name : 'the other computer'}, then try again.` : `Looked for ${s.offline[0]}. Check that the other computer is on, then try again.`) : srv ? 'The server may still be reading its backup.' : 'Show UnderGOG where your GOG backup lives.')}</p><div class="row"><button class="btn primary" onClick=${() => call('rescan')}>Try again</button><button class="btn" onClick=${connect}>Connect to a server…</button><button class="btn" onClick=${pickRoot}>Use a folder…</button></div></div>`;
}

// ---------- downloads ----------
function Graph({ h }) {
  if (!h || h.length < 3) return html`<div class="graph"></div>`;
  const m = Math.max(...h, 1), n = 90, pts = h.map((v, i) => `${((n - h.length + i) / (n - 1)) * 100},${38 - (v / m) * 34}`);
  return html`<div class="graph"><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polygon points=${`${((n - h.length) / (n - 1)) * 100},40 ${pts.join(' ')} 100,40`} /><polyline points=${pts.join(' ')} vector-effect="non-scaling-stroke" /></svg></div>`;
}
const JOB = { install: 'Install', fetch: 'Installer files', uninstall: 'Uninstall', verify: 'Verify', checkbackup: 'Backup check' };
function JobRow({ j }) {
  const g = gameOf(j.key), s = useStore(), act = j.state === 'active', can = act && (j.phase === 'copy' || (j.lane === 'check' && j.phase === 'check')), r = j.result;
  const problems = j.type === 'verify' && r ? r.missing.length + r.changed.length : j.type === 'checkbackup' && r ? r.bad.length + r.gone.length : 0;
  const text = act && j.note ? j.note : j.state === 'done' ? (j.type === 'verify' ? (problems ? `${plural(problems, 'file')} need repair` : `All ${r.files} files are fine`) : j.type === 'checkbackup' ? (problems ? `${plural(problems, 'file')} with a problem` : `All ${r.files} files are good`) : j.type === 'uninstall' ? 'Removed' : j.type === 'fetch' ? `Downloaded to ${j.dir}` : 'Ready to play') : j.state === 'error' ? j.error : phase(j);
  return html`<div class="job ${j.state} ${act ? 'live' : ''}"><button class="j-art" aria-label=${j.title} onClick=${() => g && openGame(g.key)}><${Img} src=${g && (g.art.wide || g.art.hero)} fallback=${html`<${Icon} n="shield" s=${20} />`} /></button>
    <div class="j-main"><b>${j.title}</b><small>${j.label || JOB[j.type]}${j.state === 'done' ? `, ${ago(j.finished)}` : ''}</small><p class=${j.state === 'error' ? 'bad-t' : problems ? 'warn-t' : ''}>${text}${act && j.phase === 'copy' ? `, ${size(j.done)} of ${size(j.total)}${eta(j) ? `, ${eta(j)}` : ''}` : ''}${act && !j.note && j.phase === 'install' ? `, about ${pct(j)}%. This part can take a while.` : ''}${act && j.phase === 'check' && j.total ? `, ${pct(j)}%` : ''}</p>
      ${['active', 'paused'].includes(j.state) && j.total > 0 && html`<span class="jbar ${j.phase}"><i style="width:${pct(j)}%"></i></span>`}
      ${j.type === 'checkbackup' && problems > 0 && html`<details><summary>Show files</summary><ul class="paths">${[...r.bad, ...r.gone.map(x => x + ' (missing)')].map(x => html`<li>${x}</li>`)}</ul></details>`}</div>
    ${act && j.phase === 'copy' && html`<div class="j-speed"><b>${size(j.speed)}/s</b><${Graph} h=${j.hist} /></div>`}
    <div class="j-act">${j.state === 'error' && html`<button class="btn primary" onClick=${() => call('job', 'retry', j.id)}>Retry</button>${j.hint === 'manual' && html`<button class="btn" onClick=${() => call('job', 'retry', j.id, true)}>Run the installer window</button>`}`}
      ${j.state === 'done' && j.type === 'verify' && problems > 0 && html`<button class="btn" onClick=${() => call('repair', j.key)}>Repair</button>`}
      ${j.state === 'done' && j.type === 'install' && g && g.installed && !g.running && html`<button class="btn go" onClick=${() => play(j.key)}>Play</button>`}
      ${j.state === 'done' && j.type === 'fetch' && html`<button class="btn" onClick=${() => call('openFetched', j.id)}>Open folder</button>`}
      ${can && html`<button class="icon-btn" title="Pause" aria-label="Pause" onClick=${() => call('job', 'pause', j.id)}><${Icon} n="pause" /></button>`}
      ${j.state === 'paused' && html`<button class="icon-btn" title="Resume" aria-label="Resume" onClick=${() => call('job', 'resume', j.id)}><${Icon} n="play" /></button>`}
      ${j.state === 'queued' && s.jobs.filter(x => x.state === 'queued').indexOf(j) > 0 && html`<button class="btn" onClick=${() => call('job', 'top', j.id)}>Do next</button>`}
      ${(can || ['paused', 'queued', 'error'].includes(j.state)) && html`<button class="icon-btn" title="Cancel" aria-label="Cancel" onClick=${() => call('job', 'cancel', j.id)}><${Icon} n="x" /></button>`}</div></div>`;
}
function Downloads() {
  const j = useStore().jobs, live = j.filter(x => x.state === 'active'), wait = j.filter(x => ['queued', 'paused'].includes(x.state)), err = j.filter(x => x.state === 'error'), done = j.filter(x => x.state === 'done').sort((a, b) => b.finished - a.finished);
  const sec = (t, l, x) => l.length > 0 && html`<section><h2>${t} ${x}</h2>${l.map(y => html`<${JobRow} key=${y.id} j=${y} />`)}</section>`;
  return html`<div class="page">${!j.length && html`<div class="empty"><h2>Nothing downloading</h2><p class="dim">Press Install on any game and it copies over here.</p></div>`}${sec('Needs your attention', err)}${sec('Happening now', live)}${sec('Up next', wait)}${sec('Finished', done, html`<button class="link" onClick=${() => call('job', 'clearDone')}>Clear</button>`)}</div>`;
}

// ---------- extras across the whole library ----------
function Extras() {
  const s = useStore(), [all, setAll] = useState(null), [t, setT] = useState(s.page.type || 'audio'), [q, setQ] = useState('');
  useEffect(() => { call('allExtras').then(r => r && setAll(r)); }, [s.games.length]);
  if (!all) return html`<div class="page"></div>`;
  const w = words(q).split(/\s+/).filter(Boolean), hit = all.filter(x => w.every(y => words(x.game + ' ' + x.title).includes(y))), l = hit.filter(x => x.type === t), by = [];
  for (const x of l.sort((a, b) => a.game.localeCompare(b.game) || a.title.localeCompare(b.title))) { const p = by[by.length - 1]; if (p && p.key === x.key) p.l.push(x); else by.push({ key: x.key, game: x.game, art: x.art, l: [x] }); }
  return html`<div class="page"><div class="bar-h"><div class="tabs" role="tablist">${Object.entries(TYPES).map(([k, n]) => html`<button role="tab" aria-selected=${t === k} class=${t === k ? 'on' : ''} onClick=${() => setT(k)}><${Icon} n=${TYPE_ICON[k]} s=${14} />${n}<small>${hit.filter(x => x.type === k).length}</small></button>`)}</div><span class="grow"></span><div class="find"><${Icon} n="search" s=${14} /><input type="search" placeholder="Search extras" aria-label="Search extras" value=${q} onInput=${e => setQ(e.target.value)} /></div></div>
    ${by.length ? html`<div class="xwall">${by.map(g => html`<article key=${g.key}><button class="xcover" aria-label=${g.game} onClick=${() => openGame(g.key)}><${Img} src=${g.art.cover} fallback=${html`<span class="face"><${Img} src=${g.art.wide || g.art.hero} /></span>`} /></button><div><h3>${g.game}</h3>${g.l.map(x => html`<${ExtraRow} key=${x.key + x.name} gkey=${x.key} game=${x.game} x=${x} art=${x.art} />`)}</div></article>`)}</div>` : html`<p class="dim">${q ? `Nothing matches “${q}”.` : 'None in your backup.'}</p>`}</div>`;
}

// ---------- settings ----------
const KEYS = [['shot', 'Take a screenshot', 'While playing a game you started from UnderGOG', 'F12'], ['show', 'Show UnderGOG', 'While playing, to bring this window up', ''], ['search', 'Search your games', 'In this window', 'Ctrl+F'], ['back', 'Go back', 'In this window', 'Alt+Left']];
function Keys({ keys }) {
  const [on, setOn] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    if (!on) return;
    window.__rec = true; call('holdKeys', true);
    const put = async e => {
      if (e.type === 'keyup' && e.key !== 'PrintScreen') return;
      e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
      if (e.key === 'Escape') { setOn(null); return; }
      const k = combo(e); if (!k) return;
      try { await window.uc.call('setKey', on, k); setErr(''); setOn(null); } catch (x) { setErr(x.message); }
    };
    addEventListener('keydown', put, true); addEventListener('keyup', put, true);
    return () => { window.__rec = false; removeEventListener('keydown', put, true); removeEventListener('keyup', put, true); setTimeout(() => call('holdKeys', false), 400); };
  }, [on]);
  const start = n => { setErr(''); setOn(on === n ? null : n); }, put = (n, k) => { setOn(null); setErr(''); window.uc.call('setKey', n, k).catch(x => toast(x.message, 'bad')); };
  return html`<ul class="keys">${KEYS.map(([n, t, d, def]) => html`<li key=${n}><span><b>${t}</b><small>${d}</small>${on === n && err && html`<small class="bad-t" role="alert">${err}</small>`}</span>
    <button class="btn key ${on === n ? 'rec' : ''}" aria-label=${`${t}: ${keys[n] || 'no key'}. Change`} onClick=${() => start(n)} onBlur=${() => on === n && setOn(null)}>${on === n ? 'Press a key…' : keyName(keys[n]) || 'No key'}</button>
    <span class="key-do">${keys[n] !== def && def && html`<button class="link" onClick=${() => put(n, def)}>Use ${keyName(def)}</button>`}${keys[n] && html`<button class="link" onClick=${() => put(n, '')}>Turn off</button>`}</span></li>`)}</ul><p class="dim small">Click a key, then press the new one. You can hold Ctrl, Alt or Shift with it. Esc cancels.</p>`;
}
// Free games. With a server the list comes from there, so it is asked for while this page is open.
function FreeBox() {
  const s = useStore(), [f, setF] = useState(null), [n, setN] = useState(0), c = s.settings;
  useEffect(() => {
    let on = true, t; const load = async () => { const r = await window.uc.call('free').catch(() => null); if (!on) return; if (r) setF(r); t = setTimeout(load, r && Object.values(r.list).some(x => x.busy) ? 1200 : 6000); };
    load(); return () => { on = false; clearTimeout(t); };
  }, [c.mode, c.server && c.server.id, (c.roots || [])[0], n]);
  const run = async (id, what) => { const r = await call('freeGet', id, what); if (what === 'check' && r !== undefined) toast('Looking for a newer version.'); setN(x => x + 1); setTimeout(() => setN(x => x + 1), 900); };
  const show = id => { const g = s.games.find(x => x.free === id); if (g) openGame(g.key); else toast('It shows up in your library in a moment.'); };
  return html`<${Free} f=${f} H="h2" run=${run} show=${show} />`;
}
function Settings() {
  const s = useStore(), c = s.settings, sv = p => call('set', p), [sp, setSp] = useState({}), [cache, setCache] = useState(null);
  useEffect(() => { (c.libraries || []).forEach(d => call('freeSpace', d).then(r => r && setSp(x => ({ ...x, [d]: r })))); }, [JSON.stringify(c.libraries)]);
  useEffect(() => { call('cacheSize').then(setCache); }, []);
  const folder = async (t, f) => { const d = await call('pickFolder', t); if (d) f(d); };
  const rows = (l, k, extra) => html`<ul class="paths act">${l.map(d => html`<li><span>${d}${extra && extra(d)}</span><button class="icon-btn" aria-label=${`Remove ${d}`} disabled=${l.length < 2} onClick=${() => sv({ [k]: l.filter(x => x !== d) })}><${Icon} n="x" s=${13} /></button></li>`)}</ul>`;
  return html`<div class="page settings">
    <section><h2>Where your games are</h2><div class="pick2" role="radiogroup" aria-label="Where your games are"><label class=${c.mode === 'server' ? 'on' : ''}><input type="radio" name="mode" checked=${c.mode === 'server'} onChange=${e => { if (c.server) sv({ mode: 'server' }); else { e.target.checked = false; connect(); } }} /><span><b>On a server</b><small>Another computer at home runs UnderGOG Server</small></span></label><label class=${c.mode === 'folder' ? 'on' : ''}><input type="radio" name="mode" checked=${c.mode === 'folder'} onChange=${e => { if (c.roots.length) sv({ mode: 'folder' }); else { e.target.checked = false; pickRoot(); } }} /><span><b>In a folder</b><small>On this computer, or a drive it can open</small></span></label></div>
      ${c.mode === 'server' && c.server && html`<ul class="paths act"><li><span><b>${c.server.name}</b> <small>${s.offline.includes('server') ? html`<b class="warn-t">can't be reached</b>` : 'connected'}, ${c.server.url.replace(/^http:\/\//, '')}</small></span></li></ul><div class="row"><button class="btn" onClick=${() => call('rescan')}><${Icon} n="refresh" s=${14} />Look for new games</button><button class="btn" onClick=${connect}>Connect to a different server…</button><button class="btn" onClick=${() => confirm(`Disconnect from ${c.server.name}?`, html`<p>Games you've installed stay in your library and keep working. Your play time, ratings and reviews are kept. You can connect again any time with the code.</p>`, 'Disconnect', () => call('forgetServer'))}>Disconnect</button></div>
        <h3 class="own-h">Your own GOG games too</h3><p class="dim">Have your own GOG account? Back it up with gogrepoc on this computer, then add that folder. Your games show up next to the server's. Only you see them.</p>${c.mine.length > 0 && html`<ul class="paths act">${c.mine.map(d => html`<li><span>${d}${s.offline.includes(d) ? html` <b class="warn-t">can't be reached</b>` : html` <small>${plural(s.games.filter(g => g.own).length, 'game')}</small>`}</span><button class="icon-btn" aria-label=${`Remove ${d}`} onClick=${() => sv({ mine: c.mine.filter(x => x !== d) })}><${Icon} n="x" s=${13} /></button></li>`)}</ul>`}<div class="row"><button class="btn" onClick=${() => folder('Pick the folder with your own GOG games', d => sv({ mine: [...new Set([...c.mine, d])] }))}>Add my own GOG folder…</button></div>`}
      ${c.mode !== 'server' && html`${rows(c.roots, 'roots', d => s.offline.includes(d) && html` <b class="warn-t">can't be reached</b>`)}<div class="row"><button class="btn" onClick=${() => folder('Pick a GOG backup folder', d => sv({ roots: [...new Set([...c.roots, d])], mode: 'folder' }))}>Add folder…</button>${c.roots.length > 0 && html`<button class="btn" disabled=${s.scan && s.scan.busy && !s.scan.quiet} onClick=${() => call('rescan')}><${Icon} n="refresh" s=${14} />Look for new games</button><button class="btn" onClick=${() => confirm('Check the whole backup?', html`<p>This reads every file in your backup over the network and compares it with GOG's checksums. It can take many hours. You can pause it.</p>`, 'Start', () => { call('checkBackup', '*'); go('downloads'); })}><${Icon} n="shield" s=${14} />Check every backup file</button>`}</div>`}
      ${s.warnings.map(w => html`<p class="warn-t">${w}</p>`)}<${Toggle} on=${!c.hideMissing} set=${v => sv({ hideMissing: !v })} label="Also list games I own that aren't backed up yet" /></section>
    <${FreeBox} />
    <section><h2>Where games install</h2>${s.linux && html`<p class=${s.linux.wine ? 'dim' : 'warn-t'}>${s.linux.wine ? 'Windows games run through Wine, in a place of their own.' : html`Windows games need Wine to run on Linux. ${s.linux.how ? html`Open a terminal and run: <span class="sel">${s.linux.how}</span>` : 'Install “wine” with your software manager.'}`} <button class="link" onClick=${() => call('linuxHelp')}>How Windows games work on Linux</button></p>`}${rows(c.libraries, 'libraries', d => sp[d] && html` <small>${sp[d].free == null ? 'drive not found' : size(sp[d].free) + ' free'}</small>`)}<div class="row"><button class="btn" onClick=${() => folder('Pick a folder for your games', d => sv({ libraries: [...new Set([...c.libraries, d])] }))}>Add location…</button></div>
      <label class="field short">Preferred language<select value=${c.lang} onChange=${e => sv({ lang: e.target.value })}>${['English', 'Deutsch', 'español', 'français', 'italiano', 'polski', 'português', 'русский', '日本語'].map(l => html`<option value=${l} selected=${c.lang === l}>${l}</option>`)}</select></label></section>
    <section><h2>Offline copy</h2><p>${!s.pics ? 'Checking what is saved…' : s.pics.have >= s.pics.total && !s.pics.busy ? html`<b>Everything is saved on this computer.</b> ${s.pics.have.toLocaleString()} pictures, plus the About text, details and patch notes for ${plural(s.pics.games || s.games.length, 'game')}.` : `${s.pics.have.toLocaleString()} of ${s.pics.total.toLocaleString()} pictures saved${s.pics.busy ? '…' : (c.mode === 'server' ? '. The rest will be copied when the server is reachable.' : '. The rest will be saved next time there is internet.')}`}</p>
      <div class="row"><button class="btn" disabled=${s.pics && s.pics.busy} onClick=${() => call('keepOffline')}>Save anything missing now</button></div></section>
    <section><h2>Game guides</h2><p>${!s.guides ? '' : html`<b>${s.guides.ready} of ${s.guides.total} guides are complete</b> and saved on this computer (${size(s.guides.size)}).${s.guides.now ? ` Working on ${s.guides.now.title}${s.guides.now.step ? `, ${s.guides.now.step}` : ''}.` : s.guides.ready < s.guides.total ? ' The rest have the basics and get filled in when there’s internet.' : ''}`}</p><${WalkLeft} g=${s.guides} /><${GuidesLeft} g=${s.guides} />
      <${Toggle} on=${c.guides !== false} set=${v => { sv({ guides: v }); if (v) call('guidesNow'); }} label="Make a guide for every game, and for new ones when they show up" />
      <div class="row"><button class="btn" disabled=${s.guides && s.guides.busy} onClick=${() => { call('guidesNow'); toast('Getting guides. You can keep using UnderGOG.'); }}>Get all guides now</button><button class="btn" onClick=${async () => { const n = await call('guidesSave'); if (n) toast(`${n} guides saved as files.`); }}>Save all guides as files…</button></div></section>
    <${Keep} k=${s.keep} H="h2" />
    <section><h2>While playing</h2><p class="dim">Screenshots are saved in ${c.shotDir || s.shotRoot}, with a folder for each game. <button class="link" onClick=${() => call('openShots')}>Open folder</button></p><button class="link" onClick=${() => folder('Pick where screenshots go', d => sv({ shotDir: d }))}>Keep screenshots somewhere else…</button><${Toggle} on=${c.autoSaveBackup} set=${v => sv({ autoSaveBackup: v })} label="Back up saves after I play" note=${c.saveStore} /><button class="link" onClick=${() => folder('Pick where save backups go', d => sv({ saveStore: d }))}>Keep save backups somewhere else…</button></section>
    <section><h2>Keys</h2><${Keys} keys=${c.keys} /></section>
    <section><h2>App</h2><${UpdateRow} u=${s.update} version=${s.version} /><${Toggle} on=${c.closeToTray} set=${v => sv({ closeToTray: v })} label="Keep running by the clock when I close the window" /><${Toggle} on=${c.startWithWindows} set=${v => sv({ startWithWindows: v })} label="Start when I sign in" /><${Toggle} on=${c.notify} set=${v => sv({ notify: v })} label="Show notifications" />
      <div class="row">${c.mode !== 'server' && html`<button class="btn" onClick=${() => { call('refreshArt'); toast('Getting fresh artwork for every game.'); }}>Download all artwork again</button>`}<button class="btn" onClick=${async () => { await call('clearCache'); setCache(0); toast('Cleared.'); }}>Clear opened extras${cache ? ` (${size(cache)})` : ''}</button><button class="btn" onClick=${() => call('exit')}>Exit UnderGOG</button></div><p class="dim small">Not affiliated with GOG or Valve. Artwork and descriptions come from GOG's public pages.</p></section></div>`;
}

function App() {
  const s = useStore(), p = s.page, main = useRef();
  useEffect(() => { main.current.scrollTop = 0; }, [p.name, p.key]);
  const sys = JSON.stringify(s.filter.os); useEffect(() => { if (s.linux && s.ready && sys !== JSON.stringify(s.settings.osFilter)) call('set', { osFilter: s.filter.os }); }, [sys]);
  return html`<${Top} /><div class="body"><${Side} /><main ref=${main}>${p.name === 'game' ? html`<${GamePage} k=${p.key} />` : p.name === 'downloads' ? html`<${Downloads} />` : p.name === 'profile' ? html`<${Profile} />` : p.name === 'extras' ? html`<${Extras} />` : p.name === 'settings' ? html`<${Settings} />` : html`<${Home} />`}</main></div><${Player} /><${Modals} />${s.menu && html`<${Menu} ...${s.menu} />`}<div class="toasts ${s.player ? 'up' : ''}" aria-live="polite">${s.toasts.map(t => html`<div key=${t.id} class="toast ${t.kind}">${t.text}</div>`)}</div>`;
}

const prep = v => ({ ...v, games: v.games.map(g => ({ ...g, ...sortOf(g), sortKey: words(g.title).replace(/^(the|a|an) /, ''), hay: words([g.title, g.dev, ...g.genres, ...g.tags, ...(g.series || [])].join(' ')) })) });
window.uc.on((ch, d) => {
  if (ch === 'pics') set({ pics: d }); else if (ch === 'guides') set({ guides: d }); else if (ch === 'wikis') set({ wikis: d }); else if (ch === 'keep') set({ keep: d }); else if (ch === 'library') set(prep(d)); else if (ch === 'jobs') set({ jobs: d }); else if (ch === 'scan') { set({ scan: d }); if (!d.busy && d.text) toast(d.text, 'warn'); } else if (ch === 'toast') toast(d.text, d.kind);
  else if (ch === 'open') openGame(d); else if (ch === 'nav') go(d); else if (ch === 'ask') set({ modal: { type: 'ask', ...d } }); else if (ch === 'update') set({ update: d }); else if (ch === 'captured') { set({ captured: Date.now() }); } else if (ch === 'unpack') set(s => ({ unpack: { ...s.unpack, [d.key + '|' + d.name]: d.p } }));
});
addEventListener('keydown', e => {
  if (window.__rec || e.repeat) return; const k = combo(e), K = store.settings && store.settings.keys; if (!k || !K) return;
  if (k === K.search) { e.preventDefault(); document.getElementById('q')?.focus(); } else if (k === K.back) { e.preventDefault(); back(); }
  else if (k === K.shot && !store.games.some(g => g.running)) { e.preventDefault(); toast(`${keyName(k)} takes a screenshot while you’re playing a game you started from UnderGOG.`); }
});
addEventListener('mouseup', e => { if (e.button === 3) back(); });
call('state').then(v => { if (v) set({ ...prep(v), ready: true, filter: { ...store.filter, os: v.linux ? v.settings.osFilter || ['Linux'] : [] } }); render(html`<${App} />`, document.getElementById('app')); });
