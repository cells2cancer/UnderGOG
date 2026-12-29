'use strict';
// UnderGOG in a web browser: look through the library and download installers. Served by UnderGOG Server, same code, same home-network rule.
const path = require('path');
const fsp = require('fs').promises;
const meta = require('./meta'), guides = require('./guides'), keep = require('./keep'), wikis = require('./wikis');
const { inside } = require('./util');

const DIR = path.join(__dirname, '..', 'renderer');
const PAGE = { '/': ['web/index.html', 'text/html; charset=utf-8'], '/web/web.js': ['web/web.js', 'text/javascript; charset=utf-8'], '/web/web.css': ['web/web.css', 'text/css; charset=utf-8'], '/web/preact.js': ['vendor/preact.js', 'text/javascript; charset=utf-8'], '/web/purify.js': ['vendor/purify.js', 'text/javascript; charset=utf-8'], '/web/archivo.woff2': ['vendor/archivo.woff2', 'font/woff2'], '/web/logo.png': ['logo.png', 'image/png'] };
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'" };
const COOKIE = 'undergog';
const token = q => { const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{20,100})(?:;|$)`).exec(q.headers.cookie || ''); return m ? m[1] : null; };
const setCookie = (t, days) => `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${days * 86400}`;
// "Chrome on Android" is enough to recognise it in the server window.
function browserName(ua = '') {
  const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser', o = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return o ? `${b} on ${o}` : b;
}
const shown = g => g.backedUp && g.dir && !g.regId;
const links = (o, g) => JSON.parse(JSON.stringify(o).replace(/uc:\/\/file\/[^"]+/g, `/web/i/bg/${encodeURIComponent(g.key)}`).replace(/uc:\/\//g, '/web/i/'));

function list(lib) {
  return lib.games.filter(shown).map(g => { const r = lib.row(g); return links({ key: g.key, title: g.title, cover: r.art.cover, wide: r.art.wide || r.art.hero, genres: r.genres.length ? r.genres : [r.genre].filter(Boolean), feats: r.feats, release: r.release, added: r.added, size: g.installers.filter(u => u.kind === 'base').slice(0, 1).reduce((n, u) => n + u.size, 0) || g.size }, g); });
}
function one(lib, g) {
  const d = lib.detail(g.key);
  const w = d.wiki && wikis.view()[d.wiki]; return links({ key: g.key, title: g.title, addons: d.addons || null, walk: (d.guide || {}).walk || 0, mine: (d.guide || {}).mine || 0, hints: (d.hints || []).length, wiki: w && w.ready ? { id: d.wiki, name: w.name } : null, art: d.art, about: d.about, summary: d.summary, genres: d.genres, features: d.features, developers: d.developers, release: d.release, score: d.score, screens: d.screens, serials: d.serials, requirements: d.requirements,
    others: (g.others || []).map(u => ({ name: u.name, os: u.os, desc: u.desc, version: u.version, lang: u.lang, kind: u.kind, size: u.size, incomplete: !!u.incomplete, files: u.files.map(f => ({ name: f.name, size: f.size })) })),
    units: g.installers.map(u => ({ name: u.name, desc: u.desc, version: u.version, lang: u.lang, kind: u.kind, size: u.size, incomplete: !!u.incomplete, files: u.files.map(f => ({ name: f.name, size: f.size })) })),
    extras: g.extras.map(({ name, title, size, type }) => ({ name, title, size, type })) }, g);
}

// Returns true when the request was for the web version.
async function handle(srv, q, r, u, ip) {
  const p = u.pathname, a = k => u.searchParams.get(k) || '', lib = srv.lib;
  if (PAGE[p] && q.method === 'GET') {
    const b = await fsp.readFile(path.join(DIR, PAGE[p][0]));
    r.writeHead(200, { ...SAFE, 'Content-Type': PAGE[p][1], 'Content-Length': b.length, 'Cache-Control': p === '/web/archivo.woff2' ? 'max-age=604800' : 'no-cache' }); r.end(b); return true;
  }
  if (p === '/guide' && q.method === 'GET') {
    const b = await fsp.readFile(path.join(DIR, 'guide', 'guide.html')).catch(() => null); if (!b) return false;
    r.writeHead(200, { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'; base-uri 'none'", 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-cache' }); r.end(b); return true;
  }
  const pic = /^\/web\/help\/([a-z0-9-]+\.webp)$/.exec(p);
  if (pic && q.method === 'GET') { await srv.send(q, r, path.join(DIR, 'web', 'help', pic[1]), null, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=3600' }); return true; }
  if (!p.startsWith('/web/')) return false;
  const no = (c, t) => { srv.json(r, c, { error: t }); return true; };
  if (q.method === 'POST') {
    // Only this page itself may send the code, never another website that is open in the same browser.
    let from = ''; try { from = new URL(q.headers.origin).host; } catch {}
    if (from !== q.headers.host || !/^application\/json\b/.test(q.headers['content-type'] || '')) return no(403, 'Not allowed');
    if (p === '/web/login') { await srv.pair(q, r, { name: browserName(q.headers['user-agent']), pc: `web ${ip} ${browserName(q.headers['user-agent'])}`, cookie: t => setCookie(t, 365) }); return true; }
    if (p === '/web/logout') { const d = srv.device(q); if (d) { srv.cfg.devices = srv.cfg.devices.filter(x => x !== d); await srv.save(); srv.onChange(); } r.setHeader('Set-Cookie', setCookie('', 0)); srv.json(r, 200, {}); return true; }
    return no(404, 'Not found');
  }
  if (q.method !== 'GET') return no(405, 'Not allowed');
  const d = srv.device(q); if (!d) return no(401, 'Enter the connect code.');
  srv.seen(d);
  if (p === '/web/games') { srv.json(r, 200, { name: srv.cfg.name, games: list(lib), app: !!keep.setup('UnderGOG-Setup.exe'), lapp: !!keep.setup('UnderGOG-Linux.run') }); return true; }
  if (p === '/web/app' || p === '/web/app-linux') { const n = p === '/web/app' ? 'UnderGOG-Setup.exe' : 'UnderGOG-Linux.run', f = keep.setup(n); if (!f) return no(404, 'The installer isn’t saved on the server yet.'); await srv.send(q, r, f, { device: d, game: 'UnderGOG', file: n }, { 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename="${n}"` }); return true; }
  // A whole wiki saved on the server. Its pages can't run scripts here, so they can never act as the person reading them.
  if (p.startsWith('/web/wiki/')) {
    let w; try { w = await wikis.page(decodeURIComponent(p.slice(10)), a('q')); } catch { return no(404, 'Not found'); }
    const shell = p.endsWith('/-/shell'), b = Buffer.from(w.body);
    r.writeHead(w.status, { 'Content-Type': w.type, 'Content-Length': b.length, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, max-age=600', 'Content-Security-Policy': `default-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src ${shell ? "'unsafe-inline'" : "'none'"}; frame-ancestors 'self'; form-action 'none'; base-uri 'self'` }); r.end(b); return true;
  }
  const img = /^\/web\/i\/(art|pic|shot|bg)\/([^/]+)(?:\/([^/]+))?(?:\/(full))?$/.exec(p);
  const g = lib.games.find(x => shown(x) && x.key === (img ? decodeURIComponent(img[2]) : a('k'))); if (!g) return no(404, 'That game isn’t on the server any more.');
  if (img) {
    const n = decodeURIComponent(img[3] || ''), dir = meta.slot(g.key); let f = null;
    if (img[1] === 'bg') f = g.localBg; else if (img[1] === 'shot') f = /^\d+$/.test(n) ? await meta.screenshot(g.key, +n, !!img[4]).catch(() => null) : null;
    else if (/^[\w.-]+$/.test(n) && !/^meta\.json$/.test(n)) { f = path.join(dir, n); if (!inside(dir, f)) f = null; }
    if (!f) return no(404, 'Not found');
    const type = { png: 'image/png', webp: 'image/webp', gif: 'image/gif' }[path.extname(f).slice(1).toLowerCase()] || 'image/jpeg';
    await srv.send(q, r, f, null, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' }); return true;
  }
  if (p === '/web/game') { srv.json(r, 200, one(lib, g)); return true; }
  if (p === '/web/guide') {
    const f = await guides.ensure(g);
    await srv.send(q, r, f, null, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache', 'Content-Security-Policy': "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }); return true;
  }
  if (p === '/web/get') {
    const i = lib.all(g).flatMap(x => x.files).find(x => x.name === a('f')), x = !i && g.extras.find(e => e.name === a('f')), rel = i || x; if (!rel) return no(404, 'That file isn’t on the server any more.');
    const name = path.basename(rel.name), ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_');
    await srv.send(q, r, path.join(g.dir, rel.rel), { device: d, game: g.title, file: name }, { 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}` }); return true;
  }
  return no(404, 'Not found');
}
module.exports = { handle, token };
