import { html, store, useState, useEffect, useRef, useStore, set, call, gameOf, jobOf, size, date, plural, Icon, Img, Toggle, Modal, toast, confirm } from './lib.js';
import { play, uninstall } from './game.js';
import { hush } from './player.js';
import { Confirm } from './confirm.js';
const close = () => set({ modal: null });

function Ask({ m }) {
  const g = gameOf(m.key), [keep, setKeep] = useState(false);
  const run = i => { if (keep) call('game', m.key, { defaultTask: m.tasks[i].name }); close(); play(m.key, i); };
  return html`<${Modal} title=${`Play ${g ? g.title : ''}`}><p class="dim">This game can start more than one way.</p><div class="choices">${m.tasks.map((t, i) => html`<button onClick=${() => run(i)}><${Icon} n=${t.kind === 'game' ? 'play' : 'gear'} s=${14} />${t.name}</button>`)}</div><${Toggle} on=${keep} set=${setKeep} label="Always use the one I pick" /><//>`;
}
// Finds servers on the home network by itself; typing an address is the fallback.
function Connect() {
  const [l, setL] = useState(null), [at, setAt] = useState(null), [addr, setAddr] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), ref = useRef();
  const look = () => { setL(null); call('servers').then(r => { setL(r || []); if (r && r.length === 1) setAt(r[0]); }); };
  useEffect(look, []);
  useEffect(() => { if (at && ref.current) ref.current.focus(); }, [at]);
  const go = async e => { e.preventDefault(); setBusy(true); setErr(''); try { const n = await window.uc.call('connectServer', at && at.url ? at.url : addr, code); close(); toast(`Connected to ${n}.`); } catch (x) { setErr(x.message); } setBusy(false); };
  return html`<${Modal} title="Connect to a server"><form onSubmit=${go}>
    ${l == null ? html`<p class="scan" style="margin:8px 0 12px"><span class="spin"></span>Looking on your home network…</p>` : l.length ? html`<div class="choices">${l.map(s => html`<button type="button" class=${at && at.id === s.id ? 'on' : ''} aria-pressed=${!!(at && at.id === s.id)} onClick=${() => setAt(s)}><${Icon} n="box" s=${15} /><span><b>${s.name}</b><small> ${plural(s.games, 'game')}</small></span></button>`)}</div>` : html`<p class="dim">No server found. Make sure UnderGOG Server is open on the other computer, then <button type="button" class="link" onClick=${look}>look again</button> or type its address.</p>`}
    ${at && at.url ? html`<button type="button" class="link" onClick=${() => setAt({ typed: true })}>Type an address instead</button>` : (l && !l.length) || (at && at.typed) ? html`<label class="field">Address<input value=${addr} placeholder="192.168.1.20" onInput=${e => setAddr(e.target.value)} /></label>` : l && html`<button type="button" class="link" onClick=${() => setAt({ typed: true })}>Type an address instead</button>`}
    <label class="field">Connect code<input ref=${ref} class="codebox" inputmode="numeric" maxlength="7" placeholder="000 000" value=${code} onInput=${e => setCode(e.target.value)} /><small>Six numbers, shown in the UnderGOG Server window.</small></label>
    ${err && html`<p class="bad-t">${err}</p>`}
    <div class="row end"><button type="button" class="btn" onClick=${close}>Cancel</button><button class="btn primary" disabled=${busy || code.replace(/\D/g, '').length !== 6 || !((at && at.url) || addr.trim())}>${busy ? 'Connecting…' : 'Connect'}</button></div></form><//>`;
}
// The name a person plays under in the home world. Asked once, and kept for next time.
function Join({ m }) {
  const [v, setV] = useState(m.name || ''), ref = useRef(), ok = /^[A-Za-z0-9_-]{1,19}$/.test(v) && !/^singleplayer$/i.test(v); useEffect(() => ref.current.focus(), []);
  const go = e => { e.preventDefault(); if (!ok) return; close(); call('hostJoin', m.key, v); };
  return html`<${Modal} title="Your name in the world"><form onSubmit=${go}><label class="field">Name<input ref=${ref} value=${v} maxlength="19" placeholder="Sunny" onInput=${e => setV(e.target.value.trim())} /><small>Letters and numbers, with no spaces. Use the same name every time: what you carry and build in the world belongs to that name.</small></label>
    <div class="row end"><button type="button" class="btn" onClick=${close}>Cancel</button><button class="btn primary" disabled=${!ok}>Join</button></div></form><//>`;
}
function NewCol({ m }) {
  const [v, setV] = useState(''), ref = useRef(); useEffect(() => ref.current.focus(), []);
  const ok = async e => { e.preventDefault(); const n = v.trim(); if (!n) return; const g = m.key && gameOf(m.key); if (g) await call('game', g.key, { cols: [...new Set([...g.cols, n])] }); else await call('collections', 'add', n); close(); };
  return html`<${Modal} title="New collection"><form onSubmit=${ok}><label class="field">Name<input ref=${ref} value=${v} maxlength="60" placeholder="Cozy games" onInput=${e => setV(e.target.value)} /></label><div class="row end"><button type="button" class="btn" onClick=${close}>Cancel</button><button class="btn primary" disabled=${!v.trim()}>Create</button></div></form><//>`;
}

