'use strict';
// The client's side of the conversation with UnderGOG Server.
const http = require('http');
const os = require('os');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { atHome, find, PORT } = require('./net');
const { sleep } = require('./util');

const agent = new http.Agent({ keepAlive: true, maxSockets: 8 });
const enc = o => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

function request(url, { method = 'GET', headers = {}, body, timeout = 30000 } = {}) {
  return new Promise((ok, no) => {
    const q = http.request(url, { method, agent, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}) } }, ok);
    q.setTimeout(timeout, () => q.destroy(Object.assign(new Error('The server stopped answering.'), { code: 'ETIMEDOUT' })));
    q.on('error', no); q.end(body);
  });
}
async function readJson(r) {
  const l = []; for await (const b of r) l.push(b);
  let j = {}; try { j = JSON.parse(Buffer.concat(l).toString()); } catch {}
  if (r.statusCode >= 400) throw Object.assign(new Error(j.error || 'The server said no.'), { status: r.statusCode });
  return j;
}

// "DESKTOP-ABC", "192.168.1.20" or "http://…:8470" all work.
function tidy(a) {
  let s = String(a || '').trim().replace(/^https?:\/\//i, '').replace(/^\\\\/, '').split(/[\\/]/)[0];
  if (!/^[\w.-]+(:\d{1,5})?$/.test(s)) throw new Error('That address doesn’t look right. Try the name of the computer, or numbers like 192.168.1.20.');
  if (!/:\d+$/.test(s)) s += ':' + PORT;
  return 'http://' + s;
}
async function hello(address, timeout = 3500) {
  const url = tidy(address), j = await readJson(await request(url + '/ug/hello', { timeout }));
  if (j.app !== 'UnderGOG') throw new Error('Something else is running at that address.');
  return { id: j.id, name: j.name, games: j.games, url };
}
async function discover(hints = []) {
  const [cast, ...named] = await Promise.all([find(), ...hints.map(h => hello(h).catch(() => null))]), by = new Map();
  for (const s of [...cast, ...named]) if (s && !by.has(s.id)) by.set(s.id, s);
  return [...by.values()];
}
async function pair(address, code, pc) {
  const url = tidy(address);
  const j = await readJson(await request(url + '/ug/pair', { method: 'POST', body: JSON.stringify({ code, name: os.hostname(), pc }), timeout: 10000 }));
  return { id: j.id, name: j.name, token: j.token, url };
}

class Remote {
  constructor(cfg) { Object.assign(this, cfg); }
  head() { return { Authorization: 'Bearer ' + this.token }; }
  async json(p, q = {}, timeout = 60000) { return readJson(await request(`${this.url}${p}?${enc(q)}`, { headers: this.head(), timeout })); }
  // Sends a file's bytes. The server decides what to make of them.
  async put(p, q, buf) { return readJson(await request(`${this.url}${p}?${enc(q)}`, { method: 'POST', headers: this.head(), body: buf, timeout: 180000 })); }
  async post(p, o) { return readJson(await request(this.url + p, { method: 'POST', headers: this.head(), body: JSON.stringify(o), timeout: 20000 })); }
  async wiki(p, q) { const r = await this.stream('/ug/wiki', { p, q }), l = []; for await (const b of r) l.push(b); return { body: Buffer.concat(l), type: r.headers['x-type'] || 'application/octet-stream', status: +r.headers['x-status'] || 200 }; }
  async stream(p, q = {}, from = 0) {
    const r = await request(`${this.url}${p}?${enc(q)}`, { headers: { ...this.head(), ...(from ? { Range: `bytes=${from}-` } : {}) }, timeout: 45000 });
    if (r.statusCode >= 400) await readJson(r);
    if (from && r.statusCode !== 206) { r.destroy(); throw new Error('The server could not continue that download.'); }
    return r;
  }
  // Reads a file from a position onward. A dropped connection is picked up again where it stopped.
  async *read(p, q, pos, size, ctl) {
    for (let fails = 0; pos < size;) {
      try {
        const r = await this.stream(p, q, pos), stop = () => r.destroy();
        try { for await (const b of r) { pos += b.length; fails = 0; yield b; } } finally { stop(); }
        if (pos >= size) return;
        throw Object.assign(new Error('The connection dropped.'), { code: 'ECONNRESET' });
      } catch (e) {
        if (e.status || (ctl && ctl.cancelled) || ++fails > 6) throw e;
        await sleep(Math.min(15000, 1000 * 2 ** (fails - 1)));
      }
    }
  }
  async save(p, q, size, dest, onBytes) {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.${Math.random().toString(36).slice(2)}.tmp`, w = await fsp.open(tmp, 'w');
    try {
      if (size == null) { const r = await this.stream(p, q); for await (const b of r) await w.writeFile(b); } else for await (const b of this.read(p, q, 0, size)) { await w.writeFile(b); onBytes && onBytes(b.length); }
      await w.close(); await fsp.rename(tmp, dest);
    } catch (e) { await w.close().catch(() => {}); await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
    return dest;
  }
}
module.exports = { Remote, discover, pair, hello, tidy };
