'use strict';
// Game details and artwork from GOG's public pages, kept on disk so the library works offline.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { readJson, writeJson, exists, norm, sleep, pool } = require('./util');

let dir, net, trim = b => b;
const mem = new Map();
function init(d, fetcher, trimmer) { dir = d; net = fetcher; if (trimmer) trim = trimmer; }

const fix = u => (u ? (u.startsWith('//') ? 'https:' + u : u) : null);
const gdb = (o, f = '', ext = 'jpg') => (o && o.url_format ? o.url_format.replace('{formatter}', f).replace('{ext}', ext) : null);
const okUrl = u => { try { const h = new URL(u).hostname; return /(^|\.)(gog\.com|gog-statics\.com)$/.test(h); } catch { return false; } };

async function getJson(url, headers = {}) {
  for (let i = 0; i < 3; i++) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 60000);
    try {
      const r = await net(url, { signal: c.signal, headers: { Accept: 'application/json', ...headers } });
      if (r.status === 404 || r.status === 400) return null;
      if (r.ok) return await r.json();
      if (r.status !== 429 && r.status < 500) return null;
    } catch (e) { if (i === 2) throw e; } finally { clearTimeout(t); }
    if (i < 2) await sleep(1200 * (i + 1));
  }
  throw new Error('GOG is not answering');
}

// Image size without decoding: enough for JPEG and PNG.
function dims(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return [0, 0];
}

async function getImage(url) {
  if (!url || !okUrl(url)) return null;
  const c = new AbortController(), t = setTimeout(() => c.abort(), 40000);
  try {
    const r = await net(url, { signal: c.signal });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length < 200) return null;
    const [w, h] = dims(b);
    return { b, w, h, ext: b[0] === 0x89 ? 'png' : b[0] === 0xff ? 'jpg' : 'webp' };
  } catch { return null; } finally { clearTimeout(t); }
}

const slot = key => path.join(dir, encodeURIComponent(key).replace(/\*/g, '_'));

async function saveArt(key, name, urls, good, old) {
  if (old && (await exists(path.join(slot(key), old)))) return old;
  let best = null;
  for (const u of urls) {
    const img = await getImage(u);
    if (!img) continue;
    if (!best || img.w > best.w) best = img;
    if (good(img)) break;
  }
  if (!best) return null;
  const d = slot(key);
  await fsp.mkdir(d, { recursive: true });
  const f = `${name}.${best.ext}`;
  let b = best.b;
  if (name === 'logo') { b = trim(b); if (!b) return null; }       // cut the empty margins; skip logos that aren't see-through
  await fsp.writeFile(path.join(d, f), b);
  return f;
}

async function load(key) {
  if (mem.has(key)) return mem.get(key);
  const m = await readJson(path.join(slot(key), 'meta.json'), null);
  if (m) mem.set(key, m);
  return m;
}
const peek = key => mem.get(key) || null;
// Details are looked at again every week so new versions on GOG get noticed. Artwork already saved is kept.
// A game that isn't from GOG is looked at again only when its own description file has changed.
const fresh = (m, g) => (g && g.other ? !!(m && m.v === 2 && (!g.dir || m.stamp === g.stamp)) : !!(m && m.v === 2 && m.complete && m.os && m.lin != null && Date.now() - m.at < 7 * 864e5));

// Games that aren't from GOG bring their own details and pictures, in their folder in the backup. Nothing is asked from the internet.
async function fromFolder(game) {
  const key = game.key, old = await load(key), i = game.info; if (!game.dir || !i) return old;
  const d = slot(key), src = path.join(game.dir, '!art'); await fsp.mkdir(d, { recursive: true });
  const put = async (from, to) => { try { await fsp.copyFile(path.join(src, from), path.join(d, to)); return to; } catch { return null; } };
  const art = {}; for (const [k, f] of Object.entries(i.art || {})) { const n = await put(f, k + path.extname(f).toLowerCase()); if (n) art[k] = n; }
  const screens = []; for (const f of i.screens || []) { const u = `undergog:${key}/${f}`; if (await put(f, picName(u))) screens.push({ t: u, f: u }); }
  const os = ['windows', 'linux'].filter(o => (o === 'windows' ? game.installers.length : (game.others || []).some(u => u.os === o)));
  const m = {
    v: 2, id: null, at: Date.now(), stamp: game.stamp, complete: true, art, summary: i.summary, description: i.description, changelog: game.changelog || '', features: i.features, tags: i.tags, genres: i.genres, developers: i.developers, publishers: i.publishers,
    release: i.release, series: null, steam: [], score: null, sizeMB: null, dos: false, copyright: i.copyright, os, osAsked: true, lin: 0, linAsked: true, requirements: i.requirements.length ? [{ type: 'minimum', rows: i.requirements }] : [], links: i.links, screens, videos: [], latest: [], goodies: [],
  };
  mem.set(key, m); await writeJson(path.join(d, 'meta.json'), m);
  return m;
}

