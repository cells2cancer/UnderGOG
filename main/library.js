'use strict';
const fs = require('fs');
const fsp = fs.promises;
const { Remote } = require('./remote');
const path = require('path');
const guides = require('./guides'), walk = require('./walk');
const { readJson, writeJson, exists, norm, pool, dirSize, safeName } = require('./util');
const { scanRoot } = require('./scanner');
const inno = require('./inno');
const meta = require('./meta');
const win = require('./win');
const series = require('./series');

const DEFAULTS = {
  mode: null, roots: [], mine: [], server: null, libraries: [process.platform === 'win32' ? 'C:\\GOG Games' : require('path').join(require('os').homedir(), 'GOG Games')], lang: 'English', closeToTray: true, startWithWindows: false,
  autoSaveBackup: true, saveStore: '', shotDir: '', keys: { shot: 'F12', show: '', search: 'Ctrl+F', back: 'Alt+Left' }, coverSize: 148, sort: 'title', sortRev: false, notify: true, hideMissing: true, volume: 0.8, guides: true,
};

const dir0 = l => l.dir;

class Library {
  constructor(dir, emit) {
    this.dir = dir; this.emit = emit;
    this.games = []; this.reg = []; this.state = {}; this.settings = { ...DEFAULTS };
    this.offline = []; this.warnings = []; this.scanning = null; this.running = new Map(); this.sizes = {}; this.metaBusy = null;
  }
  f(n) { return path.join(this.dir, n); }

  async open(defaults = {}) {
    this.settings = { ...DEFAULTS, ...defaults, ...(await readJson(this.f('settings.json'), {})) };
    // The screenshot key used to be a setting of its own.
    const old = this.settings.shotKey; delete this.settings.shotKey;
    const kept = (await readJson(this.f('settings.json'), {})).keys || (old === undefined ? {} : { shot: old }); this.settings.keys = { ...DEFAULTS.keys, ...kept };
    this.state = await readJson(this.f('state.json'), {});
    this.games = await readJson(this.f('library.json'), []);
    this.sizes = await readJson(this.f('sizes.json'), {});
    await inno.loadIds();
    this.reg = this.headless ? [] : await readJson(this.f('installed.json'), []);
    // Anyone already set up with a folder stays that way until they choose a server.
    if (!this.settings.mode && !this.headless) {
      if (!this.settings.roots.length) this.settings.roots = [...new Set(this.games.map(g => g.root).filter(r => r && r !== 'server'))];
      if (this.settings.roots.length) { this.settings.mode = 'folder'; await writeJson(this.f('settings.json'), this.settings); }
    }
    if (this.settings.mode === 'server' && this.settings.server) this.connect(this.settings.server);
    this.log = await readJson(this.f('sessions.json'), []);
    await series.init(dir0(this));
    await pool(this.games, 24, g => meta.load(g.key));
    await this.refreshInstalled();
  }
  connect(cfg) {
    this.remote = new Remote(cfg);
    const r = this.remote;
    meta.useServer((key, name, dest) => r.save('/ug/asset', { k: key, f: name }, null, dest).catch(e => { if (e.status) return null; throw e; }), key => !this.games.some(g => g.key === key && g.own));
  }
  disconnect() { this.remote = null; meta.useServer(null); }
  // What an installer holds, from the saved copy, the server or the file itself.
  async contents(g, u) {
    const c = await inno.contents(u, null); if (c) return c;
    if (!g.remote) return !g.dir || this.offline.includes(g.root) ? null : inno.contents(u, this.unitFile(g, u));
    const r = this.remote && (await this.remote.json('/ug/contents', { k: g.key, n: u.name }, 180000));
    if (inno.real(u, r)) { await inno.keep(u, r).catch(() => {}); return r; }
    return null;
  }
  // A backup file's bytes from a given position, wherever the backup lives.
  read(g, f, pos, ctl) {
    if (!g.remote && !g.dir) throw new Error('To install this, connect to your server or pick your GOG folder in Settings.');
    if (!g.remote) return fs.createReadStream(path.join(g.dir, f.rel), { start: pos, highWaterMark: 4 << 20 });
    if (!this.remote) throw new Error('Connect to your server first.');
    return this.remote.read('/ug/file', { k: g.key, f: f.name }, pos, f.size, ctl);
  }
  st(key) { return this.state[key] || (this.state[key] = {}); }
  saveState() { return writeJson(this.f('state.json'), this.state); }
  async setSettings(patch) { Object.assign(this.settings, patch); await writeJson(this.f('settings.json'), this.settings); this.push(); }
  get(key) { const g = this.games.find(x => x.key === key); if (!g) throw new Error('That game is no longer in the library'); return g; }
  all(g) { return [...g.installers, ...(g.others || [])]; }
  unit(g, name) { const u = this.all(g).find(x => x.name === name); if (!u) throw new Error(`${name} is not in the backup any more`); return u; }
  unitFile(g, u) { return path.join(g.dir, u.files[0].rel); }

