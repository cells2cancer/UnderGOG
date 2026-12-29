'use strict';
// The part of UnderGOG Server that other computers talk to. Read-only: nothing here can change the GOG backup.
// The one thing a connected computer may ask for is a free game from UnderGOG's own short list, which the server then fetches and keeps beside it.
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const inno = require('./inno'), meta = require('./meta'), extras = require('./extras'), series = require('./series');
const { atHome, bare, answer, PORT } = require('./net');
const { inside } = require('./util');
const web = require('./web'), guides = require('./guides'), wikis = require('./wikis'), walk = require('./walk'), free = require('./free'), host = require('./host');

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const makeCode = () => String(crypto.randomInt(0, 1e6)).padStart(6, '0');

class Server {
  // cfg: { id, name, port, code, devices: [{ id, name, hash, at, seen }] }
  constructor(lib, cfg, save, onChange) { Object.assign(this, { lib, cfg, save, onChange }); this.active = new Map(); this.tries = []; this._rev = ''; }
  hello() { return { app: 'UnderGOG', api: 1, id: this.cfg.id, name: this.cfg.name, port: this.port, games: this.lib.games.filter(g => g.backedUp).length, guides: 1, wikis: 1, free: 1, host: 1 }; }

  async start() {
    this.http = http.createServer((q, r) => this.handle(q, r).catch(e => { if (!r.headersSent) this.json(r, 500, { error: 'Something went wrong on the server.' }); else r.destroy(); if (process.env.UC_TEST) console.error(e); }));
    this.http.requestTimeout = 60000; this.http.headersTimeout = 20000; this.http.keepAliveTimeout = 20000;
    for (let p = this.cfg.port || PORT, i = 0; ; i++) {
      try { await new Promise((ok, no) => { this.http.once('error', no); this.http.listen(p, '0.0.0.0', () => { this.http.off('error', no); ok(); }); }); this.port = p; break; } catch (e) { if (i >= 10 || e.code !== 'EADDRINUSE') throw e; p++; }
    }
    this.udp = answer(() => this.hello());
    this.bump();
  }
  stop() { try { this.http.close(); this.http.closeAllConnections(); this.udp.close(); } catch {} }

  // Clients ask for this often; it only changes when there is something new to fetch.
  bump() {
    clearTimeout(this._b); this._lib = null;
    this._b = setTimeout(() => { this._lib = null; const g = this.games(true); this._rev = sha(JSON.stringify([g, g.map(x => (meta.peek(x.key) || {}).at), (this.lib.pics || {}).have, guides.stamp(), series.stamp()])).slice(0, 16); }, 1500);
  }
  // all: also the games that aren't from GOG. An UnderGOG from before 2.7 never asks for those, because it wouldn't know how to install one.
  games(all) {
    const l = this._lib || (this._lib = this.lib.games.filter(g => !g.regId).map(({ root, dir, localBg, info, ...g }) => ({ ...g, installers: g.installers.map(u => ({ ...u, gid: inno.cachedId(u) })) })));
    return all ? l : l.filter(g => !g.other);
  }