function Install({ m }) {
  const g = gameOf(m.key), [p, setP] = useState(null), [sel, setSel] = useState({}), [lib, setLib] = useState(''), [lang, setLang] = useState(''), [sc, setSc] = useState(true), [sm, setSm] = useState(false), [hand, setHand] = useState(false), [adv, setAdv] = useState(false), [os, setOs] = useState('windows');
  useEffect(() => { call('plan', m.key).then(r => {
    if (!r) return close();
    const o = r.path ? (r.native ? 'linux' : 'windows') : r.units.some(u => u.os === 'linux' && !u.incomplete) ? 'linux' : 'windows';
    setP(r); setOs(o); const l = r.langs.includes(r.lang) ? r.lang : r.langs[0] || ''; setLang(l); pickFor(r, l, o);
    const room = r.libs.slice().sort((a, b) => (b.free || 0) - (a.free || 0)); setLib((r.libs.find(x => x.free > g.size * 2.2) || room[0] || {}).dir || '');
  }); }, []);
  const fits = (u, l) => !u.lang || u.lang === l;
  function pickFor(r, l, o) {
    const s = {}, mine = r.units.filter(u => u.os === o); let base = false;
    for (const u of mine) { if (u.incomplete) continue; if (r.path) s[u.name] = u.kind === 'dlc' && !u.installed && !u.rec && fits(u, l); else { if (u.kind === 'base' && !base && fits(u, l)) { s[u.name] = base = true; } if (u.kind === 'dlc' && fits(u, l)) s[u.name] = true; } }
    if (!base && !r.path) { const u = mine.find(x => !x.incomplete && (x.kind === 'base' || x.kind === 'setup')); if (u) s[u.name] = true; }
    setSel(s);
  }
  if (!g) return null;
  if (!p) return html`<${Modal} title=${`Install ${g.title}`}><p class="dim">${g.other ? 'Looking at the files…' : 'Looking at the installer…'}</p><//>`;
  const on = p.units.filter(u => sel[u.name]), both = !p.path && new Set(p.units.map(u => u.os)).size > 1, can = os === 'linux' || p.wine || p.other, dl = on.reduce((a, u) => a + u.size, 0), is = on.reduce((a, u) => a + (u.isize || u.size * 1.4), 0);
  const L = p.libs.find(x => x.dir === lib), target = p.path ? null : L, tight = target && target.free != null && target.free < dl + is;
  const groups = [['base', 'Game'], ['dlc', p.addons || 'DLC'], ['setup', 'Other versions and add-ons'], ['patch', 'Patches']].map(([k, t]) => [k, t, p.units.filter(u => u.os === os && u.kind === k && (p.langs.length < 2 || fits(u, lang) || sel[u.name]))]).filter(x => x[2].length);
  const go = async () => { const r = await call('install', m.key, { units: on.map(u => u.name), lib, shortcut: sc && !p.path, startMenu: sm, silent: !hand, label: p.path ? 'Add-on' : null }); if (r) { close(); toast(`${g.title} is in the queue.`); } };
  const get = async () => { const r = await call('fetch', m.key, { units: on.map(u => u.name), lib }); if (r) { close(); toast(`${g.title} is in the queue.`); } }, full = L && L.free != null && L.free < dl;
  return html`<${Modal} title=${p.path ? `Add to ${g.title}` : `Install ${g.title}`} wide foot=${html`<span class="sum">${size(dl)} to copy${can ? `, about ${size(is)} installed` : ''}</span><button class="btn" onClick=${close}>Cancel</button>${!p.path && html`<button class="btn ${can ? '' : 'primary'}" title="Saves the installer files without running them" disabled=${!on.length || full || p.offline || !lib} onClick=${get}>Only download</button>`}${can && html`<button class="btn primary" disabled=${!on.length || tight || p.offline || (!p.path && !lib)} onClick=${go}>${p.path ? 'Add' : 'Install'}</button>`}`}>
    ${both && html`<div class="seg ver" role="group" aria-label="Version">${[['linux', 'Linux version'], ['windows', 'Windows version']].map(([k, t]) => html`<button aria-pressed=${os === k} class=${os === k ? 'on' : ''} onClick=${() => { setOs(k); pickFor(p, lang, k); }}>${t}</button>`)}</div>`}
    ${store.linux && os === 'windows' && html`<p class="dim">${p.other && !p.wine ? 'This is a Windows game. UnderGOG can put it on this computer, but it needs Wine to start, and Wine isn’t here yet.' : can ? (p.onGog ? 'GOG has a Linux version of this game, but your backup only has the Windows one. It runs through Wine.' : both ? 'The Windows version runs through Wine.' : 'This is a Windows game. It runs through Wine.') : html`${p.onGog ? 'GOG has a Linux version of this game, but your backup only has the Windows one. ' : ''}Wine isn't on this computer yet, so UnderGOG can't install this for you. It can download the files, and you set the game up your own way.`} <button class="link" onClick=${() => call('linuxHelp')}>How that works</button></p>`}
    ${p.offline && html`<div class="note bad in"><${Icon} n="warn" /><span>${g.remote ? "The server can't be reached right now. Check that UnderGOG Server is running." : "The backup can't be reached right now. Check that the other computer is on."}</span></div>`}
    ${p.langs.length > 1 && html`<label class="field short">Language<select value=${lang} onChange=${e => { setLang(e.target.value); pickFor(p, e.target.value, os); }}>${p.langs.map(l => html`<option value=${l} selected=${l === lang}>${l}</option>`)}</select></label>`}
    ${groups.map(([k, t, l]) => html`<fieldset class="units"><legend>${t}</legend>${k === 'patch' && html`<p class="dim">You normally don't need these. The installer above is already the newest version in your backup.</p>`}
      ${l.map(u => html`<label class=${u.incomplete ? 'dis' : ''}><input type="checkbox" checked=${!!sel[u.name]} disabled=${u.incomplete} onChange=${e => setSel({ ...sel, [u.name]: e.target.checked })} /><span>${u.desc}${u.version && html`<small>${u.version}</small>`}</span><em>${u.incomplete ? 'Backup incomplete' : u.installed && k !== 'patch' ? 'Installed' : size(u.size)}</em></label>`)}</fieldset>`)}
    ${p.path ? html`<p class="dim">Goes into ${p.path}</p>` : html`<fieldset class="units"><legend>${can ? 'Install to' : 'Download to'}</legend>${p.libs.map(x => html`<label><input type="radio" name="lib" checked=${lib === x.dir} onChange=${() => setLib(x.dir)} /><span>${x.dir}</span><em>${x.free == null ? 'Drive not found' : size(x.free) + ' free'}</em></label>`)}
      <button class="link" onClick=${async () => { const d = await call('pickFolder', 'Pick a folder for your games'); if (!d) return; await call('set', { libraries: [...new Set([...p.libs.map(x => x.dir), d])] }); const r = await call('plan', m.key); if (r) { setP(r); setLib(d); } }}>Add another location…</button></fieldset>`}
    ${can && tight && html`<p class="warn-t">There isn't enough room there. Installing needs about ${size(dl + is)} free for a moment, then ${size(is)}.</p>`}
    ${can && !p.path && html`<${Toggle} on=${sc} set=${setSc} label="Desktop shortcut" />`}
    ${!can || os === 'linux' || p.other ? null : adv ? html`${!store.linux && html`<${Toggle} on=${sm} set=${setSm} label="Start menu folder" />`}<${Toggle} on=${hand} set=${setHand} label="Show GOG's own installer window" note="Use this if the quiet install gives you trouble." />` : html`<button class="link" onClick=${() => setAdv(true)}>More options</button>`}<//>`;
}

