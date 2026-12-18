'use strict';
// Whole wikis to read offline. Kiwix packs some wikis into one file for exactly this; a few of them cover GOG games.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { readJson, writeJson, exists, sleep, freeSpace } = require('./util');

const ALL = {
  'uesp.net_en_all': { name: 'UESP, the Elder Scrolls wiki', by: 'the Unofficial Elder Scrolls Pages', mb: 1250 },
  'stardewvalleywiki_en_all': { name: 'The Stardew Valley Wiki', by: 'the Stardew Valley Wiki', mb: 22 },
  'terraria.wiki.gg_en_all': { name: 'The Terraria Wiki', by: 'the official Terraria Wiki', mb: 1320 },
};
const CATALOG = 'https://opds.library.kiwix.org/catalog/v2/entries?count=10&name=';
let dir, net, tell = () => {}, have = {}, want = []; const errs = {}, open = new Map(), now = new Map();
async function init(d, fetcher, onChange) { dir = path.join(d, 'wikis'); net = fetcher; tell = onChange || tell; have = await readJson(path.join(dir, 'wikis.json'), {}); for (const [k, v] of Object.entries(have)) if (!(await exists(path.join(dir, v.file)))) delete have[k]; want = (await readJson(path.join(dir, 'want.json'), [])).filter(k => ALL[k]); }

