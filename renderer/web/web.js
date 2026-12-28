import { html, render, useState, useEffect, useMemo } from './preact.js';
import DOMPurify from './purify.js';

const size = n => { if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1000 && i < 4) { n /= 1024; i++; } return `${n >= 100 || i < 2 ? Math.round(n) : n.toFixed(1)} ${u[i]}`; };
const year = d => (d ? new Date(d).getFullYear() || '' : '');
const api = async (p, body) => { const r = await fetch(p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'The server didn’t answer.'); e.status = r.status; throw e; } return j; };
const link = (k, f) => `/web/get?k=${encodeURIComponent(k)}&f=${encodeURIComponent(f)}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
// A game in several parts is several downloads, started one after another.
async function fetchFiles(k, files) { for (const [i, f] of files.entries()) { if (i) await wait(1200); const a = document.createElement('a'); a.href = link(k, f.name); a.download = f.name; document.body.append(a); a.click(); a.remove(); } }
const at = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));

function Pic({ src, cls, alt = '', children }) { const [bad, setBad] = useState(false); useEffect(() => setBad(false), [src]); return src && !bad ? html`<img class=${cls} src=${src} alt=${alt} loading="lazy" onError=${() => setBad(true)} />` : children || null; }

function Login({ done, note }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(note || ''), [busy, setBusy] = useState(false), n = code.replace(/\D/g, '');
  const go = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/web/login', { code: n }); done(); } catch (x) { setErr(x.message); setBusy(false); } };
  return html`<main class="login"><img src="/web/logo.png" width="72" height="72" alt="" /><h1>UnderGOG</h1><form onSubmit=${go}><label for="code">Connect code</label><input id="code" autofocus inputmode="numeric" autocomplete="off" maxlength="7" placeholder="000 000" value=${code} onInput=${e => setCode(e.target.value)} /><p>Six numbers, shown in the UnderGOG Server window.</p>${err && html`<p class="bad" role="alert">${err}</p>`}<button class="go" disabled=${busy || n.length !== 6}>${busy ? 'Checking…' : 'Show the games'}</button></form></main>`;
}

const SORT = { title: ['A to Z', (a, b) => a.title.replace(/^(the|an?) /i, '').localeCompare(b.title.replace(/^(the|an?) /i, ''), undefined, { numeric: true })], added: ['Newest in the library', (a, b) => (b.added || 0) - (a.added || 0)], release: ['Release date', (a, b) => new Date(b.release || 0) - new Date(a.release || 0)], small: ['Smallest first', (a, b) => a.size - b.size] };
let spot = 0;
function Library({ d, out }) {
  const [q, setQ] = useState(window.__q || ''), [genre, setGenre] = useState(window.__g || ''), [sort, setSort] = useState(window.__s || 'title');
  useEffect(() => { Object.assign(window, { __q: q, __g: genre, __s: sort }); }, [q, genre, sort]);
  useEffect(() => { scrollTo(0, spot); return () => { spot = scrollY; }; }, []);
  const genres = useMemo(() => [...new Set(d.games.flatMap(g => g.genres))].sort(), [d]);
  const l = useMemo(() => d.games.filter(g => (!q || g.title.toLowerCase().includes(q.trim().toLowerCase())) && (!genre || g.genres.includes(genre))).sort(SORT[sort][1]), [d, q, genre, sort]);
  return html`<header class="top"><img src="/web/logo.png" width="26" height="26" alt="" /><b>UnderGOG</b><input type="search" placeholder="Search ${d.games.length} games" aria-label="Search the games" value=${q} onInput=${e => setQ(e.target.value)} />
      <select aria-label="Type of game" value=${genre} onChange=${e => setGenre(e.target.value)}><option value="">Every type</option>${genres.map(g => html`<option value=${g} selected=${g === genre}>${g}</option>`)}</select>
      <select aria-label="Sort" value=${sort} onChange=${e => setSort(e.target.value)}>${Object.entries(SORT).map(([k, v]) => html`<option value=${k} selected=${k === sort}>${v[0]}</option>`)}</select><a class="quiet" href="#/help">How to use this</a><button class="quiet out" onClick=${out}>Sign out</button></header>
    <main class="grid">${l.map(g => html`<a key=${g.key} class="card" href=${'#/' + encodeURIComponent(g.key)} title=${g.title}><${Pic} src=${g.cover} alt=${g.title}><span class="face">${g.title}</span><//><span class="name">${g.title}</span><small>${size(g.size)}</small></a>`)}</main>
    ${!l.length && html`<p class="none">${d.games.length ? 'No game matches that.' : 'The server has no games yet.'}</p>`}`;
}

const KIND = { docs: 'Read', audio: 'Listen', video: 'Watch', art: 'Look', other: 'Extra' };
function Get({ k, u, main }) {
  const many = u.files.length > 1;
  return html`<div class="get ${main ? 'main' : ''}"><span><b>${main ? 'Download' : u.desc || u.name}</b><small>${[main && u.desc, u.version && `version ${u.version}`, u.lang && u.lang !== 'English' && u.lang, size(u.size), many && `${u.files.length} files`].filter(Boolean).join(', ')}</small></span>
    ${u.incomplete ? html`<em>Not finished on the server</em>` : many ? html`<button class="go" onClick=${() => fetchFiles(k, u.files)}>Get all ${u.files.length}</button>` : html`<a class="go" href=${link(k, u.files[0].name)} download>Get it</a>`}
    ${many && !u.incomplete && html`<details><summary>One at a time</summary><ul>${u.files.map(f => html`<li><a href=${link(k, f.name)} download>${f.name}</a><small>${size(f.size)}</small></li>`)}</ul></details>`}</div>`;
}
function Game({ k, name, lost }) {
  const [g, setG] = useState(null), [err, setErr] = useState(''), [big, setBig] = useState(null);
  useEffect(() => { setG(null); setErr(''); scrollTo(0, 0); api('/web/game?k=' + encodeURIComponent(k)).then(x => { setG(x); document.title = `${x.title} | UnderGOG`; }, e => (e.status === 401 ? lost() : setErr(e.message))); return () => { document.title = 'UnderGOG'; }; }, [k]);
  useEffect(() => { const f = e => { if (big == null) return; if (e.key === 'Escape') setBig(null); if (e.key === 'ArrowRight') setBig((big + 1) % g.screens.length); if (e.key === 'ArrowLeft') setBig((big - 1 + g.screens.length) % g.screens.length); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [big, g]);
  const about = useMemo(() => (g && g.about ? DOMPurify.sanitize(g.about, { FORBID_TAGS: ['style', 'form', 'input', 'iframe', 'video', 'audio'], FORBID_ATTR: ['style', 'class', 'id'] }) : ''), [g]);
  const top = html`<header class="top"><a class="back" href="#/">‹ All games</a><b>${g ? g.title : ''}</b></header>`;
  if (err) return html`${top}<p class="none">${err}</p>`; if (!g) return html`${top}<p class="none">Loading…</p>`;
  const base = g.units.filter(u => u.kind === 'base'), dlc = g.units.filter(u => u.kind === 'dlc'), rest = g.units.filter(u => u.kind !== 'base' && u.kind !== 'dlc'), serials = Object.entries(g.serials || {});
  const first = (base[0] && (base[0].files.find(f => /\.exe$/i.test(f.name)) || base[0].files[0]) || {}).name;
  return html`${top}<div class="hero"><${Pic} cls="bg" src=${g.art.hero || g.art.wide} /><div><${Pic} cls="logo" src=${g.art.logo} alt=${g.title}><h1>${g.title}</h1><//></div></div>
    <main class="page"><section class="left">
      ${g.screens.length > 0 && html`<h2>Screenshots</h2><div class="shots">${g.screens.slice(0, 12).map((s, i) => html`<button aria-label="Screenshot ${i + 1}" onClick=${() => setBig(i)}><${Pic} src=${s.t} /></button>`)}</div>`}
      ${(about || g.summary) && html`<h2>About</h2><div class="about" dangerouslySetInnerHTML=${{ __html: about || DOMPurify.sanitize(g.summary) }}></div>`}</section>
    <aside><a class="x guide" href=${'/web/guide?k=' + encodeURIComponent(k)} target="_blank"><small>Game guide</small><b>Controls, how to play, cheats and fixes</b><span>Open</span></a><a class="x guide walk" href=${'/web/guide?k=' + encodeURIComponent(k) + '#wiki'} target="_blank"><small>Walkthrough</small><b>${g.walk ? `${g.walk} ${g.walk === 1 ? 'page' : 'pages'} of step-by-step help` : g.hints ? 'Its hint book is in the extras below' : 'Step-by-step help for when you’re stuck'}</b><span>Open</span></a>${g.wiki && html`<a class="x guide" href=${'/web/wiki/' + g.wiki.id + '/-/shell'} target="_blank"><small>Whole wiki</small><b>${g.wiki.name}</b><span>Open</span></a>`}${base.length ? base.map((u, i) => html`<${Get} key=${u.name} k=${k} u=${u} main=${i === 0} />`) : html`<p>No installer on the server for this one.</p>`}
      ${base.length > 0 && html`<p class="how">${base[0].files.length > 1 ? 'Keep all the files in the same folder. ' : ''}When it’s done, open <b>${first}</b> to install the game.</p>`}
      ${dlc.length > 0 && html`<h2>DLC</h2>${dlc.map(u => html`<${Get} key=${u.name} k=${k} u=${u} />`)}`}
      ${[['linux', 'Linux version'], ['osx', 'Mac version']].map(([o, t]) => [t, (g.others || []).filter(u => u.os === o), o]).filter(x => x[1].length).map(([t, l, o]) => html`<h2>${t}</h2>${l.map(u => html`<${Get} key=${u.name} k=${k} u=${u} />`)}${o === 'linux' && html`<p class="how">Open a terminal in your download folder and run <b>bash ${l[0].files[0].name}</b></p>`}`)}
      ${g.extras.length > 0 && html`<h2>Extras</h2>${g.extras.map(x => html`<a class="x ${x.type}" href=${link(k, x.name)} download><small>${KIND[x.type] || 'Extra'}</small><b>${x.title}</b><span>${size(x.size)}</span></a>`)}`}
      ${serials.length > 0 && html`<h2>Serial keys</h2>${serials.map(([n, v]) => html`<p class="key">${serials.length > 1 || n ? html`<small>${n}</small>` : ''}<code>${[].concat(v).join(' ')}</code></p>`)}`}
      ${rest.length > 0 && html`<details class="more"><summary>Patches and other files</summary>${rest.map(u => html`<${Get} key=${u.name} k=${k} u=${u} />`)}</details>`}
      <h2>Details</h2><dl>${[['Type', g.genres.join(', ')], ['Released', year(g.release)], ['Made by', g.developers.join(', ')], ['Players', g.features.filter(f => /player|co-op/i.test(f)).join(', ')], ['Critics', g.score && `${g.score} / 100`]].filter(x => x[1]).map(([a, b]) => html`<div><dt>${a}</dt><dd>${b}</dd></div>`)}</dl></aside></main>
    ${big != null && html`<div class="view" role="dialog" aria-label="Screenshot" onClick=${() => setBig(null)}><${Pic} src=${g.screens[big].f} /><button class="go" onClick=${() => setBig(null)}>Close</button></div>`}`;
}

const STEPS = [
  ['find', 'Find a game', 'Type part of its name, pick a type, or change the order. Click the cover to open its page.'],
  ['get', 'Get the installer', html`Press the blue button. Your browser saves the file in its <b>Downloads</b> folder. Big games take a while, so leave the tab open.`],
  ['parts', 'Some games come in several files', html`Press <b>Get all</b>. If the browser asks whether this page may download several files, choose <b>Allow</b>. Keep every file in the same folder, or the installer won’t find the rest.`],
  ['extras', 'Take the extras too', 'Manuals, soundtracks, videos and wallpapers are on the same page. Most arrive as a .zip: right-click it and choose Extract All.'],
];
const ASK = [
  ['How do I install the game?', html`On a Windows computer, open the file whose name starts with <b>setup_</b> and ends in <b>.exe</b>, then follow the steps. If a game came in several files, wait for all of them first.`],
  ['Can I use this on my phone?', 'You can look through everything and download files, but the games themselves are for Windows computers. Manuals and soundtracks work on a phone.'],
  ['Where does the code come from?', 'It’s the six numbers in the UnderGOG Server window, on the computer that holds the games. This browser stays signed in until you press Sign out.'],
  ['What’s the difference from the UnderGOG app?', 'This page is only for downloading. The app installs games for you, starts them, keeps your play time, takes screenshots and checks for damaged files.'],
  ['A download stopped. Do I start over?', 'Usually not. Open your browser’s download list and press Resume or Retry. It picks up where it left off if the server is still on.'],
  ['The page won’t open at all.', 'The computer with the games has to be on, with UnderGOG Server running, and you have to be on the same home Wi-Fi. A phone on mobile data can’t reach it.'],
];
function Help({ app, lapp }) {
  useEffect(() => { scrollTo(0, 0); }, []);
  return html`<header class="top"><a class="back" href="#/">‹ All games</a><b>How to use this page</b></header><main class="help"><p class="lead">This is the download shelf for the games at home. Pick a game, download its installer, then run it on a Windows computer.</p>${app && html`<p class="lead">Want games installed for you, with play time and screenshots? <a href="/web/app">Download the UnderGOG app for Windows</a>${lapp && html` or <a href="/web/app-linux">for Linux</a>`}. It comes from this server, so it works without internet.</p>`}
    <ol>${STEPS.map(([p, t, d]) => html`<li key=${p}><div><h2>${t}</h2><p>${d}</p></div><img src=${`/web/help/${p}.webp`} alt="" loading="lazy" /></li>`)}</ol>
    <h2>Questions</h2>${ASK.map(([a, b]) => html`<details class="ask"><summary>${a}</summary><p>${b}</p></details>`)}<p class="lead"><a href="/guide">Open the full UnderGOG guide</a> for the app, the server and everything else.</p></main>`;
}

function App() {
  const [d, setD] = useState(null), [page, setPage] = useState(at()), [need, setNeed] = useState(null), [err, setErr] = useState('');
  const load = () => api('/web/games').then(x => { setD(x); setNeed(null); setErr(''); }, e => (e.status === 401 ? setNeed({ note: '' }) : setErr(e.message || 'The server can’t be reached.')));
  useEffect(() => { load(); const f = () => setPage(at()), t = setInterval(() => document.hidden || load(), 60000); addEventListener('hashchange', f); return () => { removeEventListener('hashchange', f); clearInterval(t); }; }, []);
  if (need) return html`<${Login} done=${load} />`;
  if (!d) return html`<p class="none">${err || 'Loading…'}</p>`;
  if (page === 'help') return html`<${Help} app=${d.app} lapp=${d.lapp} />`;
  return page ? html`<${Game} key=${page} k=${page} lost=${() => setNeed({})} />` : html`<${Library} d=${d} out=${async () => { await api('/web/logout', {}).catch(() => {}); setD(null); setNeed({}); }} />`;
}
render(html`<${App} />`, document.getElementById('app'));
