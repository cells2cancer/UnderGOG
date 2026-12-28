'use strict';
// Everything needed to put UnderGOG back after a reinstall, in one folder on another drive: both installers, artwork, guides, whole wikis and settings.
// It only ever writes inside its own folder. With that folder, nothing has to come from the internet.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { readJson, writeJson, walk, freeSpace, safeName, isWin } = require('./util');
const index = require('./guideindex');
let ofs; try { ofs = require('original-fs'); } catch { ofs = fs; } // the plain file system: an .asar is just a file

const NAME = 'UnderGOG Offline Install', SETUPS = ['UnderGOG-Setup.exe', 'UnderGOG-Server-Setup.exe', 'UnderGOG-Linux.run', 'UnderGOG-Server-Linux.run'];
const SMALL = ['library.json', 'state.json', 'sessions.json', 'series.json', 'sizes.json', 'guides.json', 'wikis/wikis.json', 'settings.json', 'server.json'], DIRS = ['art', 'guides', 'store', 'wikis', 'updates'];
const okFile = (d, f) => !/\.(tmp|part|bad|starting)$/.test(f) && (d !== 'wikis' || /\.zim$/.test(f)) && (d !== 'updates' || /^\d+\.\d+\.\d+\.(asar|json)$/.test(f));
let data, who, tag, get, home, tell = () => {}, cfg = {}, S = { busy: null, error: null, found: null }, stopping = false, going = null;

const same = (a, b) => a && b && a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 3000;
const stat = f => ofs.promises.stat(f).catch(() => null);
// Written under another name first, so a cut-off copy never looks finished.
async function copy(from, to, st, count) {
  await fsp.mkdir(path.dirname(to), { recursive: true }); const t = to + '.tmp', out = await ofs.promises.open(t, 'w');
  try { for await (const b of ofs.createReadStream(from, { highWaterMark: 1 << 20 })) { if (stopping) throw Object.assign(new Error('stopped'), { quiet: true }); await out.write(b); count(b.length); } } catch (e) { await out.close(); await ofs.promises.rm(t, { force: true }).catch(() => {}); throw e; }
  await out.close(); await ofs.promises.utimes(t, st.atime, st.mtime).catch(() => {}); await ofs.promises.rename(t, to);
}
const sha = f => new Promise((ok, no) => { const h = crypto.createHash('sha256'); ofs.createReadStream(f).on('data', d => h.update(d)).on('error', no).on('end', () => ok(h.digest('hex'))); });

// o: { data, who: 'server' | 'app', pc, get, home, tell }
async function init(o) { ({ data, who, get, home } = o); tell = o.tell || tell; tag = who === 'server' ? 'Server' : 'PC ' + safeName(o.pc); cfg = { dir: null, on: true, at: 0, size: 0, ...(await readJson(path.join(data, 'keep.json'), {})) }; }
const put = p => { Object.assign(cfg, p); return writeJson(path.join(data, 'keep.json'), cfg); };
// Next to the backup, never inside it. A shared folder on another computer has no "next to".
function beside(root) { if (!root || /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+[\\/]*$/.test(root)) return null; const up = path.dirname(root); return up === root ? null : path.join(up, NAME); }
const view = () => ({ ...S, dir: cfg.dir, on: cfg.on, at: cfg.at, size: cfg.size, setups: cfg.setups || null, sameDrive: !!(cfg.dir && (isWin ? path.parse(cfg.dir).root.toLowerCase() === path.parse(data).root.toLowerCase() : S.same)) });