// ---- reading the file ----
class Zim {
  constructor(f, size) { this.f = f; this.size = size; this.cache = new Map(); }
  static async open(file) {
    const f = await fsp.open(file, 'r'), z = new Zim(f, (await f.stat()).size), h = await z.at(0, 80);
    if (h.readUInt32LE(0) !== 0x044d495a) { await f.close(); throw new Error('This wiki file is damaged. Download it again.'); }
    z.n = h.readUInt32LE(24); z.nc = h.readUInt32LE(28); const big = o => Number(h.readBigUInt64LE(o));
    const paths = big(32); z.cp = big(48);
    // Packed blocks aren't always in order, so where each one ends is worked out from where the next thing begins.
    const cl = await z.at(z.cp, z.nc * 8); z.starts = Array.from({ length: z.nc }, (_, i) => Number(cl.readBigUInt64LE(i * 8))); z.edges = [...z.starts, paths, z.cp, big(40), big(56), big(72), z.size].filter(x => x > 0).sort((a, b) => a - b); z.main = h.readUInt32LE(64);
    z.paths = await z.at(paths, z.n * 8); z.mimes = []; let m = await z.at(big(56), 8192), p = 0; for (;;) { const e = m.indexOf(0, p); if (e < 0 || e === p) break; z.mimes.push(m.toString('utf8', p, e)); p = e + 1; }
    return z;
  }
  async at(pos, len) { const b = Buffer.alloc(Math.min(len, Math.max(0, (this.size || Infinity) - pos))); await this.f.read(b, 0, b.length, pos); return b; }
  async entry(i) {
    const pos = Number(this.paths.readBigUInt64LE(i * 8)); let b = await this.at(pos, 512), o;
    for (;;) {
      const mime = b.readUInt16LE(0), red = mime === 0xffff, s = red ? 12 : 16, e1 = b.indexOf(0, s), e2 = e1 < 0 ? -1 : b.indexOf(0, e1 + 1);
      if (e2 >= 0) { o = { i, ns: String.fromCharCode(b[3]), mime: this.mimes[mime] || '', to: red ? b.readUInt32LE(8) : null, cl: red ? 0 : b.readUInt32LE(8), bl: red ? 0 : b.readUInt32LE(12), url: b.toString('utf8', s, e1), title: b.toString('utf8', e1 + 1, e2), raw: b.slice(s, e1) }; break; }
      if (b.length > 65000) throw new Error('bad entry'); b = await this.at(pos, b.length * 4);
    }
    if (!o.title) o.title = o.url; return o;
  }
  // Entries are sorted by letter and address, so finding one takes about twenty small reads.
  async find(ns, url) {
    const want = Buffer.from(url), N = ns.charCodeAt(0); let a = 0, b = this.n - 1;
    while (a <= b) { const m = (a + b) >> 1, e = await this.entry(m), c = e.ns.charCodeAt(0) - N || Buffer.compare(e.raw, want); if (!c) return e; if (c < 0) a = m + 1; else b = m - 1; }
    return null;
  }
  async blob(e) {
    let c = this.cache.get(e.cl);
    if (!c) {
      const start = this.starts[e.cl], end = this.edges.find(x => x > start), head = (await this.at(start, 1))[0], kind = head & 15, w = head & 16 ? 8 : 4;
      const rd = (b, i) => (w === 8 ? Number(b.readBigUInt64LE(i * 8)) : b.readUInt32LE(i * 4));
      if (kind === 5) { const z = await this.at(start + 1, end - start - 1), d = await unpack(z); c = { b: d, rd, kind }; } else if (kind <= 1) c = { at: start + 1, rd, kind }; else throw new Error('This wiki is packed in a way UnderGOG can’t read yet.');
      this.cache.set(e.cl, c); if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value); c.w = w;
    }
    if (c.b) return c.b.subarray(c.rd(c.b, e.bl), c.rd(c.b, e.bl + 1));
    const t = await this.at(c.at + e.bl * c.w, c.w * 2), a = c.rd(t, 0), z = c.rd(t, 1); return this.at(c.at + a, z - a);
  }
  async get(ns, url) { let e = await this.find(ns, url); for (let i = 0; e && e.to != null && i < 8; i++) e = await this.entry(e.to); return e && { e, body: await this.blob(e) }; }
  async home() { let e = this.main < this.n ? await this.entry(this.main) : null; for (let i = 0; e && e.to != null && i < 8; i++) e = await this.entry(e.to); return e; }
  // Every page title, read once and kept in memory, for searching.
  async titles() {
    if (this._t) return this._t; return (this._t = (async () => {
      const out = [], step = 4000;
      for (let i = 0; i < this.n; i += step) {
        const k = Math.min(step, this.n - i), pos = []; for (let j = 0; j < k; j++) pos.push(Number(this.paths.readBigUInt64LE((i + j) * 8)));
        const lo = Math.min(...pos), hi = Math.max(...pos) + 2048, whole = hi - lo < 24e6 ? await this.at(lo, hi - lo) : null;
        for (let j = 0; j < k; j++) { let e; if (whole) { const b = whole, o = pos[j] - lo, mime = b.readUInt16LE(o), red = mime === 0xffff, s = o + (red ? 12 : 16), e1 = b.indexOf(0, s), e2 = b.indexOf(0, e1 + 1); if (e1 < 0 || e2 < 0) continue; e = { ns: String.fromCharCode(b[o + 3]), red, mime: this.mimes[mime] || '', url: b.toString('utf8', s, e1), title: b.toString('utf8', e1 + 1, e2) }; } else { const x = await this.entry(i + j); e = { ...x, red: x.to != null }; }
          if ((e.ns === 'C' || e.ns === 'A') && (e.red || /^text\/html/.test(e.mime))) out.push([e.title || e.url, e.url, e.ns, e.red]); }
        await new Promise(r => setImmediate(r));
      }
      return out;
    })());
  }
  async search(q) {
    const w = q.toLowerCase().trim(); if (!w) return []; const ws = w.split(/\s+/), out = [], seen = new Set();
    for (const [t, u, ns, red] of await this.titles()) { const l = t.toLowerCase().replace(/_/g, ' '); if (!ws.every(x => l.includes(x))) continue; const s = (l === w ? 0 : l.startsWith(w) ? 10 : l.endsWith(w) ? 20 : 30) + (red ? 5 : 0) + l.length / 40; out.push([s, t, u, ns]); }
    return out.sort((a, b) => a[0] - b[0]).filter(x => !seen.has(x[1]) && seen.add(x[1])).slice(0, 60).map(([, t, u, ns]) => ({ t, u, ns }));
  }
}
// Stops at the end of the packed data, even when other parts of the file follow it.
function unpack(b) {
  if (!zlib.createZstdDecompress) return Promise.reject(new Error('This version of UnderGOG is too old to read wikis. Get the newest setup.'));
  return new Promise((ok, no) => { const d = zlib.createZstdDecompress(), l = []; let got = false; d.on('data', x => { got = true; l.push(x); }); d.on('end', () => ok(Buffer.concat(l))); d.on('error', e => (got ? ok(Buffer.concat(l)) : no(e))); d.end(b); });
}