async function findId(title) {
  const j = await getJson('https://catalog.gog.com/v1/catalog?limit=10&locale=en-US&countryCode=US&currencyCode=USD&productType=in:game,pack&query=like:' + encodeURIComponent(title));
  const hit = ((j && j.products) || []).find(p => norm(p.title) === norm(title));
  return hit ? String(hit.id) : null;
}

const names = a => (Array.isArray(a) ? a : a ? [a] : []).map(x => (typeof x === 'string' ? x : x.name && typeof x.name === 'object' ? x.name['en-US'] || x.name['*'] : x.name)).filter(Boolean);

async function fetchMeta(game, { force = false, altId = null } = {}) {
  if (game.other) return fromFolder(game);
  const key = game.key;
  const old = await load(key);
  if (old && !force && fresh(old)) return old;
  let id = game.id || altId || (old && old.id);
  if (!id) id = await findId(game.title);
  const m = { v: 2, id, at: Date.now(), art: (old && old.art) || {}, complete: false };

  let g = null, v2 = null, p = null;
  if (id) {
    [g, v2, p] = await Promise.all([
      getJson(`https://gamesdb.gog.com/platforms/gog/external_releases/${id}`),
      getJson(`https://api.gog.com/v2/games/${id}?locale=en-US`),
      getJson(`https://api.gog.com/products/${id}?expand=description,downloads,screenshots,videos,changelog&locale=en-US`),
    ]);
    // Packs and delisted editions sometimes have no art of their own; the game inside them does.
    if ((!g || !g.game || !g.game.vertical_cover) && altId && altId !== id) g = (await getJson(`https://gamesdb.gog.com/platforms/gog/external_releases/${altId}`)) || g;
  }
  const gg = (g && g.game) || {}, L = (v2 && v2._links) || {}, E = (v2 && v2._embedded) || {}, I = (p && p.images) || {};
  const href = k => (L[k] && fix(L[k].href)) || null;

  m.summary = (g && g.summary && (g.summary['en-US'] || g.summary['*'])) || '';
  m.description = (v2 && v2.description) || (p && p.description && p.description.full) || '';
  m.changelog = (p && p.changelog) || '';
  m.features = names(E.features).filter(f => !/achievement|cloud save|overlay|leaderboard|galaxy/i.test(f));
  m.tags = names(E.tags).slice(0, 24);
  m.genres = names(gg.genres);
  m.developers = names(E.developers).length ? names(E.developers) : names(gg.developers);
  m.publishers = names(E.publishers || E.publisher).length ? names(E.publishers || E.publisher) : names(gg.publishers);
  m.release = (E.product && E.product.globalReleaseDate) || gg.first_release_date || (p && p.release_date) || null;
  m.series = (E.series && E.series.name) || null;
  m.steam = (gg.releases || []).filter(r => r.platform_id === 'steam').map(r => String(r.external_id));
  m.score = gg.aggregated_rating || null;
  m.sizeMB = (v2 && v2.size) || null;
  m.dos = !!(v2 && v2.isUsingDosBox);
  m.copyright = (v2 && v2.copyrights) || '';
  // Which systems GOG sells it for. Unknown when GOG didn't answer, so it gets asked again, but not forever.
  const sys = (E.supportedOperatingSystems || []).map(o => o.operatingSystem && o.operatingSystem.name).filter(Boolean), can = (p && p.content_system_compatibility) || {};
  m.os = v2 || p ? ['windows', 'osx', 'linux'].filter(x => (sys.length ? sys.includes(x) : can[x])) : (old && old.os) || (old && old.osAsked ? [] : undefined); m.osAsked = true;
  // How much the Linux version would add to a backup, in English.
  m.lin = p || v2 ? ((p && p.downloads && p.downloads.installers) || []).filter(x => x.os === 'linux' && (!x.language || x.language === 'en')).reduce((n, x) => n + (Number(x.total_size) || 0), 0) : old && old.lin != null ? old.lin : old && old.linAsked ? 0 : undefined; m.linAsked = true;
  const win = (E.supportedOperatingSystems || []).find(o => o.operatingSystem && o.operatingSystem.name === 'windows');
  m.requirements = win ? (win.systemRequirements || []).map(r => ({ type: r.type, rows: (r.requirements || []).map(x => [x.name, x.description]) })) : [];
  m.links = { store: href('store') || (p && p.links && p.links.product_card) || null, forum: href('forum') || (p && p.links && p.links.forum) || null, support: href('support') || null };
  m.screens = ((p && p.screenshots) || []).map(s => { const base = fix(s.formatter_template_url); return base ? { t: base.replace('{formatter}', 'ggvgm').replace(/\.png$/, '.jpg'), f: base.replace('{formatter}', 'ggvgl_2x').replace(/\.png$/, '.jpg') } : null; }).filter(Boolean);
  if (!m.screens.length) m.screens = (gg.screenshots || []).map(s => ({ t: gdb(s, '_ggvgm'), f: gdb(s) })).filter(s => s.t);
  const vids = (gg.videos || []).filter(x => x.provider === 'youtube').map(x => ({ id: x.video_id, name: x.name || 'Video' }));
  m.videos = vids.slice(0, 8);
  const dl = p && p.downloads;
  m.latest = ((dl && dl.installers) || []).filter(x => x.os === 'windows').map(x => ({ name: x.name, lang: x.language, version: x.version }));
  m.goodies = ((dl && dl.bonus_content) || []).map(b => ({ name: b.name, type: b.type }));

  const img = fix(game.image) || fix(p && p.images && p.images.logo && p.images.logo.replace(/_glx_logo\.jpg$/, ''));
  const art = {}, keep = force ? {} : m.art;
  art.cover = await saveArt(key, 'cover', [gdb(gg.vertical_cover), href('boxArtImage'), gdb(gg.vertical_cover, '_glx_vertical_cover')], i => i.w >= 340 && i.h > i.w, keep.cover);
  art.hero = await saveArt(key, 'hero', [gdb(gg.background), href('galaxyBackgroundImage'), href('backgroundImage'), fix(I.background), game.bg ? fix(game.bg) + '.jpg' : null], i => i.w >= 1400, keep.hero);
  art.logo = await saveArt(key, 'logo', [gdb(gg.logo, '', 'png'), href('logo')], i => i.ext === 'png', keep.logo);
  art.icon = await saveArt(key, 'icon', [gdb(gg.square_icon, '_glx_square_icon_v2'), href('icon'), fix(I.sidebarIcon2x), fix(I.icon)], () => true, keep.icon);
  art.wide = await saveArt(key, 'wide', [img && /\.(jpg|png)$/.test(img) ? img : img ? img + '_product_630.jpg' : null, fix(I.logo2x), fix(I.logo)], i => i.w >= 390, keep.wide);
  for (const k of Object.keys(art)) if (art[k]) m.art[k] = art[k];
  // If GOG drops something it used to list (a delisted game, say), keep the copy already saved.
  if (old) for (const k of Object.keys(old)) { const e = m[k]; if (e == null || e === '' || (Array.isArray(e) && !e.length)) m[k] = old[k]; }
  if (old && old.links) for (const k of Object.keys(old.links)) m.links[k] = m.links[k] || old.links[k];
  m.complete = !!(g || v2 || p) || !!(old && old.complete);
  mem.set(key, m);
  await writeJson(path.join(slot(key), 'meta.json'), m);
  return m;
}

