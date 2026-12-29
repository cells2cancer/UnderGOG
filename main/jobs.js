'use strict';
// The Downloads queue: copy from the backup (checking every byte), install, verify, repair, remove.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Control, Cancelled, readJson, writeJson, exists, freeSpace, hashFile, sleep, pool, inside, isWin, OSN, find } = require('./util');
const inno = require('./inno');
const hashdb = require('./hashdb');
const linux = require('./linux');
const win = require('./win');
const pack = require('./pack');

const INNO_EXIT = {
  1: 'The installer could not start.', 2: 'The installer was cancelled.', 3: 'The installer hit a problem before it could begin.', 4: 'The installer ran into an error while copying files.',
  5: 'The installer was cancelled.', 6: 'The installer was stopped.', 7: 'The installer says this PC is not ready for this game.', 8: 'Windows needs a restart before this can install.', 1223: 'Windows asked for permission and it was not given.',
};
const CRASH = c => c === 999 || c < 0 || c >= 0xC0000000;
const SETTINGS_FILE = /\.(ini|cfg|conf|config|log|txt|sav|save|dat\.bak|json|xml|reg)$/i;

class Jobs {
  constructor(lib, file, emit, hooks) {
    this.lib = lib; this.file = file; this.emit = emit; this.hooks = hooks; this.list = []; this.active = { install: null, check: null };
  }
  async load() {
    this.list = (await readJson(this.file, [])).map(j => ({ ...j, state: j.state === 'done' ? 'done' : j.state === 'error' ? 'error' : 'paused', speed: 0, hist: [] }));
    this.push(true);
  }
  save() { return writeJson(this.file, this.list.map(({ ctl, hist, ...j }) => j)).catch(() => {}); }
  push(now) {
    if (now) { clearTimeout(this._t); this._t = null; return this.emit('jobs', this.view()); }
    if (!this._t) this._t = setTimeout(() => { this._t = null; this.emit('jobs', this.view()); }, 400);
  }
  view() { return this.list.map(({ ctl, ...j }) => j); }
  find(id) { return this.list.find(j => j.id === id); }

