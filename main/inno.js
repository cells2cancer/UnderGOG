'use strict';
// Looks inside GOG setup files (without running them) using innoextract.
const path = require('path');
const fsp = require('fs').promises;
const { run } = require('./win');
const { readJson, writeJson } = require('./util');

let exe, cacheDir, ids = null;
function init(toolPath, cache) { exe = toolPath; cacheDir = cache; }
const tag = u => `${u.name}|${u.files[0].size}|${u.size}`;

async function loadIds() { return ids || (ids = await readJson(path.join(cacheDir, 'ids.json'), {})); }

// The GOG id the installer registers in Windows. That is how "is it installed?" is matched exactly.
async function gameId(u, file) {
  if (u.pack) return null;
  const c = await loadIds(), t = tag(u);
  if (t in c) return c[t];
  try { await fsp.access(file); } catch { return null; }
  const r = await run(exe, ['-s', '--gog-game-id', '--color=0', '--progress=0', file], { timeout: 60000 });
  const m = /^\s*(\d{6,})\s*$/m.exec(r.stdout);
  if (m || r.code === 0 || /not a supported|could not determine|unsupported/i.test(r.stderr)) { c[t] = m ? m[1] : null; writeJson(path.join(cacheDir, 'ids.json'), c).catch(() => {}); return c[t]; }
  return null;
}
// Ids and file lists the server already worked out.
function seed(u, id) { if (ids && id && !ids[tag(u)]) ids[tag(u)] = id; }
const keep = async (u, c) => real(u, c) && writeJson(fileFor(u), c);
const cachedId = u => (ids ? ids[tag(u)] || null : null);

const fileFor = u => path.join(cacheDir, 'contents', tag(u).replace(/[^\w.()-]+/g, '_') + '.json');

// GOG's newest installers pack the game in a way innoextract can't list: only an icon or two shows up. Such a list says nothing about the game.
const real = (u, c) => !!(c && c.files && c.files.length && (u.pack || c.size > u.size * 0.3)), blank = new Set();

// Full list of files the installer puts in the game folder, with GOG's own checksums.
async function contents(u, file) {
  const cf = fileFor(u);
  const c = await readJson(cf, null);
  if (real(u, c)) return c;
  if (!file || blank.has(tag(u))) return null;
  // A game that is a plain zip: the zip's own list of files does the same job.
  if (u.pack) { const out = await require('./pack').list(file, u).catch(() => null); if (!real(u, out)) return null; await writeJson(cf, out).catch(() => {}); return out; }
  const r = await run(exe, ['-l', '-s', '--list-sizes', '--list-checksums', '--color=0', '--progress=0', '--no-warn-unused', file], { timeout: 180000 });
  const files = [];
  for (const line of r.stdout.split(/\r?\n/)) {
    const m = /^\s*(\d+) (MD5|SHA-?1|SHA-?256|CRC32|Adler32) (?:0x)?([0-9a-f ]+?) (app[\\/].+)$/i.exec(line);
    if (!m) continue;
    const rel = m[4].slice(4).replace(/\\/g, '/');
    files.push({ p: rel, s: Number(m[1]), t: m[2].toLowerCase().replace('-', ''), h: m[3].replace(/\s/g, '').toLowerCase() });
  }
  const out = { files, size: files.reduce((a, f) => a + f.s, 0) };
  if (!real(u, out)) { if (r.code === 0) blank.add(tag(u)); return null; }
  await writeJson(cf, out).catch(() => {});
  return out;
}

module.exports = { real, init, seed, keep, gameId, cachedId, contents, loadIds };