// ---- every picture a game page shows, saved ahead of time so it is there with no internet ----
const picName = u => 'p-' + crypto.createHash('sha1').update(u).digest('hex').slice(0, 20) + '.img';
let fromServer = null, isServers = () => true;                          // set when a server supplies the pictures instead of GOG
const useServer = (fn, whose) => { fromServer = fn; isServers = whose || (() => true); };
async function adopt(key, m) { if (!m) return; mem.set(key, m); await writeJson(path.join(slot(key), 'meta.json'), m); }
const picUrl = new Map();                         // file name -> address, for pictures not saved yet
let gone = null;
const loadGone = async () => gone || (gone = new Set(await readJson(path.join(dir, 'gone.json'), [])));
const unesc = s => s.replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').trim();

// Points the pictures inside a description at the saved copies.
function localize(key, html) {
  if (!html) return '';
  return String(html).replace(/<video\b[^>]*?\bposter\s*=\s*(["'])(.*?)\1[^>]*>[\s\S]*?<\/video>/gi, '<img src="$2">')
    .replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi, (all, a, q, src) => {
      const u = fix(unesc(src)).replace(/^http:/, 'https:');
      if (!okUrl(u)) return all;
      const n = picName(u); picUrl.set(n, u);
      return `${a}"uc://pic/${encodeURIComponent(key)}/${n}"`;
    });
}
function picturesOf(game) {
  const m = mem.get(game.key) || {}, small = [], big = [], text = [m.description, game.changelog, m.changelog].map(h => localize(game.key, h)).join('');
  for (const s of m.screens || []) { if (s.t) small.push(s.t); if (s.f) big.push(s.f); }
  for (const x of text.matchAll(/uc:\/\/pic\/[^/"]+\/(p-[0-9a-f]+\.img)/g)) big.push(picUrl.get(x[1]));
  return { small: [...new Set(small)], big: [...new Set(big)] };
}
async function savePicture(key, url) {
  const f = path.join(slot(key), picName(url));
  if (await exists(f)) return f;
  if (!okUrl(url)) return null;
  if (fromServer && isServers(key)) return fromServer(key, picName(url), f);
  const c = new AbortController(), t = setTimeout(() => c.abort(), 240000);
  try {
    const r = await net(url, { signal: c.signal });
    if ([400, 403, 404, 410].includes(r.status)) { (await loadGone()).add(picName(url)); writeJson(path.join(dir, 'gone.json'), [...gone]).catch(() => {}); return null; }
    if (!r.ok) throw new Error('GOG is not answering');
    const b = Buffer.from(await r.arrayBuffer());
    if (!b.length) return null;
    await fsp.mkdir(slot(key), { recursive: true });
    const tmp = `${f}.${Math.random().toString(36).slice(2)}.tmp`;
    await fsp.writeFile(tmp, b); await fsp.rename(tmp, f);
    return f;
  } finally { clearTimeout(t); }
}
const picLink = (key, url) => { if (!url || !okUrl(url)) return null; const n = picName(url); picUrl.set(n, url); return `uc://pic/${encodeURIComponent(key)}/${n}`; };
const savePic = (key, name) => (picUrl.has(name) ? savePicture(key, picUrl.get(name)) : null);

// Saves whatever is missing for the whole library. Small screenshots first, so every page fills in early.
async function saveAll(games, onStep) {
  await loadGone();
  const jobs = [[], []]; let have = 0;
  await pool(games, 8, async g => {
    await load(g.key);
    const there = new Set(await fsp.readdir(slot(g.key)).catch(() => [])), p = picturesOf(g);
    [p.small, p.big].forEach((l, k) => l.forEach(u => { const n = picName(u); if (gone.has(n)) return; if (there.has(n)) have++; else jobs[k].push([g.key, u]); }));
    for (const f of there) if (/^shot-\d+/.test(f) || /\.tmp$/.test(f)) fsp.rm(path.join(slot(g.key), f), { force: true }).catch(() => {});
  });
  const todo = jobs.flat(); let total = have + todo.length, bad = 0, failed = 0;
  onStep(have, total);
  await pool(todo, 3, async ([key, u]) => {
    if (bad >= 8) { failed++; return; }           // no internet: stop, and pick up where it left off later
    try { if (await savePicture(key, u)) have++; else total--; bad = 0; } catch { bad++; failed++; }
    onStep(have, total);
  });
  return { have, total, failed };
}

async function screenshot(key, i, full) {
  const m = await load(key), s = m && m.screens && m.screens[i];
  if (!s) return null;
  const small = () => savePicture(key, s.t).catch(() => null);
  return full ? (await savePicture(key, s.f).catch(() => null)) || small() : small();
}

async function setCustom(key, kind, src) {
  const d = slot(key);
  await fsp.mkdir(d, { recursive: true });
  const f = `custom-${kind}-${Date.now()}${path.extname(src).toLowerCase()}`;
  await fsp.copyFile(src, path.join(d, f));
  return f;
}

module.exports = { useServer, adopt, init, load, peek, fresh, fetchMeta, slot, screenshot, setCustom, localize, saveAll, savePic, picLink, savePicture, getJson };
