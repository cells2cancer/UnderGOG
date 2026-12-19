'use strict';
// Save-game backups. Save folders are found by looking in the usual places on this PC.
const fsp = require('fs').promises;
const path = require('path');
const os = require('os');
const { exists, walk, pool, safeName, dirSize } = require('./util');
const { loose } = require('./series');

const dirs = async d => (await fsp.readdir(d, { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory()).map(e => e.name);

// Looks for folders named after the game in Documents, Saved Games and AppData, and for a saves folder beside the game itself.
async function detect(install, title, makers = []) {
  const h = os.homedir(), docs = process.env.UC_DOCUMENTS || path.join(h, 'Documents'), local = process.env.LOCALAPPDATA || path.join(h, 'AppData', 'Local');
  const want = loose(title), found = [], maker = new Set(makers.map(loose).filter(x => x.length > 2));
  const hit = n => { const x = loose(n.replace(/([a-z])([A-Z0-9])/g, '$1 $2')), y = loose(n); return !!x && [x, y].some(v => v === want || v.replace(/ /g, '') === want.replace(/ /g, '')); };
  for (const base of [docs, path.join(docs, 'My Games'), path.join(h, 'Saved Games'), local, path.join(path.dirname(local), 'LocalLow'), process.env.APPDATA || path.join(h, 'AppData', 'Roaming'), ...(process.platform === 'win32' ? [] : [process.env.XDG_DATA_HOME || path.join(h, '.local', 'share'), process.env.XDG_CONFIG_HOME || path.join(h, '.config')]), ...require('./win').homes().flatMap(u => ['Documents', 'Documents/My Games', 'Saved Games', 'AppData/Local', 'AppData/LocalLow', 'AppData/Roaming'].map(x => path.join(u, x)))]) {
    for (const n of await dirs(base)) {
      if (hit(n)) found.push(path.join(base, n));
      else if (maker.has(loose(n))) for (const m of await dirs(path.join(base, n))) if (hit(m)) found.push(path.join(base, n, m));
    }
  }
  for (const a of ['', ...(await dirs(install.path))]) { const b = path.join(install.path, a); for (const n of await dirs(b)) if (/^(saves?|save ?games?|saved ?games?)$/i.test(n)) found.push(path.join(b, n)); }
  const out = [];
  for (const d of [...new Set(found)]) { const n = await dirSize(d); if (n > 0 && n < 1073741824) out.push({ dir: d }); }   // skip empty ones and anything too big to be saves
  return out.slice(0, 6);
}

const stamp = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`; };

async function copyTree(from, to) {
  const files = [];
  for await (const f of walk(from)) files.push(f);
  await pool(files, 8, async f => { const d = path.join(to, f); await fsp.mkdir(path.dirname(d), { recursive: true }); await fsp.copyFile(path.join(from, f), d); const s = await fsp.stat(path.join(from, f)); await fsp.utimes(d, s.atime, s.mtime); });
  return files.length;
}

async function backup(store, title, dirs, note = '', keep = 10) {
  const home = path.join(store, safeName(title)), name = stamp(new Date()) + (note ? ` (${note})` : ''), to = path.join(home, name);
  let n = 0;
  const map = [];
  for (const [i, d] of dirs.entries()) {
    if (!(await exists(d))) continue;
    const c = await copyTree(d, path.join(to, String(i)));
    if (c) { n += c; map.push({ i, dir: d }); }
  }
  if (!n) { await fsp.rm(to, { recursive: true, force: true }); return null; }
  await fsp.writeFile(path.join(to, 'saves.json'), JSON.stringify({ title, map, files: n }, null, 1));
  const all = await list(store, title);
  for (const old of all.filter(b => !b.name.includes('(')).slice(keep)) await fsp.rm(path.join(home, old.name), { recursive: true, force: true });
  return { name, files: n };
}

async function list(store, title) {
  const home = path.join(store, safeName(title));
  let l = [];
  try { l = await fsp.readdir(home); } catch { return []; }
  const out = [];
  for (const n of l) { try { const j = JSON.parse(await fsp.readFile(path.join(home, n, 'saves.json'), 'utf8')); out.push({ name: n, files: j.files }); } catch {} }
  return out.sort((a, b) => b.name.localeCompare(a.name));
}

async function restore(store, title, name) {
  const from = path.join(store, safeName(title), path.basename(name));
  const j = JSON.parse(await fsp.readFile(path.join(from, 'saves.json'), 'utf8'));
  await backup(store, title, j.map.map(m => m.dir), 'before restore');
  let n = 0;
  for (const m of j.map) n += await copyTree(path.join(from, String(m.i)), m.dir);
  return n;
}

module.exports = { detect, backup, list, restore };