  add(j) {
    const dup = this.list.find(x => x.key === j.key && x.type === j.type && ['queued', 'active', 'paused'].includes(x.state));
    if (dup) { if (dup.state === 'paused') this.resume(dup.id); return dup.id; }
    this.list = this.list.filter(x => !(x.key === j.key && x.type === j.type));
    const job = { id: crypto.randomUUID(), state: 'queued', phase: '', done: 0, total: 0, speed: 0, hist: [], at: Date.now(), lane: ['install', 'uninstall', 'fetch'].includes(j.type) ? 'install' : 'check', ...j };
    this.list.push(job); this.save(); this.push(true); this.pump();
    return job.id;
  }
  pump() {
    for (const lane of ['install', 'check']) {
      if (this.active[lane]) continue;
      const j = this.list.find(x => x.lane === lane && x.state === 'queued');
      if (j) this.start(j);
    }
  }
  async start(j) {
    j.ctl = new Control(); j.state = 'active'; j.error = null; j.hint = null; this.active[j.lane] = j; this.push(true);
    let last = j.done, t = Date.now();
    const tick = setInterval(() => {
      const now = Date.now(), v = Math.max(0, (j.done - last) / ((now - t) / 1000)); last = j.done; t = now;
      j.speed = j.ctl.paused ? 0 : v; j.hist.push(Math.round(j.speed)); if (j.hist.length > 90) j.hist.shift(); this.push();
    }, 1000);
    try {
      const r = await this['do_' + j.type](j);
      j.state = 'done'; j.finished = Date.now(); j.phase = 'done'; j.result = r || null;
      this.hooks.done(j);
    } catch (e) {
      if (e.cancelled) { if (j.wasPaused) { j.state = j.again ? 'queued' : 'paused'; j.wasPaused = j.again = false; } else { await this.cleanup(j); this.list = this.list.filter(x => x !== j); } }
      else { j.state = 'error'; j.error = this.explain(e); j.hint = e.hint || null; this.hooks.failed(j); }
    }
    clearInterval(tick); j.speed = 0; this.active[j.lane] = null; this.save(); this.push(true); this.pump();
  }
  explain(e) {
    if (e.code === 'ENOSPC') return 'There is not enough room on that drive.';
    if (['ENOENT', 'ENETUNREACH', 'EHOSTUNREACH', 'UNKNOWN', 'EIO', 'ENOTCONN', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ENOTFOUND', 'ENETDOWN'].includes(e.code)) return this.lib.remote ? 'Lost the connection to the server. Check that UnderGOG Server is running, then press Retry.' : 'Lost the connection to the backup. Check that the other computer is on, then press Retry.';
    if (e.code === 'EPERM' || e.code === 'EACCES') return `${OSN} would not allow access to ${e.path || 'a file'}.`;
    return e.message || String(e);
  }
  pause(id) { const j = this.find(id); if (!j) return; if (j.state === 'queued') j.state = 'paused'; else if (j.state === 'active' && j.phase === 'copy') { j.wasPaused = true; j.state = 'paused'; j.ctl.cancel(); } else if (j.state === 'active' && j.lane === 'check') { j.ctl.pause(); j.state = 'paused'; } this.save(); this.push(true); }
  resume(id) {
    const j = this.find(id); if (!j) return;
    if (j.ctl && this.active[j.lane] === j) { if (j.wasPaused) j.again = true; else { j.state = 'active'; j.ctl.resume(); } } else { j.state = 'queued'; this.pump(); }
    this.save(); this.push(true);
  }
  async cancel(id) {
    const j = this.find(id); if (!j) return;
    if (this.active[j.lane] === j) { if (j.phase === 'install' || j.phase === 'uninstall') throw new Error('The installer is already running. Wait for it to finish.'); j.wasPaused = false; j.ctl.cancel(); return; }
    this.list = this.list.filter(x => x !== j); await this.cleanup(j); this.save(); this.push(true);
  }
  top(id) { const j = this.find(id); if (!j) return; this.list = [j, ...this.list.filter(x => x !== j)]; this.save(); this.push(true); }
  retry(id, manual) { const j = this.find(id); if (!j) return; if (manual) j.silent = false; j.state = 'queued'; j.error = null; this.push(true); this.pump(); }
  clearDone() { this.list = this.list.filter(j => j.state !== 'done'); this.save(); this.push(true); }
  async cleanup(j) {
    if (j.type === 'fetch') { for (const n of await fsp.readdir(j.dir).catch(() => [])) if (n.endsWith('.part')) await fsp.rm(path.join(j.dir, n), { force: true }).catch(() => {}); await fsp.rmdir(j.dir).catch(() => {}); return; }
    if (j.type === 'install' && j.stage && /^\.(undergog|undercroft)-temp$/.test(path.basename(path.dirname(j.stage)))) { await fsp.rm(j.stage, { recursive: true, force: true }).catch(() => {}); await fsp.rmdir(path.dirname(j.stage)).catch(() => {}); } }

  // ---- only the files, for people who install games their own way -----------
  async do_fetch(j) {
    const g = this.lib.get(j.key), units = j.units.map(n => this.lib.unit(g, n)), bad = units.find(u => u.incomplete);
    if (bad) throw new Error(`The backup of “${bad.desc}” is missing part of its files. Run your GOG backup again, then retry.`);
    await fsp.mkdir(j.dir, { recursive: true }).catch(e => { throw new Error(`Can't create a folder in ${j.lib}. Pick a different location in Settings. (${e.code})`); });
    const files = units.flatMap(u => u.files.map(f => ({ ...f, u }))); let have = 0; j.total = files.reduce((a, f) => a + f.size, 0); j.copyTotal = j.total; j.done = 0; j.phase = 'copy';
    for (const f of files) for (const n of [f.name, f.name + '.part']) { const s = await fsp.stat(path.join(j.dir, n)).catch(() => null); if (s) { have += s.size; break; } }
    const { free } = await freeSpace(j.lib); if (free != null && free < j.total - have) throw new Error(`Not enough room on that drive. This needs ${gb(j.total - have)}, and ${gb(free)} is free.`);
    for (const f of files) await this.copy(g, path.join(j.dir, f.name), f, j);
    return { path: j.dir };
  }

  // ---- install -------------------------------------------------------------
  async do_install(j) {
    const { lib } = this, g = lib.get(j.key);
    const units = j.units.map(n => lib.unit(g, n));
    const bad = units.find(u => u.incomplete);
    if (bad) throw new Error(g.other ? `“${bad.desc}” is missing part of its files in the backup. In Settings, under Free games, press “Check for a new version”, then retry.` : `The backup of “${bad.desc}” is missing part of its files. Run your GOG backup again, then retry.`);
    if (this.lib.running.has(j.key)) throw new Error('Close the game first, then press Retry.');
    const zip = units.some(u => u.pack); if (zip && !units.every(u => u.pack)) throw new Error('Those can’t be installed together.');
    const libRoot = j.lib;
    j.stage = path.join(libRoot, '.undergog-temp', j.key.replace(/[^\w.-]+/g, '_'));
    await fsp.mkdir(j.stage, { recursive: true }).catch(e => { throw Object.assign(new Error(`Can't create a folder in ${libRoot}. Pick a different install location in Settings. (${e.code})`), {}); });

    let expect = 0;
    for (const u of units) { const c = await lib.contents(g, u).catch(() => null); expect += c ? c.size : u.size * 1.4; }
    const files = units.flatMap(u => u.files.map(f => ({ ...f, u })));
    const total = files.reduce((a, f) => a + f.size, 0);
    j.copyTotal = total; j.total = total; j.done = 0; j.phase = 'copy';
    const have = async f => { const s = await fsp.stat(path.join(j.stage, f.name)).catch(() => null); return s ? s.size : 0; };
    let already = 0;
    for (const f of files) already += await have(f);
    const space = await freeSpace(libRoot);
    const already2 = (await exists(j.dir)) ? (await this.sizeOf(j.dir)) : 0;
    if (space.free != null && space.free < total - already + Math.max(0, expect - already2) * 1.02) throw new Error(`Not enough room on that drive. This needs about ${gb(total - already + expect)} while installing, and ${gb(space.free)} is free.`);

    for (const f of files) await this.copy(g, path.join(j.stage, f.name), f, j);

    // Installing
    j.phase = 'install'; j.total = expect; j.done = 0; j.speed = 0; this.push(true);
    if (zip) await this.unzip(j, g, units); else {
    const before = (await freeSpace(libRoot)).free;
    const meter = setInterval(async () => { const n = (await freeSpace(libRoot)).free; if (before != null && n != null) { j.done = Math.max(j.done, Math.min(expect * 0.98, before - n)); this.push(); } }, 1500);
    try {
      await fsp.mkdir(j.dir, { recursive: true }).catch(() => {});
      const steps = units.map(u => ({ file: path.join(j.stage, u.files[0].name), args: this.args(j, u), u }));
      if (j.native) for (const x of steps) {
        const r = await linux.runInstaller(x.file, j.dir); if (r.code) throw new Error(`The game’s installer stopped with code ${r.code}.${r.err ? ` It said: ${r.err}` : ''}`);
      }
      for (let left = j.native ? [] : steps; left.length;) {
        const from = Date.now(), codes = await this.hooks.runSetups(left), i = codes.findIndex(c => c !== 0 && c !== 3010); if (i < 0) break;
        const c = codes[i], x = left[i];
        // Some of GOG's installers crash on their way out, after the game is completely in place. Then there is nothing wrong with it.
        if (![1223, 2, 5].includes(c) && await this.finished(j, x.u, from)) { left = left.slice(i + 1); continue; }
        // Or they crash because they run without a window. With their own window they work.
        if (CRASH(c) && j.silent !== false) { j.silent = false; j.note = 'GOG’s installer crashed in the background, so now its own window opens. Click through it, and leave this app open.'; this.push(true); left = left.slice(i).map(s => ({ ...s, args: this.args(j, s.u) })); continue; }
        const e = new Error(`${INNO_EXIT[c] || (CRASH(c) ? 'GOG’s installer crashed before it was finished.' : `The installer stopped with code ${c}.`)}${steps.length > 1 ? ` (${x.u.desc})` : ''}`);
        e.hint = c === 1223 ? 'retry' : 'manual';
        throw e;
      }
    } finally { clearInterval(meter); j.note = null; }
    }
    j.phase = 'finish'; j.done = expect; this.push(true);
    if (j.native) {
      const exe = path.join(j.dir, 'start.sh'); if (!(await exists(exe))) throw new Error('The installer finished but the game did not show up. Use Only download, and run the installer yourself.');
      lib.st(j.key).linux = { path: j.dir, exe, version: (units.find(u => u.kind === 'base') || units[0]).version, there: true };
    }
    await lib.refreshInstalled();
    const inst = lib.installOf(g);
    if (!inst) {
      const info = (await fsp.readdir(j.dir).catch(() => [])).some(f => /^goggame-\d+\.info$/i.test(f) || /\.exe$/i.test(f));
      if (!info) { const e = new Error('The installer finished but the game did not show up. Try running the installer window yourself.'); e.hint = 'manual'; throw e; }
    }
    const s = lib.st(j.key), rec = (s.installedFrom || []).filter(r => !units.some(u => u.desc === r.desc && u.lang === r.lang));
    s.installedFrom = [...rec, ...units.map(u => ({ name: u.name, desc: u.desc, version: u.version, lang: u.lang, kind: u.kind, os: u.os || 'windows', id: u.os ? null : inno.cachedId(u) }))];
    s.installedAt = Date.now(); s.verify = null;
    // Files an installer lists but chooses not to place (other languages, for example) are noted now so Verify won't call them missing later.
    if (inst && !j.native) { s.absent = await this.absentNow(g, inst); delete lib.sizes[g.key]; }
    await lib.saveState();
    await this.cleanup(j);
    lib.push(); lib.measure(); if (this.hooks.installed) await this.hooks.installed(j).catch(() => {});
    return { path: inst ? inst.path : j.dir };
  }
  // A game that is a plain zip is unpacked into its folder. Nothing in it is run, and nothing outside the folder is touched.
  async unzip(j, g, units) {
    const s = this.lib.st(j.key), was = s.portable; await fsp.mkdir(j.dir, { recursive: true });
    for (const u of units) { const l = await pack.extract(path.join(j.stage, u.files[0].name), u, j.dir, n => { j.done += n; this.push(); }); await pack.settle(j.dir, u.desc, l); }
    const base = units.find(u => u.start), exe = base ? await find(j.dir, base.start.split(/[\\/]+/).filter(x => x && x !== '..').join(path.sep)) : was && was.exe;
    if (!exe || !inside(j.dir, exe) || !(await exists(exe))) throw new Error('The files were unpacked, but the program that starts the game isn’t among them.');
    if (!isWin && !/\.(exe|bat|cmd|com)$/i.test(exe)) await fsp.chmod(exe, 0o755).catch(() => {});
    s.portable = { path: j.dir, exe, version: base ? base.version : was && was.version, there: true };
    // The game keeps its worlds or saves inside its own folder, so that is where the save backups look.
    if ((g.saves || []).length) s.saveDirs = [...(s.saveDirs || []).filter(d => !d.auto), ...g.saves.map(d => ({ dir: path.join(j.dir, ...d.split(/[\\/]+/).filter(x => x && x !== '..')), auto: true }))];
  }
  // Did this installer do everything, whatever it said at the end? Windows knows the game, its uninstaller was written just now, and every file on GOG's list is there.
  async finished(j, u, from) {
    await this.lib.refreshInstalled(); const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(), here = (this.lib.reg || []).filter(r => same(r.path, j.dir)), id = inno.cachedId(u), inst = here.find(r => r.id === id) || (u.kind === 'base' && here.find(r => r.exe)); if (!inst) return false;
    const un = (await fsp.readdir(j.dir).catch(() => [])).filter(n => /^unins\d+\.dat$/i.test(n)); let fresh = false; for (const n of un) { const s = await fsp.stat(path.join(j.dir, n)).catch(() => null); if (s && s.mtimeMs > from - 2000) fresh = true; } if (!fresh) return false;
    let list = await hashdb.read(j.dir, [inst.id]); if (!list.length) list = ((await this.lib.contents(this.lib.get(j.key), u).catch(() => null)) || { files: [] }).files; if (!list.length) return false;
    let all = true; await pool(list, 16, async f => { if (all && !(await exists(await find(j.dir, f.p)))) all = false; }); return all;
  }
  args(j, u) {
    const dir = `/DIR="${win.toWin(j.dir)}"`;
    if (j.silent === false) return dir;
    return `/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /NOGUI ${j.startMenu ? '' : '/NOICONS '}${dir}`;
  }
  async sizeOf(d) { const { dirSize } = require('./util'); return dirSize(d); }

  // Copies one file, resuming where it left off, and compares it with GOG's MD5 on the way through.
  async copy(g, dst, f, j) {
    const h = crypto.createHash('md5'), part = dst + '.part';
    const full = await fsp.stat(dst).catch(() => null);
    if (full && full.size === f.size) { j.done += f.size; return; }
    let pos = 0;
    const p = await fsp.stat(part).catch(() => null);
    if (p && p.size <= f.size) {
      for await (const b of fs.createReadStream(part, { highWaterMark: 1 << 20 })) { await j.ctl.gate(); j.ctl.check(); h.update(b); pos += b.length; j.done += b.length; }
    }
    j.file = f.name;
    const out = await fsp.open(part, pos ? 'r+' : 'w');
    try {
      for await (const b of this.lib.read(g, f, pos, j.ctl)) {
        await j.ctl.gate(); j.ctl.check();
        h.update(b);
        for (let o = 0; o < b.length;) o += (await out.write(b, o, b.length - o, pos + o)).bytesWritten;
        pos += b.length; j.done += b.length;
      }
    } finally { await out.close().catch(() => {}); }
    const md5 = h.digest('hex');
    if (pos !== f.size || (f.md5 && f.md5.toLowerCase() !== md5)) {
      await fsp.rm(part, { force: true }); j.done -= pos;
      const tries = (j.tries = j.tries || {});
      tries[f.name] = (tries[f.name] || 0) + 1;
      if (tries[f.name] < 2) return this.copy(g, dst, f, j);
      throw new Error(`${f.name} in your backup is damaged (it doesn't match GOG's checksum). Download it again with your backup tool, then retry.`);
    }
    await fsp.rename(part, dst);
  }

  async absentNow(g, inst) {
    const out = [];
    for (const { list } of await this.expected(g, inst)) await pool(list, 16, async f => { if (!(await exists(await find(inst.path, f.p)))) out.push(f.p); });
    return out;
  }
  // What should be on disk: the contents of every setup file that has been installed.
  async expected(g, inst) {
    const rec = this.lib.st(g.key).installedFrom;
    let units;
    if (rec) units = g.installers.filter(u => rec.some(r => r.name === u.name));
    else units = g.installers.filter(u => u.kind !== 'patch' && (inno.cachedId(u) === inst.id || (u.kind === 'dlc' && this.lib.unitInstalled(g, u))));
    if (!units.length) units = g.installers.filter(u => u.kind === 'base').slice(0, 1);
    // One language per game, unless Undercroft knows better.
    if (!rec) { const byId = new Map(); for (const u of units) { const k = inno.cachedId(u) || u.name; if (!byId.has(k) || u.lang === this.lib.settings.lang) byId.set(k, u); } units = [...byId.values()]; }
    const out = [];
    for (const u of units) { const c = await this.lib.contents(g, u).catch(() => null); out.push({ u, list: c ? c.files : await hashdb.read(inst.path, [inno.cachedId(u) || (u.kind === 'dlc' ? '' : inst.id)]) }); }
    return out;
  }

  // ---- verify --------------------------------------------------------------
  async do_verify(j) {
    const g = this.lib.get(j.key), inst = this.lib.installOf(g);
    if (!inst) throw new Error('This game is not installed.');
    if (inst.native) throw new Error('Linux versions can’t be checked file by file. If something is wrong with it, uninstall it and install it again.');
    j.phase = 'read'; this.push(true);
    let parts = await this.expected(g, inst);
    // Without the installer, the list GOG left in the game's folder does the job.
    if (!parts.some(x => x.list.length)) parts = [{ u: parts[0] ? parts[0].u : { name: '' }, list: await hashdb.read(inst.path) }];
    const want = new Map();
    for (const { list } of parts) for (const f of list) want.set(f.p.toLowerCase(), f);   // later installers win, as on disk
    if (!want.size) throw new Error(g.installers.length ? 'To check this game, UnderGOG needs its installer once. Connect to your server or folder and try again.' : 'There is no installer in your backup to compare this game with.');
    const s = this.lib.st(j.key), skip = new Set((s.absent || []).map(x => x.toLowerCase()));
    const files = [...want.values()].filter(f => !skip.has(f.p.toLowerCase()));
    await pool(files.filter(f => f.s == null), 16, async f => { const s = await fsp.stat(await find(inst.path, f.p)).catch(() => null); f.s = s ? s.size : 0; });
    j.phase = 'check'; j.total = files.reduce((a, f) => a + f.s, 0); j.done = 0; j.files = files.length;
    const missing = [], changed = [], settings = [];
    await pool(files, 3, async f => {
      await j.ctl.gate(); j.ctl.check();
      const p = await find(inst.path, f.p), st = await fsp.stat(p).catch(() => null);
      if (!inside(inst.path, p)) return;
      if (!st) { missing.push(f.p); j.done += f.s; return; }
      let ok = st.size === f.s;
      if (ok) ok = (await hashFile(p, f.t, { ctl: j.ctl, onBytes: n => (j.done += n) })) === f.h; else j.done += f.s;
      if (!ok) (SETTINGS_FILE.test(f.p) ? settings : changed).push(f.p);
    });
    const r = { at: Date.now(), files: files.length, missing: missing.sort(), changed: changed.sort(), settings: settings.sort(), units: parts.map(x => x.u.name).filter(Boolean), path: inst.path };
    s.verify = r; await this.lib.saveState(); this.lib.push();
    return r;
  }

  // ---- check the backup itself --------------------------------------------
  async do_checkbackup(j) {
    const games = j.key === '*' ? this.lib.games.filter(g => g.dir) : [this.lib.get(j.key)];
    const files = games.flatMap(g => [...this.lib.all(g).flatMap(u => u.files), ...g.extras].map(f => ({ g, f })));
    j.phase = 'check'; j.files = files.length; j.total = files.reduce((a, x) => a + x.f.size, 0); j.done = 0;
    const bad = [], gone = games.flatMap(g => g.installers.flatMap(u => u.missing.map(n => `${g.title}: ${n}`)));
    let unknown = 0;
    await pool(files, 2, async ({ g, f }) => {
      await j.ctl.gate(); j.ctl.check(); j.file = `${g.title}: ${f.name}`;
      if (f.want && f.want !== f.size) { bad.push(`${g.title}: ${f.name}`); j.done += f.size; return; }
      if (!f.md5) { unknown++; j.done += f.size; return; }
      if ((await hashFile(path.join(g.dir, f.rel), 'md5', { ctl: j.ctl, onBytes: n => (j.done += n) })) !== f.md5.toLowerCase()) bad.push(`${g.title}: ${f.name}`);
    });
    return { files: files.length, bad, gone, unknown };
  }

  // ---- uninstall -----------------------------------------------------------
  async do_uninstall(j) {
    const g = this.lib.get(j.key), inst = this.lib.installOf(g);
    if (!inst) return null;
    if (this.lib.running.has(j.key)) throw new Error('Close the game first, then press Retry.');
    j.phase = 'uninstall'; this.push(true);
    if (inst.native) {
      const s = this.lib.st(j.key), inIt = (s.saveDirs || []).map(d => d.dir).filter(d => inside(inst.path, d)); if (inIt.length) await require('./saves').backup(this.lib.settings.saveStore, g.title, inIt, 'before uninstalling');
      await fsp.rm(inst.path, { recursive: true, force: true }); await linux.dropEntries(inst.path); for (const k of ['linux', 'installedFrom', 'absent', 'verify']) delete s[k]; delete this.lib.sizes[j.key]; await this.lib.saveState(); await this.lib.refreshInstalled(); return { left: 0, path: inst.path };
    }
    if (inst.portable) {
      // Only the files the zips brought are removed. Worlds, saves and settings the game made itself stay in its folder.
      const s = this.lib.st(j.key), more = []; if (!(await pack.files(inst.path)).length) for (const { list } of await this.expected(g, inst).catch(() => [])) more.push(...list.map(f => f.p));
      await pack.remove(inst.path, more);
      for (const k of ['portable', 'installedFrom', 'absent', 'verify']) delete s[k]; delete this.lib.sizes[j.key]; await this.lib.saveState(); await this.lib.refreshInstalled();
      const left = []; for await (const f of require('./util').walk(inst.path)) { left.push(f); if (left.length > 500) break; }
      if (!left.length) await fsp.rm(inst.path, { recursive: true, force: true }).catch(() => {});
      return { left: left.length, path: inst.path };
    }
    const ids = new Set(g.installers.filter(u => u.kind === 'dlc').map(u => inno.cachedId(u)));
    const dlc = this.lib.reg.filter(r => r.id !== inst.id && (r.dependsOn === inst.id || ids.has(r.id)) && r.path.toLowerCase() === inst.path.toLowerCase());
    const steps = [];
    for (const r of [...dlc, inst]) { const f = r.uninstall || path.join(r.path, 'unins000.exe'); if (await exists(f) && !steps.some(s => s.file === f)) steps.push({ file: f, args: '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' }); }
    if (!steps.length) throw new Error('This game has no uninstaller. Delete its folder instead.');
    const codes = await this.hooks.runSetups(steps);
    if (codes.includes(1223)) throw Object.assign(new Error(INNO_EXIT[1223]), { hint: 'retry' });
    // Inno's uninstaller hands over to a copy of itself, so wait for the files to actually go.
    for (let i = 0; i < 90 && (await exists(inst.exe || path.join(inst.path, `goggame-${inst.id}.info`))); i++) await sleep(1000);
    await sleep(800);
    await this.lib.refreshInstalled();
    if (this.lib.installOf(g)) throw Object.assign(new Error('The uninstaller did not finish. Try it again.'), { hint: 'retry' });
    const s = this.lib.st(j.key); delete s.installedFrom; delete s.absent; delete s.verify; delete this.lib.sizes[j.key];
    await this.lib.saveState(); this.lib.push();
    const left = [];
    for await (const f of require('./util').walk(inst.path)) { left.push(f); if (left.length > 500) break; }
    if (!left.length) await fsp.rm(inst.path, { recursive: true, force: true }).catch(() => {});
    return { left: left.length, path: inst.path };
  }
}
const gb = n => (n >= 1e9 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB');

module.exports = { Jobs, gb, Cancelled, isWin };