// ---------- viewers ----------
function Gallery({ list, at, get, onClose, menu }) {
  const [i, setI] = useState(at), [url, setUrl] = useState(null), n = list.length;
  useEffect(() => { let on = true; setUrl(get ? null : list[i].url); if (get) get(list[i]).then(u => on && setUrl(u)); return () => { on = false; }; }, [i]);
  useEffect(() => { const f = e => { if (e.key === 'ArrowRight') setI(x => (x + 1) % n); if (e.key === 'ArrowLeft') setI(x => (x - 1 + n) % n); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  return html`<div class="viewer" role="dialog" aria-label="Pictures" onMouseDown=${e => e.target === e.currentTarget && close()}>
    ${url ? html`<${Img} key=${url} src=${url} fallback=${html`<p>This picture can't be shown.</p>`} loading="eager" onContextMenu=${menu ? e => menu(e, list[i]) : undefined} />` : html`<span class="spin big"></span>`}
    ${n > 1 && html`<button class="v-prev" aria-label="Previous" onClick=${() => setI((i - 1 + n) % n)}><${Icon} n="back" s=${22} /></button><button class="v-next" aria-label="Next" onClick=${() => setI((i + 1) % n)}><${Icon} n="right" s=${22} /></button>`}
    <div class="v-cap">${list[i].name ? list[i].name.split('/').pop() + ', ' : ''}${i + 1} of ${n}</div><button class="v-x" aria-label="Close" onClick=${close}><${Icon} n="x" s=${18} /></button></div>`;
}
function View({ m }) {
  const { ctx } = m;
  const get = async f => { const r = await call('extraOpen', ctx.gkey, ctx.x.name, [f.name]); return r ? Object.values(r)[0] : null; };
  const menu = (e, f) => { e.preventDefault(); e.stopPropagation(); set({ menu: { x: e.clientX, y: e.clientY, items: [{ t: 'Save a copy to…', ic: 'save', do: () => call('extraSave', ctx.gkey, ctx.x.name, [f.name]) }, { t: 'Open in Windows', ic: 'ext', do: () => call('extraExternal', ctx.gkey, ctx.x.name, f.name) }] } }); };
  return html`<${Gallery} list=${m.list} at=${m.at} get=${get} menu=${menu} />`;
}
function Watch({ m }) {
  const { ctx, file } = m, s = useStore(), [u, setU] = useState(null), [bad, setBad] = useState(false), up = s.unpack[ctx.gkey + '|' + ctx.x.name];
  useEffect(() => { hush(); call('extraOpen', ctx.gkey, ctx.x.name, [file.name]).then(r => (r ? setU(Object.values(r)[0]) : close())); }, []);
  return html`<div class="viewer" role="dialog" aria-label="Video" onMouseDown=${e => e.target === e.currentTarget && close()}>${bad ? html`<div class="v-msg"><p>This video uses a format UnderGOG can't play.</p><button class="btn primary" onClick=${() => call('extraExternal', ctx.gkey, ctx.x.name, file.name)}>Open in your video player</button></div>` : u ? html`<video src=${u} controls autoplay onError=${() => setBad(true)} />` : html`<div class="v-msg"><span class="spin big"></span><p>Getting the video ready${up ? ` ${Math.round(up * 100)}%` : ''}…</p></div>`}
    <div class="v-cap">${file.name.split('/').pop()}</div><button class="v-x" aria-label="Close" onClick=${close}><${Icon} n="x" s=${18} /></button></div>`;
}
function Text({ m }) {
  const [t, setT] = useState(null);
  useEffect(() => { call('extraText', m.ctx.gkey, m.ctx.x.name, m.file.name).then(r => (r == null ? close() : setT(r))); }, []);
  return html`<${Modal} title=${m.file.name.split('/').pop()} wide><pre class="text">${t ?? 'Opening…'}</pre><//>`;
}

// ---------- properties ----------
const TABS = [['general', 'General'], ['files', 'Installed files'], ['backup', 'Backup files'], ['saves', 'Save backups'], ['look', 'Artwork']];
function Props({ m }) {
  const s = useStore(), g = gameOf(m.key), [tab, setTab] = useState(m.tab), [d, setD] = useState(null);
  const load = () => call('detail', m.key).then(r => r && setD(r));
  useEffect(() => { load(); }, [m.key, JSON.stringify(g), jobOf(m.key)?.state]);
  if (!g || !d) return null;
  const P = { general: General, files: Files, backup: Backup, saves: Saves, look: Look }[tab];
  return html`<${Modal} title=${g.title} wide cls="props"><nav>${TABS.map(([k, t]) => html`<button class=${tab === k ? 'on' : ''} aria-current=${tab === k} onClick=${() => setTab(k)}>${t}</button>`)}</nav><div class="pane" key=${tab}><${P} g=${g} d=${d} load=${load} /></div><//>`;
}
function General({ g, d, load }) {
  const [busy, setBusy] = useState(false), [t, setT] = useState([]), [name, setName] = useState(g.title), [args, setArgs] = useState(d.launchArgs), sv = p => call('game', g.key, p);
  useEffect(() => { if (g.installed) call('tasks', g.key).then(r => r && setT(r.filter(x => x.kind === 'game' || x.kind === 'tool'))); }, []);
  return html`<label class="field">Name in your library<input value=${name} onInput=${e => setName(e.target.value)} onBlur=${() => name.trim() && name !== g.title && sv({ title: name.trim() })} /></label>
    ${t.length > 1 && html`<label class="field">When I press Play, start<select value=${d.defaultTask || ''} onChange=${e => sv({ defaultTask: e.target.value || null })}><option value="" selected=${!d.defaultTask}>Ask me if there's a choice</option>${t.map(x => html`<option value=${x.name} selected=${d.defaultTask === x.name}>${x.name}</option>`)}</select></label>`}
    <label class="field">Launch options<input value=${args} placeholder="-windowed -skipintro" onInput=${e => setArgs(e.target.value)} onBlur=${() => args !== d.launchArgs && sv({ launchArgs: args })} /><small>Extra commands passed to the game when it starts. Leave empty if you're not sure.</small></label>
    <${Toggle} on=${g.fav} set=${v => sv({ fav: v })} label="Favorite" /><${Toggle} on=${g.hidden} set=${v => sv({ hidden: v })} label="Hidden from library" />
    ${g.installed && !store.linux && html`<${Toggle} on=${d.noNet} set=${async v => { if (busy) return; setBusy(true); await call('noNet', g.key, v); await load(); setBusy(false); }} label="Block internet for this game" note=${busy ? 'Waiting for Windows…' : 'Uses Windows Firewall, so Windows asks for permission. Online play stops working.'} />`}
    ${g.installed && html`<div class="row"><button class="btn" onClick=${() => call('shortcut', g.key)}>Create desktop shortcut</button></div>`}`;
}
function Files({ g, d }) {
  const j = useStore().jobs.find(x => x.key === g.key && x.type === 'verify' && x.state === 'active'), v = d.verify;
  if (!g.installed) return html`<p class="dim">This game isn't installed on this PC.</p><div class="row"><button class="btn" onClick=${() => call('locate', g.key)}>It is installed, let me find it…</button></div>`;
  const list = (t, l) => l.length > 0 && html`<details><summary>${t} (${l.length})</summary><ul class="paths">${l.slice(0, 300).map(x => html`<li>${x}</li>`)}</ul></details>`;
  return html`<dl class="facts wide"><div><dt>Folder</dt><dd>${g.path}</dd></div><div><dt>Size</dt><dd>${g.isize ? size(g.isize) : 'Measuring…'}</dd></div>${d.version && html`<div><dt>Version</dt><dd>${d.version}</dd></div>`}</dl>
    <div class="row"><button class="btn" onClick=${() => call('browse', g.key, 'game')}><${Icon} n="folder" s=${14} />Open folder</button>${d.manual ? html`<button class="btn" onClick=${() => call('forgetLocation', g.key)}>Forget this location</button>` : html`<button class="btn danger" disabled=${g.running} onClick=${() => uninstall(g)}><${Icon} n="trash" s=${14} />Uninstall…</button>`}</div>
    ${d.native ? html`<p class="dim">This is the Linux version.</p>` : html`<h4>Verify integrity</h4><p class="dim">Compares every installed file with the checksums inside GOG's installer.</p>
    <div class="row"><button class="btn primary" disabled=${!!j || g.running || !g.backedUp} onClick=${() => call('verify', g.key)}><${Icon} n="shield" s=${14} />${j ? `Checking ${j.total ? Math.floor((j.done / j.total) * 100) : 0}%` : 'Verify files'}</button>${v && v.missing.length + v.changed.length > 0 && !j && html`<button class="btn" disabled=${g.offline || g.running} onClick=${() => { call('repair', g.key); set({ modal: null }); }}>Repair now</button>`}</div>
    ${v && !j && html`<div class="vres ${v.missing.length + v.changed.length ? 'warn' : 'good'}"><p>${v.missing.length + v.changed.length ? `${plural(v.missing.length + v.changed.length, 'file')} out of ${v.files} need repair.` : `All ${v.files} files are fine.`} <small>Checked ${date(v.at)}</small></p>${list('Missing', v.missing)}${list('Changed', v.changed)}${v.settings.length > 0 && html`<p class="dim">Settings files that changed since install are normal:</p>`}${list('Settings', v.settings)}</div>`}
    <p class="dim small">Mods change game files on purpose, so a modded game will show changed files. Repair puts GOG's originals back.</p>`}`;
}
function Backup({ g, d }) {
  const j = useStore().jobs.find(x => x.key === g.key && x.type === 'checkbackup'), K = { base: 'Game', setup: 'Other version', dlc: 'DLC', patch: 'Patch' }, all = [...d.units, ...(d.others || [])], sys = { linux: ', Linux', osx: ', Mac' };
  if (g.remote) return html`<dl class="facts wide"><div><dt>Kept on</dt><dd>Your server</dd></div><div><dt>Total size</dt><dd>${size(d.size)}</dd></div></dl><table class="tbl"><thead><tr><th>Installer</th><th>Kind</th><th>Version</th><th>Size</th></tr></thead><tbody>${all.map(u => html`<tr><td title=${u.name}>${u.desc}${u.incomplete && html` <b class="warn-t">Incomplete</b>`}</td><td>${K[u.kind]}${sys[u.os] || ''}</td><td>${u.version || ''}</td><td>${size(u.size)}</td></tr>`)}</tbody></table>`;
  if (!d.dir) return html`<p class="dim">This game isn't in your backup folder${g.outside ? '. It was installed some other way.' : ' yet. Run your GOG backup to download it.'}</p>`;
  return html`<dl class="facts wide"><div><dt>Folder</dt><dd>${d.dir}</dd></div><div><dt>Total size</dt><dd>${size(d.size)}</dd></div></dl>
    <table class="tbl"><thead><tr><th>Installer</th><th>Kind</th><th>Version</th><th>Size</th></tr></thead><tbody>${all.map(u => html`<tr><td title=${u.name}>${u.desc}${u.lang && u.lang !== 'English' ? ` (${u.lang})` : ''}${u.incomplete && html` <b class="warn-t">Incomplete</b>`}</td><td>${K[u.kind]}${sys[u.os] || ''}</td><td>${u.version || ''}</td><td>${size(u.size)}</td></tr>`)}</tbody></table>
    <div class="row"><button class="btn" onClick=${() => call('browse', g.key, 'backup')}><${Icon} n="folder" s=${14} />Open folder</button><button class="btn" disabled=${g.offline || (j && j.state === 'active')} onClick=${() => call('checkBackup', g.key)}><${Icon} n="shield" s=${14} />${j && j.state === 'active' ? `Checking ${Math.floor((j.done / (j.total || 1)) * 100)}%` : 'Check backup files'}</button></div>
    ${j && j.state === 'done' && j.result && html`<div class="vres ${j.result.bad.length + j.result.gone.length ? 'warn' : 'good'}"><p>${j.result.bad.length + j.result.gone.length ? 'Some backup files have a problem. Download them again with your backup tool:' : `All ${j.result.files} backup files are good.`}</p>${j.result.unknown > 0 && html`<p class="dim">GOG gives no checksum for ${plural(j.result.unknown, 'file')}, so only the size was checked.</p>`}<ul class="paths">${[...j.result.bad, ...j.result.gone.map(x => x + ' (missing)')].map(x => html`<li>${x}</li>`)}</ul></div>`}`;
}
function Saves({ g, load }) {
  const [i, setI] = useState(null), ref = () => call('savesInfo', g.key).then(r => r && setI(r)), [busy, setBusy] = useState(false);
  useEffect(() => { ref(); }, []);
  if (!i) return html`<p class="dim">Looking for save files…</p>`;
  const add = async () => { const d = await call('pickFolder', 'Pick the folder this game saves to'); if (d) { await call('game', g.key, { saveDirs: [...i.dirs.filter(x => x.dir !== d), { dir: d }] }); ref(); } };
  const now = async () => { setBusy(true); const r = await call('saveBackup', g.key); setBusy(false); if (r) { toast(`Backed up ${plural(r.files, 'save file')}.`); ref(); } };
  return html`<p class="dim">Keeps dated copies of your saves${useStore().settings.autoSaveBackup ? ' every time you finish playing' : ''}. The last 10 are kept.</p>
    <h4>Save folders</h4>${i.dirs.length ? html`<ul class="paths act">${i.dirs.map(x => html`<li><span>${x.dir}${x.auto ? html` <small>found for you</small>` : ''}</span><button class="icon-btn" aria-label="Remove" onClick=${async () => { await call('game', g.key, { saveDirs: i.dirs.filter(y => y !== x) }); ref(); }}><${Icon} n="x" s=${13} /></button></li>`)}</ul>` : html`<p class="dim">${g.installed ? 'No save folder found yet. Play the game once, or add the folder yourself if you know it.' : 'Install the game to find its saves, or add the folder yourself.'}</p>`}
    <div class="row"><button class="btn" onClick=${add}>Add folder…</button><button class="btn primary" disabled=${!i.dirs.length || busy} onClick=${now}>${busy ? 'Backing up…' : 'Back up now'}</button></div>
    <h4>Backups</h4>${i.backups.length ? html`<ul class="paths act">${i.backups.map(b => html`<li><span>${b.name.replace(/(\d\d)\.(\d\d)\.\d\d/, '$1:$2')} <small>${plural(b.files, 'file')}</small></span><button class="link" onClick=${() => confirm('Put these saves back?', html`<p>Your current saves are copied first, so you can undo this.</p>`, 'Restore', async () => { const n = await call('saveRestore', g.key, b.name); if (n) toast(`Restored ${plural(n, 'save file')}.`); })}>Restore</button></li>`)}</ul><div class="row"><button class="btn" onClick=${() => call('browse', g.key, 'saves')}>Open backups folder</button></div>` : html`<p class="dim">None yet.</p>`}`;
}
function Look({ g, d }) {
  const K = [['cover', 'Cover', '600 x 900'], ['hero', 'Banner', '1920 x 620'], ['logo', 'Logo', 'see-through PNG'], ['icon', 'Icon', 'square']], [b, setB] = useState(false);
  return html`<div class="looks">${K.map(([k, t, z]) => html`<figure class="look-${k}"><div><${Img} key=${g.art[k]} src=${g.art[k]} fallback=${html`<span class="dim">None</span>`} /></div><figcaption>${t}<small>${z}</small></figcaption><button class="btn" onClick=${() => call('customArt', g.key, k)}>Change…</button>${d.customArt[k] ? html`<button class="link" onClick=${() => call('customArt', g.key, k, true)}>${g.other ? 'Use the original' : "Use GOG's"}</button>` : k === 'logo' && g.art.logo ? html`<button class="link" onClick=${() => call('customArt', g.key, k, 'none')}>Show title text instead</button>` : null}</figure>`)}</div>
    <div class="row"><button class="btn" disabled=${b} onClick=${async () => { setB(true); await call('refreshArt', g.key); setB(false); }}><${Icon} n="refresh" s=${14} />${b ? 'Downloading…' : 'Download artwork and details again'}</button></div>`;
}

export function Modals() {
  const m = useStore().modal;
  useEffect(() => { const f = e => { if (e.key === 'Escape') { set(s => (s.menu ? { menu: null } : { modal: null })); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  if (!m) return null;
  const C = { confirm: Confirm, connect: Connect, ask: Ask, join: Join, newcol: NewCol, install: Install, props: Props, view: View, watch: Watch, text: Text }[m.type];
  if (m.type === 'gallery') return html`<${Gallery} key=${m} list=${m.list} at=${m.at} />`;
  return html`<${C} key=${m.type + (m.key || m.title || '')} m=${m} />`;
}