  push() { clearTimeout(this._p); this._p = setTimeout(() => this.emit('library', this.view()), 40); }

  async refreshInstalled() {
    if (this.headless) return this.push();
    let reg; try { reg = await win.installedGames(); } catch { return this.push(); }   // keep what was known rather than showing nothing installed
    await pool(reg, 8, async r => { r.there = await exists(r.path); });
    this.reg = reg.filter(r => r.there);
    writeJson(this.f('installed.json'), this.reg).catch(() => {});
    for (const s of Object.values(this.state)) { if (s.manual) s.manual.there = await exists(s.manual.exe); if (s.linux) s.linux.there = await exists(s.linux.exe); if (s.portable) s.portable.there = await exists(s.portable.exe); }
    this.push();
    this.measure();
  }
  // Installed sizes are worked out in the background and remembered.
  async measure() {
    if (this._m) { this._again = true; return; } this._m = true;
    for (const g of this.games.slice()) {
      const i = this.installOf(g);
      if (!i) continue;
      const k = [i.path, i.version || '', this.st(g.key).installedAt || ''].join('|');
      if (this.busy && this.busy(g.key)) continue;
      if (this.sizes[g.key] && this.sizes[g.key].k === k) continue;
      this.sizes[g.key] = { k, n: await dirSize(i.path) };
      writeJson(this.f('sizes.json'), this.sizes).catch(() => {}); this.push();
    }
    this._m = false;
    if (this._again) { this._again = false; this.measure(); }
  }

  idsOf(g) { return g.installers.filter(u => u.kind === 'base' || u.kind === 'setup').map(u => inno.cachedId(u)).filter(Boolean); }
  installsOf(g) {
    if (g.regId) return this.reg.filter(r => r.id === g.regId);
    const ids = new Set([...this.idsOf(g), g.id].filter(Boolean));
    let hits = this.reg.filter(r => ids.has(r.id));
    if (!hits.length) { const t = norm(g.title); hits = this.reg.filter(r => !r.dependsOn && norm(r.name) === t); }
    const order = this.idsOf(g);
    return hits.sort((a, b) => (order.indexOf(a.id) + 99) % 99 - (order.indexOf(b.id) + 99) % 99);
  }
  installOf(g) {
    const n = this.st(g.key).linux; if (n && n.there) return { id: g.id, path: n.path, exe: n.exe, version: n.version || null, native: true };
    const z = this.st(g.key).portable; if (z && z.there) return { id: g.id, path: z.path, exe: z.exe, version: z.version || null, portable: true };
    const h = this.installsOf(g)[0];
    if (h) return h;
    const m = this.st(g.key).manual;
    return m && m.there ? { id: g.id, path: m.path, exe: m.exe, version: null, manual: true } : null;
  }
  unitInstalled(g, u) { if (u.pack) return !!this.installOf(g) && (this.st(g.key).installedFrom || []).some(r => r.desc === u.desc && (r.os || 'windows') === (u.os || 'windows')); const id = inno.cachedId(u); return !!id && this.reg.some(r => r.id === id); }
  // Undercroft remembers which setup file it installed, so a newer one in the backup means an update.
  updateFor(g) {
    const rec = this.st(g.key).installedFrom;
    if (!rec || !this.installOf(g) || !this.all(g).length) return null;
    for (const r of rec) {
      const same = this.all(g).filter(u => (u.os || 'windows') === (r.os || 'windows')); if (!same.length || same.some(u => u.name === r.name)) continue;
      const now = same.find(u => u.kind !== 'patch' && ((r.id && inno.cachedId(u) === r.id) || (u.desc === r.desc && u.lang === r.lang)));
      if (now) return { from: r.version, to: now.version, unit: now.name };
    }
    return null;
  }
  newerOnGog(g) {
    const m = meta.peek(g.key), b = g.installers.find(u => u.kind === 'base');
    if (!m || !m.latest || !b || !b.version) return null;
    const want = m.latest.filter(x => norm(x.name) === norm(b.desc) && x.version && (!b.lang || x.lang === 'en' || b.lang !== 'English'));
    const l = want.find(x => x.lang === 'en') || want[0];
    return l && l.version !== b.version ? l.version : null;
  }

