'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const isWin = process.platform === 'win32';

async function exists(p) { try { await fsp.access(p); return true; } catch { return false; } }

async function readJson(p, fallback) {
  try { return JSON.parse((await fsp.readFile(p, 'utf8')).replace(/^\uFEFF/, '')); } catch { return fallback; }
}

// Writes via a temp file so a power cut can never leave a half-written settings file.
const writing = new Map();
function writeJson(p, data) {
  const body = JSON.stringify(data);
  const prev = writing.get(p) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    await fsp.mkdir(path.dirname(p), { recursive: true });
    const tmp = p + '.tmp';
    await fsp.writeFile(tmp, body);
    for (let i = 0; ; i++) {
      try { await fsp.rename(tmp, p); break; } catch (e) { if (i >= 5) throw e; await sleep(60 * (i + 1)); }
    }
  });
  writing.set(p, next);
  return next;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const norm = s => String(s || '').replace(/[™®©]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[™®©]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

function safeName(s) {
  let n = String(s || '').normalize('NFC').replace(/[™®©]/g, '').replace(/\s*:\s*/g, ' - ')
    .replace(/[<>"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) n += '_';
  return n || 'Game';
}

async function* walk(dir, base = '') {
  let list;
  try { list = await fsp.readdir(path.join(dir, base), { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const rel = base ? path.join(base, e.name) : e.name;
    if (e.isDirectory()) yield* walk(dir, rel);
    else if (e.isFile()) yield rel;
  }
}

async function dirSize(dir) {
  const files = [];
  for await (const f of walk(dir)) files.push(f);
  let total = 0;
  await pool(files, 32, async f => { try { total += (await fsp.stat(path.join(dir, f))).size; } catch {} });
  return total;
}

async function freeSpace(p) {
  let q = p;
  for (let i = 0; i < 20; i++) {
    try { const s = await fsp.statfs(q); return { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch {}
    const up = path.dirname(q);
    if (up === q) break;
    q = up;
  }
  return { free: null, total: null };
}

// CRC32 / Adler32 for older installers; Node supplies the rest.
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function makeHash(type) {
  type = type.toLowerCase().replace('-', '');
  if (type === 'crc32') {
    let c = 0xffffffff;
    return { update(b) { for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); }, hex: () => ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0') };
  }
  if (type === 'adler32') {
    let a = 1, d = 0;
    return { update(b) { for (let i = 0; i < b.length; i++) { a = (a + b[i]) % 65521; d = (d + a) % 65521; } }, hex: () => (((d << 16) | a) >>> 0).toString(16).padStart(8, '0') };
  }
  const h = crypto.createHash(type);
  return { update: b => h.update(b), hex: () => h.digest('hex') };
}

async function hashFile(file, type, { onBytes, ctl } = {}) {
  const h = makeHash(type);
  const s = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  for await (const chunk of s) {
    if (ctl) { await ctl.gate(); if (ctl.cancelled) { s.destroy(); throw new Cancelled(); } }
    h.update(chunk);
    onBytes && onBytes(chunk.length);
  }
  return h.hex();
}

class Cancelled extends Error { constructor() { super('Cancelled'); this.cancelled = true; } }

// Pause / resume / cancel switch that long jobs check as they go.
class Control {
  constructor() { this.cancelled = false; this.paused = false; this._wait = null; this._go = null; }
  pause() { if (!this.paused) { this.paused = true; this._wait = new Promise(r => (this._go = r)); } }
  resume() { if (this.paused) { this.paused = false; this._go(); } }
  cancel() { this.cancelled = true; this.resume(); }
  async gate() { if (this.paused) await this._wait; }
  check() { if (this.cancelled) throw new Cancelled(); }
}

function inside(root, p) {
  const r = path.resolve(root), q = path.resolve(p);
  const a = isWin ? r.toLowerCase() : r, b = isWin ? q.toLowerCase() : q;
  return b === a || b.startsWith(a.endsWith(path.sep) ? a : a + path.sep);
}

// Windows doesn't care about capitals in file names, Linux does. Finds the file a Windows program meant.
async function find(root, rel) {
  const p = path.join(root, rel); if (isWin || (await exists(p))) return p; let d = root;
  for (const n of rel.split(/[\\/]+/).filter(x => x && x !== '.')) { if (n === '..') { d = path.dirname(d); continue; } let q = path.join(d, n); if (!(await exists(q))) { const l = (await fsp.readdir(d).catch(() => [])).find(x => x.toLowerCase() === n.toLowerCase()); if (!l) return p; q = path.join(d, l); } d = q; }
  return d;
}
const OSN = isWin ? 'Windows' : 'Linux';

module.exports = { isWin, OSN, find, exists, readJson, writeJson, sleep, pool, norm, safeName, walk, dirSize, freeSpace, hashFile, Cancelled, Control, inside };
