'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { pool, norm, readJson, writeJson } = require('./util');
const { loadManifest, parseInfo } = require('./manifest');

const lower = s => String(s || '').toLowerCase();
const PACKAGE = /^(setup|patch|gog)[_ -].*\.exe$/i;
const SKIP_EXT = new Set(['.tmp', '.part', '.bak', '.md5', '.xml', '.dat', '.log', '.ini', '.db']);

function pretty(s) {
  return String(s || '').replace(/\.(zip|rar|7z|pdf|exe|mp4|avi|mkv|mov|wmv|jpg|png|iso)$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/(^|\s)([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

function extraType(name, desc, declared) {
  const t = lower(`${desc} ${name} ${declared}`).replace(/_/g, ' ');
  if (/soundtrack|\bost\b|\bmusic\b|\bmp3\b|\bflac\b|\bwav\b|\baudio/.test(t)) return 'audio';
  if (/\.(mp4|avi|mkv|mov|wmv|webm|m4v)\b|video|trailer|making of|documentary|\bmovie/.test(t)) return 'video';
  if (/manual|guide|\bref(erence)?\s?cards?\b|handbook|\bmaps?\b|\bbooks?\b|booklet|\bcomics?\b|lore|walkthrough|cluebook|hint|novel|journal|\.pdf\b|quick ?start|document|readme|\btext/.test(t)) return 'docs';
  if (/art|wallpaper|avatar|poster|concept|image|sketch|render|paper ?craft|icon|photo/.test(t)) return 'art';
  return 'other';
}

async function listFiles(dir) {
  const out = [], subs = [];
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) (e.isDirectory() ? subs : out).push(e.name);
  return { files: out, subs };
}

async function firstImage(dir, depth = 0) {
  if (depth > 6) return null;
  let l;
  try { l = await listFiles(dir); } catch { return null; }
  const hit = l.files.find(f => /\.(jpe?g|png|webp)$/i.test(f));
  if (hit) return path.join(dir, hit);
  for (const s of l.subs) { const r = await firstImage(path.join(dir, s), depth + 1); if (r) return r; }
  return null;
}

// Groups setup_x.exe with its setup_x-1.bin, -2.bin ... parts.
function groupPackages(files) {
  const exes = files.filter(f => /\.exe$/i.test(f.name));
  const used = new Set(), packs = [];
  for (const e of exes) {
    const stem = lower(e.name.slice(0, -4));
    const parts = files.filter(f => /\.(bin|\d{3})$/i.test(f.name) && lower(f.name).startsWith(stem) && /^-\d+[a-z]?\.\w+$/i.test(f.name.slice(stem.length)));
    parts.sort((a, b) => parseInt(/-(\d+)/.exec(a.name.slice(stem.length))[1]) - parseInt(/-(\d+)/.exec(b.name.slice(stem.length))[1]));
    if (!PACKAGE.test(e.name) && !parts.length) continue;
    [e, ...parts].forEach(f => used.add(f.name));
    packs.push({ name: e.name, files: [e, ...parts] });
  }
  return { packs, rest: files.filter(f => !used.has(f.name)) };
}

const cleanDesc = d => String(d || '').replace(/\s*\(Part \d+ of \d+\)\s*$/i, '').trim();

function classify(pack, meta, gameTitle) {
  const n = lower(pack.name);
  if (/^patch[_ -]/.test(n)) return 'patch';
  const d = norm(cleanDesc(pack.desc));
  if (d) {
    if (d === norm(gameTitle)) return 'base';
    if ((meta.dlcTitles || []).some(t => { const x = norm(t); return x === d || d.startsWith(x + ' ') || x.startsWith(d + ' '); })) return 'dlc';
  }
  if (/(^|[_\s-])(dlc|expansion_pass|season_pass)([_\s-]|\d|$)/.test(n)) return 'dlc';
  return 'setup';
}

async function scanGameDir(root, dir, folder, meta) {
  const { files: names, subs } = await listFiles(dir);
  const all = names.map(n => ({ name: n, rel: n }));
  // Other download tools put DLC, extras and patches in subfolders.
  for (const s of subs.filter(s => !s.startsWith('!'))) {
    const queue = [s];
    while (queue.length) {
      const q = queue.shift();
      let l;
      try { l = await listFiles(path.join(dir, q)); } catch { continue; }
      l.files.forEach(n => all.push({ name: n, rel: path.join(q, n), sub: lower(q) }));
      if (q.split(path.sep).length < 4) queue.push(...l.subs.map(x => path.join(q, x)));
    }
  }
  await pool(all, 8, async f => { try { const s = await fsp.stat(path.join(dir, f.rel)); f.size = s.size; f.mtime = s.mtimeMs; } catch { f.size = 0; f.mtime = 0; } });

  if (!meta && names.includes('!info.txt')) meta = parseInfo(await fsp.readFile(path.join(dir, '!info.txt'), 'utf8').catch(() => ''));
  meta = meta || { id: null, title: pretty(folder.replace(/_game$/, '')), files: [], extras: [], dlcTitles: [], serials: {} };

  const known = new Map();
  for (const r of [...meta.files, ...(meta.others || [])]) if (r.file) known.set(lower(r.file), r);
  const knownX = new Map();
  for (const r of meta.extras) if (r.file) knownX.set(lower(r.file), r);

  // Linux and Mac versions are kept apart, so a Windows computer never tries to run one.
  const osOf = f => { const m = known.get(lower(f.name)), e = path.extname(lower(f.name)); return e === '.sh' && (m || f.size > 1e5) ? 'linux' : /^\.(dmg|pkg)$/.test(e) ? 'osx' : null; };
  const others = all.filter(f => !f.name.startsWith('!') && osOf(f)).map(f => {
    const m = known.get(lower(f.name)) || {}, u = { name: f.name, os: osOf(f), desc: cleanDesc(m.desc) || pretty(f.name.replace(/\.\w+$/, '').replace(/^gog_/i, '')), version: m.version || null, lang: m.lang || '', files: [{ rel: f.rel, name: f.name, size: f.size, md5: m.md5 || null, want: m.size || null }], size: f.size, missing: [] };
    u.kind = classify({ name: f.name, desc: m.desc }, meta, meta.title); if (u.kind === 'setup' && f.sub && /dlc/.test(f.sub)) u.kind = 'dlc'; u.incomplete = !!(m.size && m.size !== f.size); return u;
  });
  for (const os of ['linux', 'osx']) { const l = others.filter(u => u.os === os); if (l.length && !l.some(u => u.kind === 'base')) (l.filter(u => u.kind === 'setup').sort((a, b) => b.size - a.size)[0] || l[0]).kind = 'base'; }
  const { packs, rest } = groupPackages(all.filter(f => !f.name.startsWith('!') && !osOf(f)));
  const installers = packs.map(p => {
    const m = known.get(lower(p.name)) || {};
    const u = {
      name: p.name, desc: cleanDesc(m.desc) || pretty(p.name.replace(/^(setup|patch)_/i, '').replace(/_\(\d+\)/, '')), version: m.version || null, lang: m.lang || '',
      files: p.files.map(f => { const r = known.get(lower(f.name)) || {}; return { rel: f.rel, name: f.name, size: f.size, md5: r.md5 || null, want: r.size || null }; }),
    };
    u.size = u.files.reduce((a, f) => a + f.size, 0);
    u.kind = classify({ name: p.name, desc: m.desc }, meta, meta.title);
    if (u.kind === 'setup' && p.files[0].sub && /dlc/.test(p.files[0].sub)) u.kind = 'dlc';
    // Parts GOG lists that never made it into the folder.
    const stem = lower(p.name.slice(0, -4));
    u.missing = meta.files.filter(r => r.file && lower(r.file).startsWith(stem + '-') && !all.some(f => lower(f.name) === lower(r.file))).map(r => r.file);
    u.incomplete = u.missing.length > 0 || u.files.some(f => f.want && f.want !== f.size);
    return u;
  });
  const order = new Map(meta.files.map((r, i) => [lower(r.file), i]));
  const rank = { base: 0, setup: 1, dlc: 2, patch: 3 };
  installers.sort((a, b) => rank[a.kind] - rank[b.kind] || (order.get(lower(a.name)) ?? 999) - (order.get(lower(b.name)) ?? 999) || b.size - a.size);
  if (!installers.some(i => i.kind === 'base')) { const f = installers.find(i => i.kind === 'setup'); if (f) f.kind = 'base'; }

  const extras = rest.filter(f => !SKIP_EXT.has(path.extname(lower(f.name))) && !(f.sub && /patch/.test(f.sub))).map(f => {
    const m = knownX.get(lower(f.name)) || known.get(lower(f.name)) || {};
    return { name: f.name, rel: f.rel, title: m.desc ? m.desc.charAt(0).toUpperCase() + m.desc.slice(1) : pretty(f.name), size: f.size, md5: m.md5 || null, want: m.size || null, type: extraType(f.name, m.desc, m.type) };
  });

  if (!installers.length && !others.length && !extras.length && !meta.id) return null;
  let serials = meta.serials || {};
  if (!Object.keys(serials).length && names.includes('!serial.txt')) {
    const t = await fsp.readFile(path.join(dir, '!serial.txt'), 'utf8').catch(() => '');
    if (t.trim()) serials = { [meta.title]: t.trim() };
  }
  return {
    key: folder, id: meta.id, title: meta.title, slug: meta.slug || folder, root, dir, genre: meta.genre || '', store: meta.store || null, forum: meta.forum || null,
    release: meta.release || null, image: meta.image || null, bg: meta.bg || null, rating: meta.rating || 0,
    changelog: meta.changelog || '', changelogText: meta.changelogText || '', serials, dlcTitles: meta.dlcTitles || [],
    installers, others, extras, localBg: subs.includes('!images') ? await firstImage(path.join(dir, '!images')) : null,
    size: installers.reduce((a, i) => a + i.size, 0) + extras.reduce((a, i) => a + i.size, 0),
    added: Math.max(0, ...all.map(f => f.mtime || 0)), backedUp: installers.length > 0 || others.length > 0 || extras.length > 0,
  };
}

// Games that didn't come from GOG. Each has a folder of its own in "Other games", beside the GOG ones, with a "!game.json" that says what it is
// and which zip files hold it. The backup tool never looks in there, so it can't tidy them away.
const OTHER = 'Other games';
const plainName = n => typeof n === 'string' && /^[^\\/:*?"<>|\x00-\x1f]{1,200}$/.test(n) && !n.startsWith('!') && !/^\.+$/.test(n);
async function scanOther(root, dir, folder) {
  const jf = path.join(dir, '!game.json'), st = await fsp.stat(jf).catch(() => null); if (!st) return null;
  let i; try { i = JSON.parse((await fsp.readFile(jf, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; }
  if (!i || i.undergog !== 1 || typeof i.title !== 'string' || !i.title.trim() || !Array.isArray(i.packages)) return null;
  const { files: names } = await listFiles(dir), used = new Set(), units = [];
  for (const p of i.packages) {
    if (!p || !plainName(p.file) || !/\.zip$/i.test(p.file) || used.has(lower(p.file))) continue; used.add(lower(p.file));
    const s = await fsp.stat(path.join(dir, p.file)).catch(() => null), size = s ? s.size : 0;
    units.push({
      name: p.file, desc: String(p.name || pretty(p.file)).slice(0, 120), version: p.version ? String(p.version).slice(0, 40) : null, lang: '', kind: p.kind === 'dlc' ? 'dlc' : 'base', pack: 'zip',
      into: typeof p.into === 'string' ? p.into.slice(0, 200) : '', anchor: typeof p.anchor === 'string' ? p.anchor.slice(0, 200) : '', start: typeof p.start === 'string' ? p.start.slice(0, 200) : null, ...(p.os === 'linux' ? { os: 'linux' } : {}),
      files: [{ rel: p.file, name: p.file, size, md5: /^[0-9a-f]{32}$/i.test(p.md5 || '') ? p.md5.toLowerCase() : null, want: Number(p.size) || null }], size, mtime: s ? s.mtimeMs : 0,
      missing: s ? [] : [p.file], incomplete: !s || !!(Number(p.size) && Number(p.size) !== size),
    });
  }
  if (!units.length) return null;
  for (const os of [undefined, 'linux']) { const l = units.filter(u => u.os === os); if (l.length && !l.some(u => u.kind === 'base')) l[0].kind = 'base'; }
  const extras = [];
  for (const n of names) {
    if (n.startsWith('!') || used.has(lower(n)) || SKIP_EXT.has(path.extname(lower(n))) || (i.free && /\.zip$/i.test(n))) continue;      // a zip UnderGOG is still fetching isn't an extra
    const s = await fsp.stat(path.join(dir, n)).catch(() => null); if (s) extras.push({ name: n, rel: n, title: pretty(n), size: s.size, md5: null, want: null, type: extraType(n, '', ''), mtime: s.mtimeMs });
  }
  const list = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string').map(x => x.slice(0, 80)).slice(0, 30) : []), text = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');
  const L = i.links && typeof i.links === 'object' ? i.links : {}, web = u => (typeof u === 'string' && /^https:\/\/[\w.-]+(\/[^\s"<>]*)?$/.test(u) ? u : null);
  const win = units.filter(u => !u.os), added = Math.max(0, ...units.map(u => u.mtime), ...extras.map(e => e.mtime)); [...units, ...extras].forEach(x => delete x.mtime);
  return {
    key: plainName(i.key) ? i.key : folder, id: null, other: true, free: plainName(i.free) ? i.free : null, title: i.title.trim().slice(0, 120), slug: folder, root, dir, genre: list(i.genres)[0] || '', store: null, forum: null,
    release: null, image: null, bg: null, rating: 0, changelog: text(i.changelog, 200000), changelogText: '', serials: {}, dlcTitles: [], addons: text(i.addons, 60) || null, saves: list(i.saves),
    installers: win, others: units.filter(u => u.os), extras, localBg: null, size: win.reduce((a, u) => a + u.size, 0) + extras.reduce((a, e) => a + e.size, 0), added, backedUp: true, stamp: `${st.mtimeMs}|${st.size}`,
    info: {
      summary: text(i.summary, 600), description: text(i.description, 200000), genres: list(i.genres), tags: list(i.tags), features: list(i.features), developers: list(i.developers), publishers: list(i.publishers), release: text(i.release, 40) || null,
      copyright: text(i.copyright, 600), links: { store: web(L.store), forum: web(L.forum), support: web(L.support) }, requirements: Array.isArray(i.requirements) ? i.requirements.filter(r => Array.isArray(r) && r.length === 2).map(r => [String(r[0]).slice(0, 60), String(r[1]).slice(0, 300)]).slice(0, 12) : [],
      art: Object.fromEntries(['cover', 'hero', 'logo', 'icon', 'wide'].map(k => [k, i.art && plainName(i.art[k]) ? i.art[k] : null]).filter(x => x[1])), screens: list(i.screens).filter(plainName),
    },
  };
}
async function scanOthers(root) {
  const base = path.join(root, OTHER); let subs; try { subs = (await listFiles(base)).subs; } catch { return []; }
  return (await pool(subs.filter(s => !s.startsWith('!') && !s.startsWith('.')), 4, f => scanOther(root, path.join(base, f), f).catch(() => null))).filter(Boolean);
}

async function findManifest(root) {
  const here = [root, path.join(root, 'Tool'), path.dirname(root)];
  try { for (const s of (await listFiles(root)).subs) if (!s.startsWith('!') && !/^games$/i.test(s)) here.push(path.join(root, s)); } catch {}
  const hits = [];
  await pool([...new Set(here)].slice(0, 40), 12, async d => { try { const s = await fsp.stat(path.join(d, 'gog-manifest.dat')); hits.push({ file: path.join(d, 'gog-manifest.dat'), m: s.mtimeMs, size: s.size }); } catch {} });
  return hits.sort((a, b) => b.m - a.m)[0] || null;
}

async function scanRoot(root, cacheDir, onProgress) {
  const top = await listFiles(root);            // throws if the share can't be reached
  const gamesDir = top.subs.find(s => /^games$/i.test(s));
  const base = gamesDir ? path.join(root, gamesDir) : root;
  const warnings = [];

  let manifest = [];
  const mf = await findManifest(root);
  if (mf) {
    const cacheFile = path.join(cacheDir, 'manifest-' + Buffer.from(root).toString('hex').slice(-40) + '.json');
    const c = await readJson(cacheFile, null);
    if (c && c.file === mf.file && c.m === mf.m && c.size === mf.size && c.v === 1) manifest = c.games;
    else {
      try {
        manifest = loadManifest(await fsp.readFile(mf.file, 'utf8'));
        await writeJson(cacheFile, { v: 1, ...mf, games: manifest });
      } catch (e) {
        // The backup tool may be rewriting it right now; the last good copy still works.
        if (c) manifest = c.games;
        warnings.push(`The backup list could not be read (${e.message}). ${c ? 'Using the last good copy.' : 'Using the info file in each game folder instead.'}`);
      }
    }
  }
  const byFolder = new Map(manifest.map(g => [lower(g.folder), g]));
  const folders = (base === root ? top : await listFiles(base)).subs.filter(s => !s.startsWith('!') && !s.startsWith('.') && !/^(tool|tools|other games|\$recycle\.bin|system volume information)$/i.test(s));
  let done = 0;
  const games = (await pool(folders, 10, async f => {
    let g = null;
    try { g = await scanGameDir(root, path.join(base, f), f, byFolder.get(lower(f)) || null); } catch (e) { warnings.push(`${f}: ${e.message}`); }
    onProgress && onProgress(++done, folders.length);
    return g;
  })).filter(Boolean);

  const have = new Set(folders.map(lower));
  for (const m of manifest) {
    if (have.has(lower(m.folder))) continue;
    games.push({ key: m.folder, id: m.id, title: m.title, slug: m.slug, root, dir: null, genre: m.genre, store: m.store, forum: m.forum, release: m.release, image: m.image, bg: m.bg, rating: m.rating, changelog: m.changelog, changelogText: '', serials: m.serials, dlcTitles: m.dlcTitles, installers: [], extras: [], localBg: null, size: 0, added: 0, backedUp: false });
  }
  games.push(...await scanOthers(root));
  return { games, warnings, hasManifest: !!mf };
}

module.exports = { scanRoot, pretty, extraType, OTHER };