  async scan({ quiet = false } = {}) {
    if (this.scanning) return this.scanning;
    const say = text => quiet || this.emit('scan', { busy: true, text });
    const before = new Set(this.games.filter(g => g.backedUp).map(g => g.key)), updates = new Set(this.games.filter(g => this.updateFor(g)).map(g => g.key));
    this.lastScan = Date.now();
    say('Reading your backup…');
    this.scanning = (async () => {
      const games = [], offline = [], warnings = [];
      const seen = new Set();
      // own: these are this person's own games, next to the ones a server shares. One they both have is listed once, from the server.
      const folder = async (root, own) => {
        const add = g => {
          if (own && games.some(x => x.remote && (x.key === g.key || norm(x.title) === norm(g.title)))) return;
          if (own) g.own = true; else delete g.own;
          while (seen.has(g.key)) g.key += '~'; seen.add(g.key); games.push(g);
        };
        try { const r = await scanRoot(root, this.f('store'), (a, b) => say(`Reading ${own ? 'your own games' : 'your backup'}… ${a} of ${b}`)); r.games.forEach(add); warnings.push(...r.warnings); } catch { offline.push(root); this.games.filter(g => g.root === root && !seen.has(g.key)).forEach(add); }
      };
      if (this.settings.mode === 'server') {
        const mine = this.games.filter(g => g.remote);
        try {
          if (!this.remote) throw new Error('Not connected');
          const r = await this.remote.json('/ug/library', { o: 1 });
          this.rev = r.rev;
          for (const g of r.games) { Object.assign(g, { root: 'server', remote: true, dir: null }); for (const u of g.installers) inno.seed(u, u.gid); games.push(g); }
        } catch (e) { offline.push('server'); games.push(...mine); if (e.status === 401) warnings.push(e.message); this.rev = null; }
        for (const root of this.settings.mine || []) await folder(root, true);
      } else if (this.settings.mode === 'folder' || this.headless) for (const root of this.settings.roots) await folder(root, false);
      // What is installed here, or has history here, never disappears because the server or folder changed.
      if (!this.headless) for (const g of this.games) {
        if (seen.has(g.key) || g.regId || games.some(x => x.key === g.key) || !(this.installOf(g) || this.hasHistory(g.key))) continue;
        games.push({ ...g, kept: true, remote: false, root: null, dir: null, localBg: null, backedUp: false, extras: [] });
      }
      this.games = games; this.offline = offline; this.warnings = warnings;
      // Games that aren't from GOG keep their details and pictures in their own folder, so those are read right now, with no internet and no waiting.
      for (const g of games) if (g.other && g.dir && !offline.includes(g.root)) { await meta.load(g.key); if (!meta.fresh(meta.peek(g.key), g)) await meta.fetchMeta(g).catch(() => {}); }
      this.addOutsiders();
      await writeJson(this.f('library.json'), this.games);
      this.push();
      say('Matching installed games…');
      const todo = this.games.filter(g => g.dir && !g.other && !offline.includes(g.root)).flatMap(g => g.installers.filter(u => u.kind !== 'patch').map(u => [g, u]));
      await pool(todo, 4, ([g, u]) => inno.gameId(u, this.unitFile(g, u)).catch(() => null));
      this.addOutsiders();
      await this.refreshInstalled();
      // Say what the last backup run brought in.
      if (before.size) {
        const fresh = this.games.filter(g => g.backedUp && !before.has(g.key)), up = this.games.filter(g => !updates.has(g.key) && before.has(g.key) && this.updateFor(g));
        if (fresh.length || up.length) this.emit('arrived', { fresh: fresh.map(g => ({ key: g.key, title: g.title })), up: up.map(g => ({ key: g.key, title: g.title })) });
      }
    })().catch(e => { this.warnings = [e.message]; this.push(); }).finally(() => { this.scanning = null; if (!quiet) this.emit('scan', { busy: false }); });
    await this.scanning;
    this.keepOffline();
  }