async function plan(from, dirs) {
  const l = []; for (const d of dirs) for await (const f of walk(path.join(from, d))) if (okFile(d, f)) { const s = await stat(path.join(from, d, f)); if (s) l.push({ rel: path.join(d, f), st: s }); }
  // Of the updates, only the newest one matters.
  const v = l.filter(x => x.rel.startsWith('updates')).map(x => path.basename(x.rel).replace(/\.\w+$/, '')), top = v.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  return l.filter(x => !x.rel.startsWith('updates') || path.basename(x.rel).startsWith(top + '.'));
}
async function installers(dir, busy) {
  const r = await get(home + 'latest.json?t=' + Date.now()); if (!r.ok) throw new Error('GitHub didn’t answer.'); const j = await r.json(), l = (j.setups || []).filter(x => SETUPS.includes(x.file) && /^[0-9a-f]{64}$/.test(x.sha256));
  for (const x of l) {
    const f = path.join(dir, x.file), st = await stat(f), was = (cfg.files || {})[x.file]; if (st && st.size === x.size && was === x.sha256) continue;
    if (st && st.size === x.size && (await sha(f)) === x.sha256) { await put({ files: { ...cfg.files, [x.file]: x.sha256 } }); continue; }
    busy.what = 'Getting the newest installer'; busy.total += x.size; const q = await get(new URL('../downloads/' + x.file, home).href); if (!q.ok || !q.body) throw new Error('The installer couldn’t be downloaded.');
    const t = f + '.tmp', out = await ofs.promises.open(t, 'w'); try { for await (const b of q.body) { if (stopping) throw Object.assign(new Error('stopped'), { quiet: true }); await out.write(b); busy.done += b.length; tick(); } } finally { await out.close(); }
    if ((await sha(t)) !== x.sha256) { await ofs.promises.rm(t, { force: true }); throw new Error('The installer didn’t arrive in one piece.'); }
    await ofs.promises.rename(t, f); await put({ files: { ...cfg.files, [x.file]: x.sha256 } });
  }
  if (l.length) await put({ setups: j.version });
}
let last = 0; const tick = () => { if (Date.now() - last > 500) { last = Date.now(); tell(); } };

function save() { return going || (going = run().finally(() => { going = null; S.busy = null; tell(); })); }
async function run() {
  if (!cfg.dir || !cfg.on) return; stopping = false; const dir = cfg.dir, to = path.join(dir, tag), busy = (S.busy = { done: 0, total: 0, what: 'Looking for changes' }); S.error = null; tell(); let late = null;
  try {
    if (!(await stat(path.dirname(dir)))) throw Object.assign(new Error('That drive isn’t plugged in right now. It saves again when it’s back.'), { away: true });
    const all = await plan(data, DIRS), todo = []; for (const x of all) if (!same(x.st, await stat(path.join(to, x.rel)))) todo.push(x);
    const need = todo.reduce((n, x) => n + x.st.size, 0), f = await freeSpace(path.dirname(dir)); if (f.free != null && f.free < need + 1e9) throw new Error('There isn’t enough free space on that drive.');
    await fsp.mkdir(to, { recursive: true });
    if (get && home) await installers(dir, busy).catch(e => { if (e.quiet) throw e; late = e; });
    Object.assign(busy, { what: 'Saving', done: 0, total: need }); for (const x of todo) { if (stopping) throw Object.assign(new Error('stopped'), { quiet: true }); await copy(path.join(data, x.rel), path.join(to, x.rel), x.st, n => { busy.done += n; tick(); }).catch(e => { if (e.code !== 'ENOENT') throw e; }); }
    // Old versions of a wiki or an update would only take up room.
    for (const d of ['wikis', 'updates']) { const keep = new Set(all.map(x => x.rel)); for (const n of await fsp.readdir(path.join(to, d)).catch(() => [])) if (/\.(zim|asar|json|tmp)$/.test(n) && n !== 'wikis.json' && !keep.has(path.join(d, n))) await ofs.promises.rm(path.join(to, d, n), { force: true }); }
    for (const n of SMALL) { const j = await readJson(path.join(data, n), null); if (j == null) continue; if (n === 'settings.json') delete j.server; await writeJson(path.join(to, n), j); }
    const g = path.join(__dirname, '..', 'renderer', 'guide', 'guide.html'); await fsp.writeFile(path.join(dir, 'UnderGOG guide.html'), await fsp.readFile(g)); await fsp.writeFile(path.join(dir, 'START HERE.txt'), README.replace(/\n/g, '\r\n'));
    // The guides are plain web pages. This one lists them, so they can be read straight from this folder with no UnderGOG at all.
    { const games = await readJson(path.join(data, 'library.json'), []), rows = [], notes = [await readJson(path.join(data, 'guides.json'), {}), await readJson(path.join(data, 'guides-server.json'), {})], walk = k => notes.some(l => l && l[k] && (l[k].walk > 0 || l[k].mine > 0));
      for (const g of Array.isArray(games) ? games : []) if (g && g.key && g.title && (await stat(path.join(to, 'art', g.key, 'guide.html')))) rows.push({ title: g.title, href: encodeURI(`${tag}/art/${g.key}/guide.html`), walk: walk(g.key) }); if (rows.length) await fsp.writeFile(path.join(dir, index.NAME), index.make(rows)); }
    if (!isWin) S.same = (await stat(dir)).dev === (await stat(data)).dev;
    const size = all.reduce((n, x) => n + x.st.size, 0), at = Date.now(); await writeJson(path.join(to, 'saved.json'), { app: 'UnderGOG', who, tag, at, size, games: (await readJson(path.join(data, 'library.json'), [])).length, wikis: all.filter(x => x.rel.startsWith('wikis')).length }); await put({ at, size });
    if (late && !cfg.setups) S.error = 'Everything is saved except the installers. They get added when there’s internet.';
  } catch (e) { if (!e.quiet) S.error = e.code === 'EPERM' || e.code === 'EACCES' ? 'Windows won’t let UnderGOG write there. Pick another folder.' : e.code === 'ENOSPC' ? 'That drive is full.' : e.message; }
}
async function setDir(d) { stopping = true; await (going || 0); stopping = false; await put({ dir: d, at: 0, size: 0, files: {}, setups: null, fresh: false, on: true }); await tidy(); }
// What an earlier install saved is never written over until the person has said what to do with it.
async function tidy(busyNow) {
  if (S.found || !cfg.dir) return; if (!cfg.at && !cfg.fresh) { const f = await look(cfg.dir); if (f && f.tag === tag) { S.found = f; return tell(); } }
  if (!busyNow) save();
}
const choose = d => (path.basename(d) === NAME ? d : path.join(d, NAME));

