'use strict';
// Games that come as a plain zip instead of a GOG installer: what is inside one, putting it in the game's folder, and taking it out again.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const yauzl = require('yauzl');
const { readJson, writeJson, inside, isWin, pool, sleep } = require('./util');

const NOTE = '.undergog-files.json';       // which files each package put in the game's folder
const open = file => new Promise((ok, no) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? no(e) : ok(z))));
const junk = n => /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i.test(n);
const parts = n => String(n || '').split(/[\\/]+/).filter(s => s && s !== '.' && s !== '..').map(s => s.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || '_');
const at = (dir, p) => path.join(dir, ...p.split('/'));

// Every file in the zip and where it goes. "into" names a place inside the game. "anchor" is a file that marks the top of what is wanted
// (bin/luanti.exe, game.conf): whatever folder the zip wraps around it is dropped. Without one, a zip that keeps everything in one folder loses that folder.
async function read(file, u) {
  const z = await open(file);
  try {
    const l = await new Promise((ok, no) => { const a = []; z.on('entry', e => { if (!/\/$/.test(e.fileName) && !junk(e.fileName)) a.push(e); z.readEntry(); }); z.on('end', () => ok(a)); z.on('error', no); z.readEntry(); });
    const names = l.map(e => parts(e.fileName)), into = parts(u.into), seen = new Set(), rows = [], low = a => a.join('/').toLowerCase();
    const mark = parts(u.anchor), hit = mark.length ? names.filter(n => n.length >= mark.length && low(n.slice(-mark.length)) === low(mark)).sort((a, b) => a.length - b.length)[0] : null;
    const pre = hit ? hit.slice(0, -mark.length) : names.length > 0 && names.every(n => n.length > 1 && n[0] === names[0][0]) ? [names[0][0]] : [];
    l.forEach((e, i) => { const n = names[i]; if (n.length <= pre.length || low(n.slice(0, pre.length)) !== low(pre)) return; const p = [...into, ...n.slice(pre.length)].join('/'), k = p.toLowerCase(); if (seen.has(k)) return; seen.add(k); rows.push({ e, p, s: e.uncompressedSize, h: (e.crc32 >>> 0).toString(16).padStart(8, '0') }); });
    return { z, rows };
  } catch (e) { z.close(); throw e; }
}

// The same kind of list a GOG installer gives: path, size and checksum of every file. Verify and Repair work from it.
async function list(file, u) {
  const { z, rows } = await read(file, u); z.close();
  return { files: rows.map(({ p, s, h }) => ({ p, s, t: 'crc32', h })), size: rows.reduce((n, r) => n + r.s, 0) };
}

async function extract(file, u, dir, onBytes) {
  const { z, rows } = await read(file, u), made = new Set();
  try {
    await pool(rows, 4, async r => {
      const d = at(dir, r.p); if (!inside(dir, d)) return;
      const up = path.dirname(d); if (!made.has(up)) { await fsp.mkdir(up, { recursive: true }); made.add(up); }
      // Straight into place. A virus scanner may hold a file for a moment, so a refusal gets a few more tries.
      for (let i = 0; ; i++) {
        let n = 0;
        try {
          await new Promise((ok, no) => z.openReadStream(r.e, (err, rs) => {
            if (err) return no(err);
            const ws = fs.createWriteStream(d);
            rs.on('data', b => { n += b.length; onBytes && onBytes(b.length); }); rs.on('error', e => { ws.destroy(); no(e); }); ws.on('error', e => { rs.destroy(); no(e); });
            ws.on('close', ok); rs.pipe(ws);
          }));
          break;
        } catch (e) { onBytes && onBytes(-n); if (i >= 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e; await sleep(200 * (i + 1)); }
      }
      const mode = (r.e.externalFileAttributes >>> 16) & 0o777; if (!isWin && mode & 0o111) await fsp.chmod(d, mode | 0o600).catch(() => {});
    });
  } finally { z.close(); }
  return rows.map(r => r.p);
}

const noted = async dir => { const j = await readJson(path.join(dir, NOTE), null); return j && j.v === 1 && j.units && typeof j.units === 'object' ? j : { v: 1, units: {} }; };
const files = async dir => [...new Set(Object.values((await noted(dir)).units).flat().filter(p => typeof p === 'string'))];
async function drop(dir, list) { let n = 0; for (const p of list) { const f = at(dir, parts(p).join('/')); if (!inside(dir, f) || f === dir) continue; try { await fsp.rm(f); n++; } catch {} } return n; }
// Folders left with nothing in them go too. The game's own folder stays.
async function prune(dir, top = true) {
  let left = 0;
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) { if (e.isDirectory()) { if (await prune(path.join(dir, e.name), false)) left++; } else left++; }
  if (!left && !top) await fsp.rmdir(dir).catch(() => { left = 1; });
  return left;
}
// After a package is in place. Files its older version had and this one doesn't are taken away, so nothing stale is left to confuse the game.
async function settle(dir, name, now) {
  const j = await noted(dir), old = Array.isArray(j.units[name]) ? j.units[name] : []; j.units[name] = now;
  const keep = new Set(Object.values(j.units).flat().map(p => String(p).toLowerCase())), stale = old.filter(p => !keep.has(String(p).toLowerCase()));
  if (stale.length) { await drop(dir, stale); await prune(dir); }
  await writeJson(path.join(dir, NOTE), j);
}
// Uninstall: only what the packages brought. Worlds, saves, settings and anything else the game made stay where they are.
async function remove(dir, more = []) {
  const n = await drop(dir, [...new Set([...(await files(dir)), ...more])]);
  await fsp.rm(path.join(dir, NOTE), { force: true }); await prune(dir);
  return n;
}

module.exports = { list, extract, settle, remove, files, NOTE };