  hasHistory(key) { const s = this.state[key]; return !!s && !!(s.played || s.last || s.rating || s.review || s.notes || s.fav || (s.cols && s.cols.length)); }
  // GOG games installed on this PC that aren't in the backup still belong in the library.
  addOutsiders() {
    this.games = this.games.filter(g => !g.regId);
    const taken = new Set(this.games.flatMap(g => this.installsOf(g).map(r => r.id)));
    // A game first seen only as "installed here" keeps its history once the server or folder knows it properly.
    for (const g of this.games) for (const r of this.installsOf(g)) {
      const was = this.state['installed-' + r.id]; if (!was) continue;
      const s = this.st(g.key), played = (s.played || 0) + (was.played || 0), last = Math.max(s.last || 0, was.last || 0);
      Object.assign(s, { ...was, ...s }); if (played) s.played = played; if (last) s.last = last;
      for (const l of this.log) if (l.k === 'installed-' + r.id) l.k = g.key;
      delete this.state['installed-' + r.id]; this.saveState(); writeJson(this.f('sessions.json'), this.log).catch(() => {});
    }
    const dlc = new Set(this.games.flatMap(g => g.installers.filter(u => u.kind === 'dlc').map(u => inno.cachedId(u))).filter(Boolean));
    for (const r of this.reg) {
      if (taken.has(r.id) || r.dependsOn || dlc.has(r.id) || !r.name) continue;
      this.games.push({ key: 'installed-' + r.id, regId: r.id, id: r.id, title: r.name, root: null, dir: null, installers: [], extras: [], genre: '', serials: {}, dlcTitles: [], changelog: '', size: 0, added: 0, backedUp: false });
    }
  }

  // Details and artwork first, then every screenshot and picture. Picks up where it left off.
  async keepOffline(force = false) {
    if (this.settings.mode === 'server') { await this.mirror(); return this.keepOwn(); }
    if (this.keeping) { this.keepAgain = true; return; }
    this.keeping = true;
    try {
      await this.fetchAllMeta(force);
      this.push();
      const sr = series.update(this.games, () => this.push());
      let t = 0;
      const r = await meta.saveAll(this.games, (have, total) => { if (have < total && Date.now() - t < 500) return; t = Date.now(); this.pics = { have, total, busy: have < total }; this.emit('pics', this.pics); });
      this.pics = { have: r.have, total: r.total, busy: false, games: this.games.filter(g => (meta.peek(g.key) || {}).complete).length, all: this.games.length }; this.emit('pics', this.pics);
      await sr;
    } catch {} finally { this.keeping = false; }
    if (this.keepAgain) { this.keepAgain = false; return this.keepOffline(); }
    this.keepGuides(this.games);
  }

  // Their own games aren't on the server, so details and pictures for those come from GOG's public pages.
  async keepOwn() {
    const own = this.games.filter(g => g.own); if (!own.length || this._own) return; this._own = true;
    try { await this.fetchAllMeta(false, own); this.push(); await meta.saveAll(own, () => {}); this.push(); } catch {} finally { this._own = false; }
    this.keepGuides(own);
  }

  // A guide for every game, made in the background. New games get theirs without anyone asking.
  keepGuides(games) { if (this.settings.guides !== false) guides.run(games).catch(() => {}); }

  // With a server, everything it has already saved is copied from it. This computer never has to ask GOG.
  async mirror() {
    if (this.keeping) { this.keepAgain = true; return; }
    if (!this.remote || this.offline.includes('server')) return;
    this.keeping = true;
    try {
      const r = this.remote, all = await r.json('/ug/assets', {}, 120000), todo = [[], [], []]; let have = 0;
      await guides.adopt(Object.fromEntries(Object.entries(all).filter(([, v]) => v.g).map(([k, v]) => [k, v.g])));      // what the server knows about each guide, such as how long its walkthrough is
      await series.adopt(await r.json('/ug/series'));
      await pool(Object.entries(all), 8, async ([key, v]) => {
        const old = meta.peek(key); if (v.m && (!old || old.at !== v.m.at || old.v !== v.m.v)) await meta.adopt(key, v.m);
        for (const [n, size] of v.files) {
          if (!/^[\w.-]+$/.test(n)) continue;
          if (n === 'guide.html' && (guides.row(key) || {}).local) continue;      // ours was made from the installed game and has more in it
          const f = path.join(meta.slot(key), n), s = await fsp.stat(f).catch(() => null);
          if (s && s.size === size) have++; else todo[/^(cover|icon)\./.test(n) ? 0 : /^(hero|logo|wide)\./.test(n) ? 1 : 2].push([key, n, size, f]);
        }
      });
      this.push();
      const list = todo.flat(), total = have + list.length; let t = 0, bad = 0;
      const tell = end => { if (!end && Date.now() - t < 500) return; t = Date.now(); this.pics = { have, total, busy: !end && have < total, games: this.games.filter(g => meta.peek(g.key)).length, all: this.games.length }; this.emit('pics', this.pics); };
      tell();
      await pool(list, 6, async ([key, n, size, f], i) => { if (bad > 6 || this.remote !== r) return; try { await r.save('/ug/asset', { k: key, f: n }, size, f); have++; bad = 0; } catch { bad++; } tell(); if (i % 60 === 0) this.push(); });
      tell(true); this.push();
      const has = this.games.filter(g => g.remote && all[g.key] && all[g.key].files.some(f => f[0] === 'guide.html'));
      const info = await r.json('/ug/info'), alone = this.games.filter(g => g.remote && (info.guides ? guides.special(g) : !has.includes(g)));   // an older server doesn't make guides, so this computer does
      if (alone.length) this.keepGuides(alone);
    } catch {} finally { this.keeping = false; }
    if (this.keepAgain) { this.keepAgain = false; this.mirror(); }
  }

