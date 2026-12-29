// A pretend GitHub and ContentDB for the free-games tests: small zips shaped like the real ones, served with checksums, and able to drop a connection or go down.
const http = require('http'), fs = require('fs'), crypto = require('crypto'), zlib = require('zlib');
// ---- a small zip writer, so the test needs nothing installed ----
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = [], cd = []; let at = 0;
  for (const [name, body, mode] of files) {
    const n = Buffer.from(name), raw = Buffer.from(body), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031e, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc(raw), 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(((mode || 0o644) << 16) >>> 0, 38); c.writeUInt32LE(at, 42);
    parts.push(h, n, z); cd.push(c, n); at += 30 + n.length + z.length;
  }
  const dir = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
// Bytes that look random and don't shrink in a zip, the same every run.
const noise = (n, seed) => { const l = []; for (let i = 0, got = 0; got < n; i++, got += 32) l.push(crypto.createHash('sha256').update(`${seed}:${i}`).digest()); return Buffer.concat(l).subarray(0, n); };
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), noise(6000, 5)]);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// ---- the pretend internet ----
const W = { engine: '9.9.1', files: {}, cut: new Set(), hang: new Set(), wrong: new Set(), down: new Set(), hits: [] };
function makeWorld(v, mc) {
  const top = `luanti-${v}-win64/`;
  W.engine = v;
  W.files[`luanti-${v}-win64.zip`] = zip([[top + 'bin/luanti.exe', noise(400000, 1)], [top + 'bin/libcurl.dll', noise(90000, 2)], [top + 'builtin/init.lua', `-- ${v}\n`], [top + 'builtin/game/chat.lua', 'x'.repeat(5000)], ...(v === '9.9.1' ? [[top + 'builtin/old_only.lua', 'gone later']] : [[top + 'builtin/new_only.lua', 'new']]), [top + 'fonts/Arimo-Regular.ttf', noise(120000, 3)], [top + 'doc/README.txt', 'read me'], [top + 'textures/base/pack/logo.png', noise(3000, 4)]]);
  W.files[`mineclonia-${mc}.zip`] = zip([['game.conf', `title = Mineclonia\nrelease = ${mc}\n`], ['mods/CORE/mcl_init/init.lua', '-- init ' + mc], ['mods/CORE/mcl_init/mod.conf', 'name = mcl_init'], ['menu/icon.png', noise(2000, 7)], ...(mc === '0.118.1' ? [['mods/OLD/gone_mod/init.lua', 'old mod']] : [])]);
  W.files['mineclone2-0.92.4.zip'] = zip([['LICENSE.txt', 'stray file beside the folder'], ['VoxeLibre-0.92.4/game.conf', 'title = VoxeLibre\n'], ['VoxeLibre-0.92.4/mods/CORE/mcl_core/init.lua', '-- vl'], ['VoxeLibre-0.92.4/textures/a.png', noise(150000, 8)]]);
  W.files['minetest_game-5.8.0.zip'] = zip([['minetest_game/game.conf', 'title = Minetest Game\n'], ['minetest_game/mods/default/init.lua', '-- mtg']]);
  W.mc = mc;
}
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname), B = `http://127.0.0.1:${srv.address().port}`, J = o => { const b = JSON.stringify(o); r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(b); }; W.hits.push(p);
  if (W.down.has('all')) return r.destroy();
  if (p === '/repos/luanti-org/luanti/releases/latest') { const n = `luanti-${W.engine}-win64.zip`, b = W.files[n]; return J({ tag_name: W.engine, assets: [{ name: `luanti-${W.engine}.exe`, size: 5, browser_download_url: B + '/dl/x.exe' }, { name: n, size: b.length, digest: 'sha256:' + (W.wrong.has('engine') ? '0'.repeat(64) : sha(b)), browser_download_url: B + '/dl/' + n }, { name: `luanti-${W.engine}-win32.zip`, size: 5, browser_download_url: B + '/dl/y.zip' }] }); }
  const m = /^\/api\/packages\/([\w-]+)\/([\w-]+)\/releases\/$/.exec(p);
  if (m) {
    if (W.down.has(m[2])) { r.writeHead(503); return r.end('no'); }
    const n = { mineclonia: `mineclonia-${W.mc}.zip`, mineclone2: 'mineclone2-0.92.4.zip', minetest_game: 'minetest_game-5.8.0.zip' }[m[2]], b = W.files[n], ver = /-([\d.]+)\.zip$/.exec(n)[1];
    return J([{ id: 999, name: '99.0', title: 'needs a newer Luanti', url: B + '/dl/nope.zip', size: 10, sha256: 'a'.repeat(64), min_minetest_version: { name: '99.0' }, max_minetest_version: null }, { id: 5, name: ver, title: ver + ' – Test', url: B + '/dl/' + n, size: b.length, sha256: sha(b), min_minetest_version: { name: '5.10' }, max_minetest_version: null }]);
  }
  if (p.startsWith('/dl/')) {
    const n = p.slice(4), b = W.files[n]; if (!b) { r.writeHead(404); return r.end(); }
    const g = /^bytes=(\d+)-$/.exec(q.headers.range || ''), a = g ? +g[1] : 0; r.writeHead(g ? 206 : 200, { 'Content-Length': b.length - a, ...(g ? { 'Content-Range': `bytes ${a}-${b.length - 1}/${b.length}` } : {}) });
    if (W.hang.has(n)) { W.hang.delete(n); return r.write(b.subarray(a, a + 1000)); }      // sends a little, then nothing more, and never hangs up
    if (W.cut.has(n)) { W.cut.delete(n); r.write(b.subarray(a, a + Math.floor((b.length - a) / 3))); return setTimeout(() => r.destroy(), 30); }
    if (W.slow) { let i = a; const t = setInterval(() => { if (!W.slow || i >= b.length || r.destroyed) { clearInterval(t); return r.end(b.subarray(Math.min(i, b.length))); } r.write(b.subarray(i, i + W.slow)); i += W.slow; }, 100); return; }
    return r.end(b.subarray(a));
  }
  if (/fastlane\/.*\.jpg$/.test(p)) { const f = process.env.UC_FREE_PICS && process.env.UC_FREE_PICS + '/' + p.split('/').pop(); r.writeHead(200, { 'Content-Type': 'image/jpeg' }); return r.end(f && fs.existsSync(f) ? fs.readFileSync(f) : jpg); }
  r.writeHead(404); r.end();
});

const start = () => new Promise(y => srv.listen(0, '127.0.0.1', () => { const B = `http://127.0.0.1:${srv.address().port}`; Object.assign(process.env, { UC_FREE_GITHUB: B, UC_FREE_CONTENTDB: B, UC_FREE_RAW: B }); y(B); }));
module.exports = { W, makeWorld, zip, noise, sha, start, stop: () => { srv.closeAllConnections(); srv.close(); } };