// ---- putting it back ----
async function look(dir) { const l = []; for (const n of await fsp.readdir(dir).catch(() => [])) { const j = await readJson(path.join(dir, n, 'saved.json'), null); if (j && j.app === 'UnderGOG' && j.who === who) l.push({ dir, from: path.join(dir, n), at: j.at, size: j.size, games: j.games, wikis: j.wikis, tag: j.tag }); } return l.sort((a, b) => (b.tag === tag) - (a.tag === tag) || b.at - a.at)[0] || null; }
async function find(more = []) {
  const l = [...more.filter(Boolean)]; if (isWin) for (const c of 'CDEFGHIJKLMNOPQRSTUVWXYZ') l.push(`${c}:\\${NAME}`); else for (const d of ['/mnt', '/media', '/media/' + os.userInfo().username, '/run/media/' + os.userInfo().username]) for (const n of await fsp.readdir(d).catch(() => [])) l.push(path.join(d, n, NAME)); if (process.env.UC_KEEP) l.push(process.env.UC_KEEP);
  const hits = (await Promise.all([...new Set(l)].map(look))).filter(Boolean).sort((a, b) => b.at - a.at); S.found = hits[0] || null; tell(); return S.found;
}
// Pictures and wikis go straight back. The settings wait until the next start, so nothing that is running now can write over them.
async function restore(from) {
  const j = await readJson(path.join(from, 'saved.json'), null); if (!j || j.app !== 'UnderGOG' || j.who !== who) throw new Error('There’s no saved copy for this program in that folder.');
  if (going) { stopping = true; await going; } stopping = false; S.error = null; const busy = (S.busy = { done: 0, total: 0, what: 'Putting everything back' }); tell();
  try {
    const all = await plan(from, DIRS), todo = []; for (const x of all) if (!same(x.st, await stat(path.join(data, x.rel)))) todo.push(x);
    busy.total = todo.reduce((n, x) => n + x.st.size, 0); const f = await freeSpace(data); if (f.free != null && f.free < busy.total + 1e9) throw new Error('There isn’t enough free space on this computer.');
    for (const x of todo) await copy(path.join(from, x.rel), path.join(data, x.rel), x.st, n => { busy.done += n; tick(); });
    const wait = path.join(data, 'restoring'); await fsp.rm(wait, { recursive: true, force: true });
    for (const n of SMALL) {
      const v = await readJson(path.join(from, n), null); if (v == null) continue;
      if (n === 'settings.json') { delete v.server; if (v.mode === 'server') v.mode = null; for (const [i, r] of (v.roots || []).entries()) if (!(await stat(r))) { const near = path.join(path.dirname(path.dirname(from)), path.win32.basename(r)); if (await stat(near)) v.roots[i] = near; } }   // the drive may have another letter now
      await writeJson(path.join(wait, n), v);
    }
    await writeJson(path.join(wait, 'keep.json'), { ...cfg, dir: path.dirname(from), at: j.at, size: j.size }); await fsp.writeFile(path.join(wait, 'ready'), '1');
  } finally { S.busy = null; tell(); }
}
// First thing at the next start.
async function finish(d) {
  const w = path.join(d, 'restoring'); if (!(await stat(path.join(w, 'ready')))) return false;
  for (const n of [...SMALL, 'keep.json']) if (await stat(path.join(w, n))) { await fsp.mkdir(path.dirname(path.join(d, n)), { recursive: true }); await fsp.copyFile(path.join(w, n), path.join(d, n)); }
  await fsp.rm(w, { recursive: true, force: true }); return true;
}
const halt = () => { stopping = true; };
const skip = async () => { S.found = null; await put({ fresh: true }); tell(); if (cfg.dir) save(); };
const wanted = () => !cfg.at && !cfg.fresh;
// The buttons, the same in both programs. pick asks for a folder; again starts the program anew.
const api = ({ pick, open, again }) => ({
  keepNow: () => { save(); }, keepOpen: async () => { const e = await open(cfg.dir); if (e) throw new Error('That folder can’t be opened right now.'); },
  keepOn: async on => { await put({ on: !!on }); if (on) save(); else halt(); tell(); },
  keepPick: async () => { const d = await pick('Where should the folder go? Another drive is best.'); if (d) await setDir(choose(d)); },
  keepBack: async () => { if (S.found) { await restore(S.found.from); again(); } }, keepSkip: skip,
  keepBackFrom: async () => { const d = await pick(`Pick the folder called ${NAME}`); if (!d) return; const f = (await look(d)) || (await look(path.join(d, NAME))) || (await look(path.dirname(d))); if (!f) throw new Error('There’s no saved copy for this program in that folder.'); await restore(f.from); again(); },
});
const setup = n => (cfg.dir && SETUPS.includes(n) && (cfg.files || {})[n] ? path.join(cfg.dir, n) : null);
const README = `READING A GAME'S GUIDE OR WALKTHROUGH WITHOUT UNDERGOG

Open "Game guides.html" in this folder. It lists every game. The guides are
ordinary web pages: any web browser opens them, with no UnderGOG, no server
and no internet.


PUTTING UNDERGOG BACK, WITH NO INTERNET

This folder holds everything UnderGOG needs: both installers, the pictures,
the game guides, the whole wikis you downloaded, and your settings.

On the computer that holds the games:
  1. Open UnderGOG-Server-Setup.exe. On Linux, open a terminal here and
     type:  bash UnderGOG-Server-Linux.run
  2. UnderGOG Server opens and says it found this folder.
     Click "Put everything back".
  If it doesn't find the folder, scroll to "If you ever have to reinstall"
  and choose "Put back from a folder".

On any other computer:
  1. Open UnderGOG-Setup.exe (Linux: bash UnderGOG-Linux.run). Copy it over on a USB stick, or open the
     server's address in a web browser and choose "How to use this".
  2. Choose "Connect to a server" and type the six-number code.
     The pictures, guides and wikis come from the server.

If Windows shows a blue warning, click More info, then Run anyway.
Without internet it may say it can't check the file. Choose Run.

Not in this folder: the games themselves (they are in your GOG backup),
your save games, and your screenshots.
`;
module.exports = { NAME, init, put, beside, view, save, setDir, choose, find, look, restore, finish, halt, skip, tidy, wanted, api, setup, cfg: () => cfg };