  async fetchAllMeta(force = false, games = this.games) {
    if (this.metaBusy) return;
    await pool(games.filter(g => !meta.peek(g.key)), 24, g => meta.load(g.key)); this.push();   // what's already saved shows right away
    const todo = games.filter(g => force || !meta.fresh(meta.peek(g.key), g));
    if (!todo.length) return;
    this.metaBusy = true;
    let done = 0, fails = 0;
    await pool(todo, 3, async g => {
      if (fails < 8) {
        try { await meta.fetchMeta(g, { force, altId: this.idsOf(g)[0] || null }); fails = 0; } catch { fails++; }
        this.push();
      }
      this.emit('scan', { busy: true, quiet: true, text: `Getting artwork… ${++done} of ${todo.length}` });
    });
    this.metaBusy = false;
    this.emit('scan', { busy: false, text: fails >= 8 ? 'No internet, so some artwork is missing. It will try again next time.' : '' });
  }

  async touchSession(key, seconds) {
    const s = this.st(key);
    s.played = (s.played || 0) + seconds; s.last = Date.now();
    if (seconds >= 60) { this.log.push({ k: key, t: Date.now() - seconds * 1000, s: seconds }); await writeJson(this.f('sessions.json'), this.log); }
    await this.saveState(); this.push();
  }

  timeOf(g) { return this.st(g.key).played || 0; }
  lastOf(g) { return this.st(g.key).last || 0; }
  profile() {
    const G = this.games.filter(g => !this.st(g.key).hidden && (g.backedUp || this.installOf(g) || this.hasHistory(g.key))), rows = G.map(g => {
      const r = this.row(g);
      return { key: r.key, title: r.title, art: r.art, installed: r.installed, played: r.played, last: r.last, genres: r.genres.length ? r.genres : [r.genre].filter(Boolean), release: r.release, fav: r.fav, rating: r.rating, review: this.st(g.key).review || '', ratedAt: this.st(g.key).ratedAt || 0 };
    });
    const since = Date.now() - 14 * 864e5, two = {};
    for (const l of this.log) if (l.t + l.s * 1000 > since) two[l.k] = (two[l.k] || 0) + l.s;
    const ex = {}; G.forEach(g => g.extras.forEach(e => (ex[e.type] = (ex[e.type] || 0) + 1)));
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const days = Array.from({ length: 14 }, (_, i) => { const a = new Date(day); a.setDate(a.getDate() - 13 + i); const b = new Date(a); b.setDate(b.getDate() + 1); return { t: +a, s: this.log.filter(l => l.t >= +a && l.t < +b).reduce((n, l) => n + l.s, 0) }; });
    return { rows, two, days, sessions: this.log.length, extras: ex, backup: G.reduce((n, g) => n + g.size, 0), disk: G.reduce((n, g) => n + (this.installOf(g) && this.sizes[g.key] ? this.sizes[g.key].n : 0), 0), };
  }

  art(g) {
    const m = meta.peek(g.key), a = (m && m.art) || {}, c = this.st(g.key).art || {};
    const u = f => (f ? `uc://art/${encodeURIComponent(g.key)}/${encodeURIComponent(f)}` : null);
    const bg = g.localBg ? `uc://file/${encodeURIComponent(g.localBg)}` : null;
    return { cover: u(c.cover || a.cover), hero: u(c.hero || a.hero) || bg, logo: c.logo === 'none' ? null : u(c.logo || a.logo), icon: u(c.icon || a.icon), wide: u(c.wide || a.wide) };
  }