const reader = async name => { const h = have[name]; if (!h) throw new Error('That wiki isn’t on this computer yet.'); if (!open.has(name)) open.set(name, Zim.open(path.join(dir, h.file)).catch(e => { open.delete(name); throw e; })); return open.get(name); };
const CSP = "default-src uc: data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors uc:";
const shell = fs.readFileSync(path.join(__dirname, 'guides', 'wiki.html'), 'utf8');
// One page, picture or search from a wiki on this computer. Nothing is ever asked from the internet.
async function page(p, q = '') {
  const i = p.indexOf('/'), name = p.slice(0, i), rest = p.slice(i + 1), R = (body, type, status = 200) => ({ body, type, status });
  if (!Object.hasOwn(ALL, name) || !have[name]) return R('', 'text/plain', 404); const z = await reader(name);
  if (rest === '-/shell') { const h = await z.home(); return R(shell.replaceAll('%TITLE%', ALL[name].name).replace('%HOME%', h ? `../${h.ns}/${h.url.split('/').map(encodeURIComponent).join('/')}` : ''), 'text/html; charset=utf-8'); }
  if (rest === '-/find') return R(JSON.stringify(await z.search(String(q).slice(0, 100))), 'application/json');
  const r = await z.get(rest[0], rest.slice(2)); if (!r) return R('<p style="font:16px sans-serif;padding:40px">That page isn’t in this offline copy.</p>', 'text/html; charset=utf-8', 404);
  return R(r.body, r.e.mime || 'application/octet-stream');
}
const reply = ({ body, type, status }) => new Response(body, { status, headers: { 'Content-Type': type, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' } });
const note = t => reply({ body: `<body style="font:16px 'Segoe UI',sans-serif;padding:40px;background:#0e1115;color:#dbe1e8">${t}`, type: 'text/html; charset=utf-8', status: 503 });
// Answers addresses like uc://wiki/<wiki>/C/Page. The server is asked first. This computer's own copy is used when there is no server or it is off.
async function serve(u, far) {   // far: how to ask the server, when the server has this wiki
  const p = decodeURIComponent(u.pathname.slice(1)), q = u.searchParams.get('q') || '';
  if (far) try { return reply(await far(p, q)); } catch { if (!have[p.split('/')[0]]) return note('Your server isn’t answering. Check that UnderGOG Server is running, then open this wiki again.'); }
  return reply(await page(p, q));
}

// ---- downloading, which can stop and go on later ----
async function newest(name) {
  const r = await net(CATALOG + encodeURIComponent(name)); if (!r.ok) throw new Error('Kiwix isn’t answering right now. Try again later.');
  const t = await r.text(), l = [...t.matchAll(/<entry>[\s\S]*?<\/entry>/g)].map(m => m[0]).filter(e => new RegExp(`<name>${name.replace(/\./g, '\\.')}</name>`).test(e)).map(e => { const a = /<link[^>]*type="application\/x-zim"[^>]*>/.exec(e); return a && { href: (/href="([^"]+)"/.exec(a[0]) || [])[1], size: +(/length="(\d+)"/.exec(a[0]) || [])[1] || 0, fl: (/<flavour>([^<]*)/.exec(e) || [])[1] || '' }; }).filter(x => x && x.href);
  const b = l.sort((a, c) => c.size - a.size)[0]; if (!b) throw new Error('Kiwix doesn’t have that wiki right now.');
  const url = b.href.replace(/\.meta4$/, ''); if (!/^https:\/\/([\w-]+\.)*kiwix\.org\//.test(url)) throw new Error('Kiwix gave an address that doesn’t look right.'); const file = path.basename(new URL(url).pathname);
  // The catalog only knows the size roughly. The note next to the file has the exact size, a checksum, and other places that hold the same file.
  const q = await net(url + '.meta4'); if (!q.ok) throw new Error('Kiwix isn’t answering right now. Try again later.'); const m = await q.text(), size = +(/<size>(\d+)<\/size>/.exec(m) || [])[1], sum = (/<hash type="sha-256">([0-9a-f]{64})</.exec(m) || [])[1];
  if (!size || !sum) throw new Error('Kiwix gave an answer that doesn’t look right. Try again later.');
  return { urls: [url, ...[...m.matchAll(/<url [^>]*>(https:\/\/[^<]+)<\/url>/g)].map(x => x[1])], size, sum, file };
}
const shaOf = f => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f, { highWaterMark: 1 << 20 }).on('data', d => h.update(d)).on('error', no).on('end', () => ok(h.digest('hex'))); });
// src copies it from the server at home. It is the very same file, so either one can finish what the other began.
async function get(name, src) {
  if (!ALL[name] || now.has(name)) return; const job = { done: 0, total: ALL[name].mb * 1048576, stop: false }; now.set(name, job); delete errs[name]; tell();
  try {
    await wish(name, true);
    const n = src ? src.file : await newest(name); if (!/^[\w.-]+\.zim$/.test(n.file)) throw new Error('That wiki has a name that doesn’t look right.'); if (have[name] && have[name].file === n.file) return await wish(name, false); const part = path.join(dir, n.file + '.part'); job.total = n.size || job.total; let t = 0;
    for (let tries = 0; ; ) {
      let from = await fsp.stat(part).then(s => s.size, () => 0); if (from > n.size) { await fsp.rm(part); from = 0; } job.done = from;
      if (from === n.size) { if (!n.sum || (await shaOf(part)) === n.sum) break; await fsp.rm(part); if (++tries > 3) throw new Error('The wiki keeps arriving damaged. Try again later.'); continue; }
      try {
        const r = src ? await src.read(from) : await net(n.urls[tries % n.urls.length], { headers: from ? { Range: `bytes=${from}-` } : {} }); if (!r.ok) throw Object.assign(new Error('Kiwix isn’t answering right now. Try again later.'), { hard: false });
        const add = from && r.status === 206, w = await fsp.open(part, add ? 'a' : 'w'); if (!add) job.done = 0;
        try { for await (const b of r.body) { if (job.stop) { r.body.cancel && r.body.cancel().catch(() => {}); throw Object.assign(new Error('stopped'), { hard: true, quiet: true }); } await w.write(b); job.done += b.length; tries = 0; if (Date.now() - t > 500) { t = Date.now(); tell(); } } } finally { await w.close(); }
      } catch (e) { if (e.hard || ++tries > 7) throw e; await sleep(2000 * tries); }
    }
    const f = path.join(dir, n.file); const z = await Zim.open(part); await z.home(); await z.f.close(); await fsp.rename(part, f);
    const old = have[name]; have[name] = { file: n.file, size: n.size, at: Date.now() }; await writeJson(path.join(dir, 'wikis.json'), have); if (old && old.file !== n.file) { const o = open.get(name); open.delete(name); if (o) (await o).f.close(); await fsp.rm(path.join(dir, old.file), { force: true }); }
    await wish(name, false); for (const x of await fsp.readdir(dir)) if (x.endsWith('.part') && x.startsWith(name + '_')) await fsp.rm(path.join(dir, x), { force: true });
  } finally { now.delete(name); tell(); }
}
// What someone asked for is written down, so a download that was cut off by a restart or a dead connection goes on by itself.
async function wish(name, on) { want = [...want.filter(k => k !== name), ...(on ? [name] : [])]; await fsp.mkdir(dir, { recursive: true }); await writeJson(path.join(dir, 'want.json'), want); }
async function start(name, say = () => {}, src = null) {
  const v = Object.hasOwn(ALL, name) && view()[name]; if (!v || v.busy) return;
  const f = await freeSpace(path.dirname(dir)).catch(() => null), part = (await fsp.readdir(dir).catch(() => [])).find(x => x.endsWith('.part') && x.startsWith(name + '_')), got = part ? (await fsp.stat(path.join(dir, part))).size : 0;
  if (f && f.free != null && f.free < (v.size - got) * 1.1) throw new Error('There isn’t enough free space on that drive for this wiki.');
  get(name, src).then(() => say(`${v.name} is saved on this computer.`, 'ok'), e => { if (e.quiet) return; errs[name] = /ENOTFOUND|EAI_AGAIN|INTERNET|fetch failed|ERR_/i.test(e.message) ? 'No internet right now. It goes on by itself later' : e.message; say(errs[name].replace(/([^.])$/, '$1.'), 'bad'); tell(); });
}
const resume = src => { for (const k of want) if (!now.has(k)) start(k, undefined, typeof src === 'function' ? src(k) : null).catch(() => {}); };
const file = name => (Object.hasOwn(have, name) ? path.join(dir, have[name].file) : null);
const stop = async name => { const j = now.get(name); if (j) j.stop = true; delete errs[name]; await wish(name, false); tell(); };
async function remove(name) { const h = have[name]; if (!h) return; const o = open.get(name); open.delete(name); if (o) await (await o).f.close(); delete have[name]; await writeJson(path.join(dir, 'wikis.json'), have); await fsp.rm(path.join(dir, h.file), { force: true }); tell(); }
const view = () => Object.fromEntries(Object.entries(ALL).map(([k, v]) => [k, { name: v.name, size: have[k] ? have[k].size : v.mb * 1048576, file: have[k] ? have[k].file : null, ready: !!have[k], busy: now.has(k) ? { done: now.get(k).done, total: now.get(k).total } : null, error: errs[k] || null }]));
module.exports = { init, get, start, resume, page, file, busy: () => now.size > 0, stop, remove, view, serve, ALL, Zim, _: { reader, net: f => { net = f; } } };