  json(r, code, o) { const b = Buffer.from(JSON.stringify(o)); r.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': b.length, 'Cache-Control': 'no-store' }); r.end(b); }
  async body(q) { let n = 0; const l = []; for await (const b of q) { n += b.length; if (n > 4096) throw new Error('too big'); l.push(b); } return JSON.parse(Buffer.concat(l).toString() || '{}'); }
  device(q) { const b = /^Bearer ([\w-]{20,100})$/.exec(q.headers.authorization || ''), t = b ? b[1] : web.token(q); if (!t) return null; const h = sha(t); return this.cfg.devices.find(d => d.hash === h) || null; }

  seen(d) { if (Date.now() - d.seen > 30000) { d.seen = Date.now(); this.save(); this.onChange(); } }

  // browser: { name, pc, cookie } when the code was typed into the web version.
  async pair(q, r, browser) {
    const now = Date.now(); this.tries = this.tries.filter(t => now - t < 10 * 60000);
    if (this.tries.length >= 10) return this.json(r, 429, { error: 'Too many wrong codes. Wait ten minutes and try again.' });
    const b = await this.body(q), given = Buffer.from(String(b.code || '').replace(/\D/g, '').padEnd(6).slice(0, 6)), want = Buffer.from(this.cfg.code);
    if (!crypto.timingSafeEqual(given, want)) { this.tries.push(now); return this.json(r, 403, { error: 'That code doesn’t match. It’s shown in the UnderGOG Server window.' }); }
    const token = crypto.randomBytes(32).toString('base64url'), name = String((browser && browser.name) || b.name || 'Computer').replace(/[^\w .'-]/g, '').slice(0, 40) || 'Computer', pc = String((browser && browser.pc) || b.pc || '').slice(0, 64);
    this.cfg.devices = [...this.cfg.devices.filter(d => !(pc && d.pc === pc)), { id: crypto.randomUUID(), pc, name, hash: sha(token), at: now, seen: now }];
    await this.save(); this.onChange();
    if (browser) { r.setHeader('Set-Cookie', browser.cookie(token)); return this.json(r, 200, { ok: true }); }
    return this.json(r, 200, { token, ...this.hello() });
  }

  async handle(q, r) {
    const ip = bare(q.socket.remoteAddress);
    if (!atHome(ip)) return q.socket.destroy();
    const u = new URL(q.url, 'http://x'), p = u.pathname, a = k => u.searchParams.get(k) || '';
    if (await web.handle(this, q, r, u, ip)) return;
    if (p === '/ug/pair' && q.method === 'POST') return this.pair(q, r);
    // A connected computer may ask for one of the known wikis to be saved here. Browsers can't: they only have a cookie.
    if (p === '/ug/wiki-get' || p === '/ug/wiki-stop') {
      const d = q.method === 'POST' && q.headers.authorization ? this.device(q) : null, n = d && String((await this.body(q)).n || ''); if (!d || !Object.hasOwn(wikis.ALL, n)) return this.json(r, d ? 404 : 401, { error: 'Not allowed' });
      try { await (p.endsWith('get') ? wikis.start(n) : wikis.stop(n)); } catch (e) { return this.json(r, 409, { error: e.message }); } return this.json(r, 200, wikis.view());
    }
    // A connected computer may ask for one of the free games UnderGOG knows to be fetched and kept here. Browsers can't.
    if (p === '/ug/free-get' || p === '/ug/free-stop' || p === '/ug/free-check') {
      const d = q.method === 'POST' && q.headers.authorization ? this.device(q) : null, n = d && String((await this.body(q)).n || ''); if (!d || !Object.hasOwn(free.ALL, n)) return this.json(r, d ? 404 : 401, { error: 'Not allowed' });
      try { if (p.endsWith('stop')) await free.stop(n); else if (p.endsWith('check')) await free.check(this.lib.settings.roots[0], undefined, true); else await free.start(n, this.lib.settings.roots[0]); } catch (e) { return this.json(r, 409, { error: e.message }); } return this.json(r, 200, free.view());
    }
    // A connected computer may add its owner's own walkthrough to a game's guide, or take it out again. Browsers can't.
    if (p === '/ug/walk-own' || p === '/ug/walk-own-del') {
      const d = q.method === 'POST' && q.headers.authorization ? this.device(q) : null, g = d && this.lib.games.find(x => x.key === a('k') && x.backedUp !== false); if (!d || !g) return this.json(r, d ? 404 : 401, { error: 'Not allowed' });
      try {
        if (p.endsWith('del')) await guides.removeOwn(g);
        else { let n = 0; const l = []; for await (const b of q) { n += b.length; if (n > walk.OWN_MAX) throw new Error('That file is too big. The limit is 30 MB.'); l.push(b); } await guides.addOwn(g, a('n').slice(0, 120), Buffer.concat(l)); }
      } catch (e) { return this.json(r, 409, { error: e.message }); }
      this.bump(); return this.json(r, 200, { ok: true, g: guides.row(g.key) });
    }
    if (q.method !== 'GET') return this.json(r, 405, { error: 'Not allowed' });
    if (p === '/ug/hello') return this.json(r, 200, this.hello());
    const d = this.device(q);
    if (!d) return this.json(r, 401, { error: 'This computer is no longer connected. Connect again with the code.' });
    this.seen(d);
    if (p === '/ug/info') return this.json(r, 200, { ...this.hello(), rev: this._rev, reading: !!this.lib.scanning });
    if (p === '/ug/library') return this.json(r, 200, { rev: this._rev, games: this.games(!!a('o')) });
    if (p === '/ug/free') return this.json(r, 200, free.view());
    // The Luanti world this computer keeps open: whether it is, which game, and who is in it. Starting and stopping it is done here, in the server's own window.
    if (p === '/ug/host') return this.json(r, 200, host.pub());
    if (p === '/ug/wikis') return this.json(r, 200, wikis.view());
    if (p === '/ug/wiki-file') { const f = Object.hasOwn(wikis.ALL, a('n')) && wikis.file(a('n')); return f ? this.send(q, r, f) : this.json(r, 404, { error: 'That wiki isn’t on the server.' }); }
    if (p === '/ug/wiki') { const w = await wikis.page(a('p'), a('q')), b = Buffer.from(w.body); r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Type': w.type, 'X-Status': w.status, 'Content-Length': b.length }); return r.end(b); }
    if (p === '/ug/series') return this.json(r, 200, series.raw() || {});
    if (p === '/ug/assets') {
      const out = {};
      for (const key of [...this.games(true).map(g => g.key), '_series']) {
        const files = [];
        for (const n of await fsp.readdir(meta.slot(key)).catch(() => [])) if (!/^(meta\.json|custom-|shot-)|\.tmp$/.test(n)) { const s = await fsp.stat(path.join(meta.slot(key), n)).catch(() => null); if (s) files.push([n, s.size]); }
        out[key] = { m: key === '_series' ? null : meta.peek(key), files, g: key === '_series' ? null : guides.row(key) };
      }
      return this.json(r, 200, out);
    }
    if (p === '/ug/asset') {
      const key = a('k'), n = a('f');
      if (!/^[\w.-]+$/.test(n) || /^(meta\.json|custom-)/.test(n) || !(key === '_series' || this.lib.games.some(g => g.key === key))) return this.json(r, 404, { error: 'Not found' });
      const f = path.join(meta.slot(key), n);
      return inside(meta.slot(key), f) ? this.send(q, r, f) : this.json(r, 404, { error: 'Not found' });
    }
    // Files are always looked up by name in the library, never by a path someone sends.
    const g = this.lib.games.find(x => x.key === a('k') && x.dir);
    if (!g) return this.json(r, 404, { error: 'That game isn’t on the server any more.' });
    if (p === '/ug/bg') return g.localBg ? this.send(q, r, g.localBg) : this.json(r, 404, { error: 'Not found' });
    if (p === '/ug/contents') { const i = g.installers.find(x => x.name === a('n')); const c = i && !i.incomplete ? await inno.contents(i, this.lib.unitFile(g, i)).catch(() => null) : null; return this.json(r, 200, c || {}); }
    if (p === '/ug/file') {
      const f = this.lib.all(g).flatMap(x => x.files).find(x => x.name === a('f'));
      return f ? this.send(q, r, path.join(g.dir, f.rel), { device: d, game: g.title, file: f.name }) : this.json(r, 404, { error: 'That file isn’t on the server any more.' });
    }
    const x = g.extras.find(e => e.name === a('n')); if (!x) return this.json(r, 404, { error: 'That file isn’t on the server any more.' });
    const file = path.join(g.dir, x.rel);
    if (p === '/ug/extra') return this.json(r, 200, await extras.list(file));
    if (p === '/ug/entry') {
      const list = await extras.list(file), e = list.find(y => y.name === a('f')); if (!e) return this.json(r, 404, { error: 'Not found' });
      const note = { device: d, game: g.title, file: path.basename(e.name) };
      if (e.whole) return this.send(q, r, file, note);
      const s = await extras.open(file, e.name);
      r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': e.size });
      return this.track(r, s, note, e.size, 0);
    }
    return this.json(r, 404, { error: 'Not found' });
  }

  async send(q, r, file, note, more = {}) {
    let st; try { st = await fsp.stat(file); } catch { return this.json(r, 404, { error: 'That file isn’t on the server any more.' }); }
    const m = /^bytes=(\d+)-$/.exec(q.headers.range || ''), a = m ? Number(m[1]) : 0;
    if (a > st.size) { r.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return r.end(); }
    r.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size - a, 'Accept-Ranges': 'bytes', 'X-Size': st.size, ...more, ...(m ? { 'Content-Range': `bytes ${a}-${st.size - 1}/${st.size}` } : {}) });
    if (a === st.size) return r.end();
    return this.track(r, fs.createReadStream(file, { start: a, highWaterMark: 1 << 20 }), note, st.size, a);
  }
  // Streams a file out, and keeps count so the server window can show who is downloading what.
  track(r, s, note, size, from) {
    const id = note ? Symbol() : null, t = { ...note, name: note && note.device.name, size, sent: from, since: Date.now(), from };
    if (id) { this.active.set(id, t); this.onChange(); s.on('data', b => { t.sent += b.length; }); }
    const end = () => { if (id && this.active.delete(id)) { note.device.seen = Date.now(); this.onChange(); } s.destroy(); };
    r.on('close', end); s.on('error', () => { r.destroy(); end(); });
    s.pipe(r);
  }
  downloads() { return [...this.active.values()].map(t => ({ name: t.name, game: t.game, file: t.file, size: t.size, sent: t.sent, speed: (t.sent - t.from) / Math.max(1, (Date.now() - t.since) / 1000) })); }
}
module.exports = { Server, makeCode };