  row(g) {
    const s = this.st(g.key), i = this.installOf(g), m = meta.peek(g.key) || {}, up = this.updateFor(g);
    const x = {};
    g.extras.forEach(e => (x[e.type] = (x[e.type] || 0) + 1));
    return {
      key: g.key, title: s.title || g.title, art: this.art(g), installed: !!i, path: i ? i.path : null, backedUp: g.backedUp, offline: this.offline.includes(g.root),
      outside: !!g.regId, remote: !!g.remote, native: !!(i && i.native), own: !!g.own, other: !!g.other, free: g.free || null, running: this.running.has(g.key), update: up, newer: this.newerOnGog(g), fav: !!s.fav, rating: s.rating || 0, hidden: !!s.hidden, cols: s.cols || [],
      played: this.timeOf(g), last: this.lastOf(g), size: g.size, isize: i && this.sizes[g.key] ? this.sizes[g.key].n : null, added: g.added, extras: x, nx: g.extras.length,
      genre: g.genre || (m.genres || [])[0] || '', genres: m.genres || [], tags: m.tags || [], feats: m.features || [], os: ['windows', 'osx', 'linux'].filter(o => (m.os && m.os.length ? m.os.includes(o) : o === 'windows' && g.installers.length) || (g.others || []).some(u => u.os === o)), lin: (g.others || []).some(u => u.os === 'linux'), series: series.of(g, this.games).map(s => s.name), dev: (m.developers || [])[0] || '', release: m.release || g.release || null, score: m.score || null,
      incomplete: g.installers.some(u => u.incomplete && u.kind !== 'patch' && !(g.other && u.kind === 'dlc')),
    };
  }
  view() { return { games: this.games.map(g => this.row(g)), settings: { ...this.settings, server: this.settings.server ? { id: this.settings.server.id, name: this.settings.server.name, url: this.settings.server.url } : null }, offline: this.offline, warnings: this.warnings, collections: this.state._collections || [], reading: !!this.scanning, pics: this.pics || null }; }

  detail(key) {
    const g = this.get(key), s = this.st(key), m = meta.peek(key) || {}, i = this.installOf(g);
    return {
      ...this.row(g), id: g.id, dir: g.dir, about: meta.localize(key, m.description), summary: m.summary || '', features: m.features || [], publishers: m.publishers || [], developers: m.developers || [],
      requirements: m.requirements || [], links: { store: m.links?.store || (g.store ? 'https://www.gog.com' + g.store : null), forum: m.links?.forum || g.forum, support: m.links?.support || null },
      videos: m.videos || [], screens: (m.screens || []).map((_, n) => ({ t: `uc://shot/${encodeURIComponent(key)}/${n}`, f: `uc://shot/${encodeURIComponent(key)}/${n}/full` })),
      changelog: meta.localize(key, g.changelog || m.changelog), changelogText: g.changelogText, serials: g.serials || {}, seriesList: series.of(g, this.games).map(x => ({ name: x.name, rows: x.rows.map(r => (r.key ? r : { ...r, img: meta.picLink('_series', r.img) })) })),
      notes: s.notes || '', review: s.review || '', ratedAt: s.rating || s.review ? s.ratedAt || 0 : 0, launchArgs: s.launchArgs || '', defaultTask: s.defaultTask ?? null, skipAsk: !!s.skipAsk,
      extras: g.extras.map(({ name, title, size, type, want }) => ({ name, title, size, type, short: !!(want && want !== size) })),
      units: g.installers.map(u => ({ name: u.name, desc: u.desc, version: u.version, lang: u.lang, kind: u.kind, size: u.size, parts: u.files.length, incomplete: u.incomplete, missing: u.missing, installed: this.unitInstalled(g, u) })),
      others: (g.others || []).map(u => ({ name: u.name, os: u.os, desc: u.desc, version: u.version, lang: u.lang, kind: u.kind, size: u.size, incomplete: u.incomplete })),
      guide: guides.row(key), hints: walk.hints(g).map(e => e.name), wiki: (guides.lookup().get(key) || {}).zim || null, version: i ? i.version : null, backupVersion: (g.installers.find(u => u.kind === 'base') || {}).version || null, language: i ? i.language : null, manual: !!(i && i.manual),
      addons: g.addons || null, noNet: !!s.noNet, saveDirs: s.saveDirs || [], customArt: s.art || {}, verify: s.verify || null, dos: m.dos, copyright: m.copyright || '',
    };
  }
  folderFor(g) { return safeName(g.title); }
}

module.exports = { Library, DEFAULTS };
