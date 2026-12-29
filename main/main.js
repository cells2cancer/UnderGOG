'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Tray, Menu, Notification, globalShortcut, screen, nativeImage, session, clipboard } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { spawn } = require('child_process');
const { Readable } = require('stream');

// --- Admin helper: when several installers run in a row, Windows only has to ask once. ---
const elevated = process.argv.find(a => a.startsWith('--run-setups='));
if (elevated) {
  (async () => {
    const steps = JSON.parse(Buffer.from(elevated.slice(13), 'base64').toString('utf8'));
    for (const [i, s] of steps.entries()) {
      const code = await new Promise(r => { const c = spawn(s.file, [s.args], { windowsVerbatimArguments: true, cwd: path.dirname(s.file) }); c.on('exit', x => r(x ?? 1)); c.on('error', () => r(1)); });
      if (code !== 0 && code !== 3010) return app.exit(10000 + i * 1000 + Math.min(code >>> 0, 999));
    }
    app.exit(0);
  })().catch(() => app.exit(1));
} else boot();

function boot() {
  if (process.env.UC_DATA) app.setPath('userData', process.env.UC_DATA);
  const { settled } = require('./updates');
  if (!app.requestSingleInstanceLock()) { settled(app.getPath('userData')); app.quit(); return; }
  app.on('second-instance', () => setTimeout(() => settled(app.getPath('userData')), 4000));
  app.setAppUserModelId('app.undercroft.library');
  protocol.registerSchemesAsPrivileged([{ scheme: 'uc', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

  const U = require('./util');
  const { Library } = require('./library');
  const { Jobs } = require('./jobs');
  const walkBooks = require('./walk'), guideIndex = require('./guideindex'), meta = require('./meta'), inno = require('./inno'), extras = require('./extras'), launcher = require('./launcher'), saves = require('./saves'), guides = require('./guides'), wikis = require('./wikis'), keep = require('./keep'), nonet = require('./nonet'), win = require('./win'), net2 = require('./remote'), keyTools = require('./keys'), shots = require('./shots'), { Updates } = require('./updates');
  let upd = null;
  const gameKeys = new keyTools.Keys(globalShortcut), free = require('./free');

  let win1 = null, tray = null, lib, jobs, quitting = false;
  const data = app.getPath('userData');
  if (!process.env.UC_DATA || process.env.UC_OLD) bringOver();

  const emit = (ch, d) => { if (ch === 'arrived') arrived(d); if (win1 && !win1.isDestroyed()) win1.webContents.send('uc', ch, d); if (ch === 'library') trayMenu(); };
  const toast = (text, kind = 'ok', extra) => emit('toast', { text, kind, ...extra });
  const linux = require('./linux'), toolPath = U.isWin || app.isPackaged ? path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'tools'), 'innoextract', U.isWin ? 'innoextract.exe' : 'innoextract') : 'innoextract';
  const iconPath = path.join(__dirname, '..', 'assets', U.isWin ? 'icon.ico' : 'icon.png');

  const listOf = l => l.slice(0, 3).map(g => g.title).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : '');
  function arrived({ fresh, up }) {
    if (fresh.length) { const t = `${fresh.length === 1 ? 'New game' : `${fresh.length} new games`}: ${listOf(fresh)}`; toast(t); notify('New in your library', listOf(fresh), fresh.length === 1 ? fresh[0].key : null); }
    if (up.length) toast(`Update ready: ${listOf(up)}`);
  }
  function notify(title, body, key) {
    if (!lib.settings.notify || (win1 && win1.isFocused()) || !Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: path.join(__dirname, '..', 'assets', 'icon.png') });
    n.on('click', () => { show(); if (key) emit('open', key); });
    n.show();
  }

  async function runSetups(steps) {
    if (steps.length === 1 || win.wine || !app.isPackaged) {
      const codes = [];
      for (const s of steps) { const c = await win.runAsAdmin(s.file, s.args); codes.push(c); if (c !== 0 && c !== 3010) break; }
      return codes;
    }
    const c = await win.runAsAdmin(process.execPath, '--run-setups=' + Buffer.from(JSON.stringify(steps.map(({ file, args }) => ({ file, args })))).toString('base64'));
    if (c === 0) return steps.map(() => 0);
    if (c >= 10000) { const i = Math.floor((c - 10000) / 1000); return [...steps.slice(0, i).map(() => 0), (c - 10000) % 1000 || 1]; }
    return [c];
  }

  // ---- files the window is allowed to show ----
  const served = new Set();                       // exact extracted files, added as they are opened
  const b64 = p => Buffer.from(p).toString('base64url');
  const serve = p => { served.add(path.resolve(p)); return 'uc://open/' + b64(p); };
  const MIME = { mp3: 'audio/mpeg', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', mkv: 'video/x-matroska', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', pdf: 'application/pdf', svg: 'image/svg+xml' };
  async function sendFile(file, req) {
    let st;
    try { st = await fsp.stat(file); } catch { return new Response('', { status: 404 }); }
    const headers = { 'Content-Type': MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'max-age=3600' };
    if (/\.img$/.test(file)) { headers['Content-Type'] = 'image/jpeg'; delete headers['X-Content-Type-Options']; }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
    let a = 0, b = st.size - 1, status = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - +m[2]);
      if (a > b) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${st.size}` } });
      status = 206; headers['Content-Range'] = `bytes ${a}-${b}/${st.size}`;
    }
    headers['Content-Length'] = String(b - a + 1);
    const rs = fs.createReadStream(file, { start: a, end: Math.max(a, b) });
    rs.on('error', () => {});
    return new Response(st.size ? Readable.toWeb(rs) : '', { status, headers });
  }
  async function handle(req) {
    const u = new URL(req.url), p = u.pathname.slice(1).split('/').map(decodeURIComponent);
    if (u.host === 'wiki') return wikis.serve(u, onServer(p[0]) && ((a, q) => lib.remote.wiki(a, q)));
    let f = null;
    if (u.host === 'art') { const d = meta.slot(p[0]); f = path.join(d, path.basename(p[1] || '')); if (!U.inside(d, f)) f = null; else if (lib.remote && /^[\w.-]+$/.test(p[1] || '') && !/^custom-/.test(p[1]) && !(await U.exists(f))) await lib.remote.save('/ug/asset', { k: p[0], f: p[1] }, null, f).catch(() => {}); }
    else if (u.host === 'shot') f = await meta.screenshot(p[0], +p[1], p[2] === 'full').catch(() => null);
    else if (u.host === 'pic') { if (/^p-[0-9a-f]{20}\.img$/.test(p[1] || '')) { f = path.join(meta.slot(p[0]), p[1]); if (!U.inside(path.join(data, 'art'), f)) f = null; else if (!(await U.exists(f))) f = await Promise.resolve(meta.savePic(p[0], p[1])).catch(() => null); } }
    else if (u.host === 'file') { f = p.join('/'); if (!/\.(jpe?g|png|webp)$/i.test(f) || !lib.games.some(g => g.localBg === f)) f = null; }
    else if (u.host === 'open') { f = Buffer.from(p[0], 'base64url').toString(); if (!served.has(path.resolve(f))) f = null; }
    return f ? sendFile(f, req) : new Response('', { status: 404 });
  }

  // This app used to be called Undercroft. Everything it kept moves over once, by renaming, so nothing is lost or downloaded twice.
  function bringOver() {
    const old = process.env.UC_OLD || path.join(app.getPath('appData'), 'Undercroft');
    const mv = (a, b) => { if (!fs.existsSync(a) || fs.existsSync(b)) return; fs.mkdirSync(path.dirname(b), { recursive: true }); try { fs.renameSync(a, b); } catch { try { fs.cpSync(a, b, { recursive: true }); } catch {} } };
    try {
      if (fs.existsSync(path.join(old, 'state.json')) || fs.existsSync(path.join(old, 'library.json'))) {
        for (const f of ['settings.json', 'state.json', 'library.json', 'sizes.json', 'sessions.json', 'jobs.json', 'window.json', 'art', 'extras']) mv(path.join(old, f), path.join(data, f));
        for (const f of ['ids.json', 'contents']) mv(path.join(old, 'cache', f), path.join(data, 'store', f));
      }
      mv(path.join(app.getPath('documents'), 'Undercroft Saves'), path.join(app.getPath('documents'), 'UnderGOG Saves'));
      for (const n of ['UnderGOG', 'Undercroft']) mv(path.join(app.getPath('pictures'), n), path.join(app.getPath('documents'), 'UnderGOG Screenshots'));
    } catch {}
  }
  // Desktop shortcuts made by the old name point at a program that no longer exists; aim them at this one.
  async function fixShortcuts() {
    if (!U.isWin || !app.isPackaged) return;
    const d = app.getPath('desktop');
    for (const f of await fsp.readdir(d).catch(() => [])) {
      if (!/\.lnk$/i.test(f)) continue;
      try { const p = path.join(d, f), l = shell.readShortcutLink(p); if (/\\Undercroft\.exe$/i.test(l.target) && /^--play=/.test(l.args || '')) shell.writeShortcutLink(p, 'update', { target: process.execPath }); } catch {}
    }
  }

  // ---- window, tray ----
  function makeWindow() {
    const b = JSON.parse((() => { try { return fs.readFileSync(path.join(data, 'window.json'), 'utf8'); } catch { return '{}'; } })());
    const ok = b.width && screen.getAllDisplays().some(d => b.x < d.bounds.x + d.bounds.width - 80 && b.x + b.width > d.bounds.x + 80 && b.y >= d.bounds.y - 10 && b.y < d.bounds.y + d.bounds.height - 60);
    win1 = new BrowserWindow({
      width: ok ? b.width : 1360, height: ok ? b.height : 820, ...(ok ? { x: b.x, y: b.y } : {}), minWidth: 940, minHeight: 560, show: false, backgroundColor: '#14181d', icon: iconPath, title: 'UnderGOG',
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#0e1115', symbolColor: '#9aa6b2', height: 38 },
      webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
    });
    if (b.max) win1.maximize();
    win1.removeMenu();
    win1.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    win1.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win1.show(); });
    win1.webContents.setWindowOpenHandler(({ url }) => { openUrl(url); return { action: 'deny' }; });
    win1.webContents.on('will-navigate', e => e.preventDefault());
    win1.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') win1.setFullScreen(!win1.isFullScreen()); });
    const remember = () => { if (!win1.isMinimized() && !win1.isFullScreen()) U.writeJson(path.join(data, 'window.json'), { ...win1.getNormalBounds(), max: win1.isMaximized() }).catch(() => {}); };
    let t; for (const ev of ['resize', 'move']) win1.on(ev, () => { clearTimeout(t); t = setTimeout(remember, 500); });
    win1.on('close', e => { if (!quitting && lib.settings.closeToTray && tray) { e.preventDefault(); win1.hide(); } });
    win1.on('closed', () => { win1 = null; if (!quitting) app.quit(); });
    win1.on('focus', () => { if (lib && Date.now() - (win1.lastReg || 0) > 20000) { win1.lastReg = Date.now(); lib.refreshInstalled().catch(() => {}); } if (lib && lib.settings.mode === 'server') poll().catch(() => {}); else if (lib && lib.lastScan && Date.now() - lib.lastScan > 5 * 60000) lib.scan({ quiet: true }); });
  }
  function show() { if (!win1) return; if (win1.isMinimized()) win1.restore(); win1.show(); win1.focus(); }
  function trayMenu() {
    if (!tray || !lib) return;
    clearTimeout(trayMenu.t);
    trayMenu.t = setTimeout(() => {
      const recent = lib.games.filter(g => lib.lastOf(g) && lib.installOf(g)).sort((a, b) => lib.lastOf(b) - lib.lastOf(a)).slice(0, 6);
      tray.setContextMenu(Menu.buildFromTemplate([
        ...recent.map(g => ({ label: (lib.st(g.key).title || g.title).replace(/&/g, '&&'), click: () => playGame(g.key).catch(e => { show(); toast(e.message, 'bad'); }) })), ...(recent.length ? [{ type: 'separator' }] : []),
        { label: 'Open library', click: () => { show(); emit('nav', 'library'); } }, { label: 'Downloads', click: () => { show(); emit('nav', 'downloads'); } }, { type: 'separator' },
        { label: 'Exit UnderGOG', click: () => quit() },
      ]));
    }, 300);
  }
  async function quit() {
    const busy = jobs.list.find(j => j.state === 'active' && (j.phase === 'install' || j.phase === 'uninstall'));
    if (busy) { show(); const r = await dialog.showMessageBox(win1, { type: 'warning', buttons: ['Keep open', 'Exit anyway'], defaultId: 0, cancelId: 0, message: `${busy.title} is still installing.`, detail: 'The installer keeps running if you exit, but UnderGOG won’t see it finish until you open it again.' }); if (r.response === 0) return; }
    quitting = true; jobs.save(); app.quit();
  }
  const openUrl = u => { if (/^https:\/\//i.test(u)) shell.openExternal(u); };

  // Manuals open in their own window so they can sit on another monitor while the game runs.
  function reader(file, title, o = {}) {
    const w = new BrowserWindow({ width: o.width || 900, height: 1000, title, icon: iconPath, backgroundColor: '#14181d', autoHideMenuBar: true, webPreferences: { plugins: true, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    w.removeMenu(); w.on('page-title-updated', e => e.preventDefault());
    w.webContents.setWindowOpenHandler(({ url }) => { openUrl(url); return { action: 'deny' }; });
    w.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') w.setFullScreen(!w.isFullScreen()); if (i.type === 'keyDown' && i.key === 'Escape' && w.isFullScreen()) w.setFullScreen(false); });
    w.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('file:')) { e.preventDefault(); openUrl(u); } });
    w.loadFile(file, o.hash ? { hash: o.hash } : {}); return w;
  }
  // One guide window per game, so pressing the button again brings back the one already open.
  const guideWins = new Map();
  async function guideFile(g) {
    const f = guides.file(g.key); if (await U.exists(f)) return f;
    if (g.remote && lib.remote) try { return await lib.remote.save('/ug/asset', { k: g.key, f: 'guide.html' }, null, f); } catch {}
    return guides.ensure(g);
  }
  // With a server, the guide lives there: the server changes it, then this computer takes the new copy. Without one, it's changed right here.
  async function walkOwn(g, far, here) {
    if (g.remote && lib.remote && !guides.special(g)) { const j = await far(); await lib.remote.save('/ug/asset', { k: g.key, f: 'guide.html' }, null, guides.file(g.key)); if (j && j.g) await guides.adopt({ [g.key]: j.g }, true); } else await here();
    const w = guideWins.get(g.key); if (w && !w.isDestroyed()) w.close();
  }
  async function openGuide(key, hash) {
    const g = lib.get(key), f = await guideFile(g), old = guideWins.get(key);
    if (old && !old.isDestroyed()) { old.loadFile(f, hash ? { hash } : {}); if (old.isMinimized()) old.restore(); old.focus(); return; }
    const w = reader(f, `${lib.st(key).title || g.title} guide`, { width: 1240, hash }); guideWins.set(key, w); w.on('closed', () => guideWins.delete(key));
  }

  // ---- playing ----
  const shotRoot = () => lib.settings.shotDir || path.join(app.getPath('documents'), 'UnderGOG Screenshots');
  const shotDir = g => path.join(shotRoot(), U.safeName(g.title));
  let shooting = false;
  async function capture() {
    const g = [...lib.running.values()].pop(); if (!g || shooting) return;
    shooting = true;
    try { const r = await shots.save(shotDir(lib.get(g.key)), g.title); if (r.error) toast(`Screenshot didn’t work. ${r.error}`, 'bad'); else emit('captured', g.key); return r; } finally { shooting = false; }
  }
  // Both keys are only watched while a game runs.
  function watchKeys() {
    if (!lib.running.size) { gameKeys.clear(); shots.close(); return; }
    const k = lib.settings.keys, bad = gameKeys.set({ shot: [k.shot, () => capture().catch(() => {})], show: [k.show, () => { win1.setAlwaysOnTop(true); show(); win1.setAlwaysOnTop(false); }] });
    shots.makeWindow().catch(() => {});
    if (bad.length) toast(`${bad.map(n => k[n]).join(' and ')} can’t be used on this computer. Pick another key in Settings.`, 'bad');
  }
  // more: extra words for the game's command line, on top of the person's own. Joining the home world uses it.
  async function playGame(key, pick, more) {
    const g = lib.get(key), inst = lib.installOf(g), s = lib.st(key);
    if (!inst) throw new Error('This game is not installed yet.');
    if (lib.running.has(key)) { throw new Error(`${g.title} is already running.`); }
    if (jobs.list.some(j => j.key === key && j.state === 'active' && j.lane === 'install')) throw new Error('Wait for the install to finish first.');
    const ts = await launcher.tasks(inst), can = ts.filter(t => t.kind === 'game' || t.kind === 'tool');
    if (!can.length) throw new Error('Could not find the program that starts this game. Use Properties > Installed files to pick it.');
    if (pick == null) { const i = can.findIndex(t => t.name === s.defaultTask); if (i >= 0) pick = i; else if (s.skipAsk || can.length === 1 || can.filter(t => t.kind === 'game').length < 2) pick = 0; else return { ask: can.map(t => ({ name: t.name, kind: t.kind })) }; }
    const run = { key, title: g.title, since: Date.now() };
    lib.running.set(key, run); s.last = Date.now(); lib.push();
    try {
      run.ctl = await launcher.play(inst, can[pick] || can[0], [s.launchArgs, more].filter(Boolean).join(' '), { onEnd: async secs => {
        lib.running.delete(key); watchKeys();
        await lib.touchSession(key, secs);
        await findSaves(g, inst).catch(() => {});
        if (lib.settings.autoSaveBackup && s.saveDirs && s.saveDirs.length) saves.backup(lib.settings.saveStore, g.title, s.saveDirs.map(d => d.dir)).catch(() => {});
      } });
    } catch (e) { lib.running.delete(key); lib.push(); throw e; }
    watchKeys();
    return { ok: true };
  }
  async function findSaves(g, inst) {
    const s = lib.st(g.key); if (s.saveDirs && s.saveDirs.length) return;
    const r = await saves.detect(inst, g.title, (meta.peek(g.key) || {}).developers || []);
    if (r.length) { s.saveDirs = r.map(x => ({ dir: x.dir, auto: true })); await lib.saveState(); }
  }
  async function shortcut(key) {
    const g = lib.get(key), inst = lib.installOf(g); if (!inst) throw new Error('Install the game first.');
    const ico = (await fsp.readdir(inst.path).catch(() => [])).find(f => new RegExp(`^goggame-${inst.id}\\.ico$`, 'i').test(f));
    const f = path.join(app.getPath('desktop'), U.safeName(g.title) + '.lnk');
    if (!U.isWin) { await linux.shortcut(f.replace(/\.lnk$/, '.desktop'), { name: g.title, comment: 'Play with UnderGOG', icon: path.join((await fsp.access(meta.slot(key) + '/icon.png').then(() => meta.slot(key), () => null)) || path.join(__dirname, '..', 'assets'), 'icon.png'), args: [`--play=${key}`] }); return f; }
    const ok = shell.writeShortcutLink(f, 'create', { target: process.execPath, args: `--play="${key}"`, description: g.title, icon: ico ? path.join(inst.path, ico) : inst.exe || process.execPath, iconIndex: 0 });
    if (!ok) throw new Error('Windows would not create the shortcut.');
    return f;
  }
  // Names of computers already used for the backup folder are good guesses for where the server runs.
  const hints = () => [...new Set([...lib.settings.roots.map(r => (/^\\\\([^\\]+)/.exec(r) || [])[1]), lib.settings.server && lib.settings.server.url].filter(Boolean))];
  const pcId = () => { const f = path.join(data, 'pc-id'); try { return fs.readFileSync(f, 'utf8'); } catch { const id = require('crypto').randomUUID(); try { fs.writeFileSync(f, id); } catch {} return id; } };
  // Asks the server every half minute whether anything changed. If it moved to a new address, finds it again by its id.
  let missed = 0;
  // ---- whole wikis: with a server they are kept there, once, and read from there. Any computer can keep its own copy too ----
  let far = null, farOld = false, farT = null, wikiSent = '';
  function wikiView() {
    const mine = wikis.view(); if (lib.settings.mode !== 'server') return mine; const off = !lib.remote || lib.offline.includes('server');
    return Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, { ...(far ? far[k] : { ...v, ready: false, busy: null, error: null }), at: 'server', off, old: farOld, here: v }]));
  }
  const onServer = k => !!(lib.settings.mode === 'server' && lib.remote && !lib.offline.includes('server') && far && far[k] && far[k].ready);
  // A copy for this computer comes from the server when it has one, so it needs no internet.
  const fromServer = k => { if (!onServer(k)) return null; const r = lib.remote; return { file: { file: far[k].file, size: far[k].size }, read: async at => { const s = await r.stream('/ug/wiki-file', { n: k }, at); return { ok: true, status: s.statusCode, body: s }; } }; };
  const tellWikis = () => { const v = wikiView(), s = JSON.stringify(v); if (s !== wikiSent) { wikiSent = s; emit('wikis', v); } };
  function takeFar(v) {
    for (const [k, w] of Object.entries(v)) if (w.ready && far && far[k] && !far[k].ready) toast(`${w.name} is on your server now.`);
    far = v; farOld = false; tellWikis(); clearTimeout(farT); if (Object.values(v).some(w => w.busy)) farT = setTimeout(askWikis, 2000);
  }
  async function askWikis() { const r = lib.remote; if (!r) return tellWikis(); try { const v = await r.json('/ug/wikis', {}, 8000); if (lib.remote === r) takeFar(v); } catch (e) { if (e.status === 404) { far = null; farOld = true; } tellWikis(); } }
  async function poll() {
    const r = lib.remote; if (!r || lib.scanning) return; askWikis();
    try { const i = await r.json('/ug/info', {}, 8000); missed = 0; if (lib.offline.includes('server') || (i.rev && i.rev !== lib.rev)) await lib.scan({ quiet: true }); } catch (e) {
      if (lib.remote !== r) return;
      if (!lib.offline.includes('server') && (e.status === 401 || ++missed >= 2)) { lib.offline = ['server', ...lib.offline]; if (e.status === 401) lib.warnings = [e.message]; lib.push(); }
      if (missed % 4 === 2) { const s = (await net2.discover(hints()).catch(() => [])).find(x => x.id === r.id); if (s && s.url !== r.url && lib.remote === r) { const c = { ...lib.settings.server, url: s.url }; await lib.setSettings({ server: c }); lib.connect(c); } }
    }
  }
  const argKey = argv => { const a = argv.find(x => x.startsWith('--play=')); return a ? a.slice(7).replace(/^"|"$/g, '') : null; };

  const extraOf = (key, name) => { const g = lib.get(key), e = g.extras.find(x => x.name === name); if (!e) throw new Error('That file is not in the backup any more.'); return [g, e]; };
  const offlineMsg = async (g, fn) => { try { return await fn(); } catch (e) { if (['ENOENT', 'UNKNOWN', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'EIO', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EPIPE'].includes(e.code)) throw new Error(g && g.remote ? 'Can’t reach the server right now. Check that UnderGOG Server is running.' : 'Can’t reach the backup right now. Check that the other computer is on.'); throw e; } };
  // Extras come out of the zip on this computer's drive, or one file at a time from the server.
  const seenLists = new Map();
  async function xList(key, name) {
    const [g, e] = extraOf(key, name); if (!g.remote) return extras.list(path.join(g.dir, e.rel));
    const k = `${key}|${name}|${e.size}`, f = path.join(data, 'store', 'lists', Buffer.from(k).toString('base64url').slice(-80) + '.json');
    if (seenLists.has(k)) return seenLists.get(k);
    let l; try { l = await lib.remote.json('/ug/extra', { k: key, n: name }, 120000); U.writeJson(f, l).catch(() => {}); } catch (err) { l = await U.readJson(f, null); if (!l) throw err; }
    seenLists.set(k, l); return l;
  }
  async function xGet(key, name, names, toDir, onProgress) {
    const [g, e] = extraOf(key, name); if (!g.remote) return extras.extract(path.join(g.dir, e.rel), names, toDir, onProgress);
    const root = toDir || extras.spot(name, e.size), want = (await xList(key, name)).filter(x => !names || names.includes(x.name)), files = {}, total = want.reduce((a, x) => a + x.size, 0); let done = 0;
    for (const x of want) {
      const d = extras.dest(root, x.name), st = await fsp.stat(d).catch(() => null); files[x.name] = d;
      if (st && st.size === x.size) { done += x.size; continue; }
      await lib.remote.save('/ug/entry', { k: key, n: name, f: x.name }, null, d, null);
      done += x.size; onProgress && onProgress(done, total);
    }
    return { root, files };
  }
  const progress = (key, name) => { let t = 0; return (a, b) => { if (Date.now() - t > 200 || a === b) { t = Date.now(); emit('unpack', { key, name, p: b ? a / b : 1 }); } }; };

  const api = {
    state: async () => ({ ...lib.view(), shotRoot: shotRoot(), jobs: jobs.view(), guides: guides.status(lib.games), wikis: wikiView(), keep: keep.view(), version: app.getVersion(), linux: U.isWin ? null : { wine: !!linux.wine(), how: linux.how() }, update: upd ? upd.view() : null }),
    detail: key => lib.detail(key),
    profile: async () => {
      const pics = [];
      await U.pool(lib.games.filter(g => lib.timeOf(g) || lib.lastOf(g)), 8, async g => { const d = shotDir(g); for (const f of await fsp.readdir(d).catch(() => [])) if (/\.png$/i.test(f)) pics.push({ key: g.key, name: f, url: serve(path.join(d, f)) }); });
      pics.sort((a, b) => b.name.localeCompare(a.name));
      return { ...lib.profile(), shots: pics.slice(0, 24), shotCount: pics.length };
    },
    rescan: async () => {
      const before = new Set(lib.games.filter(g => g.backedUp).map(g => g.key)); if (lib.scanning) await lib.scanning; await lib.scan(); if (lib.offline.length) return toast(lib.settings.mode === 'server' ? 'Can’t reach the server right now. Check that UnderGOG Server is running.' : 'Can’t reach the backup right now. Check that the other computer is on.', 'bad');
      if (!lib.games.some(g => g.backedUp && !before.has(g.key))) toast(lib.settings.mode === 'server' ? 'Nothing new on your server. A game you just bought shows up after the GOG backup has run there.' : 'Nothing new. A game you just bought shows up after your GOG backup has run.');
    },
    // ---- server ----
    servers: () => net2.discover(hints()),
    connectServer: async (address, code) => {
      const r = await offlineMsg(null, () => net2.pair(address, code, pcId()));
      await lib.setSettings({ server: r, mode: 'server' }); lib.connect(r);
      await (lib.scanning || 0); lib.scan(); return r.name;
    },
    forgetServer: async () => { lib.disconnect(); const roots = [...new Set([...lib.settings.roots, ...lib.settings.mine])]; await lib.setSettings({ server: null, roots, mine: [], mode: roots.length ? 'folder' : null }); await (lib.scanning || 0); lib.scan(); },
    refreshArt: async key => { if (lib.remote && !(key && lib.get(key).own)) return lib.mirror(); if (key) { const g = lib.get(key); await meta.fetchMeta(g, { force: true, altId: lib.idsOf(g)[0] }); lib.push(); lib.keepOffline(); } else lib.keepOffline(true); },
    keepOffline: () => { lib.keepOffline(); },
    set: async patch => {
      const allow = ['mode', 'roots', 'mine', 'libraries', 'lang', 'closeToTray', 'startWithWindows', 'autoSaveBackup', 'saveStore', 'shotDir', 'coverSize', 'sort', 'sortRev', 'notify', 'hideMissing', 'volume', 'guides', 'osFilter'];
      const p = Object.fromEntries(Object.entries(patch).filter(([k]) => allow.includes(k)));
      await lib.setSettings(p);
      if ('startWithWindows' in p && !U.isWin) await linux.autostart(p.startWithWindows, 'undergog', { name: 'UnderGOG', icon: path.join(path.dirname(process.execPath), 'icon.png') });
      if ('startWithWindows' in p && U.isWin) app.setLoginItemSettings({ openAtLogin: p.startWithWindows, args: ['--hidden'] });
      if ('roots' in p || 'mode' in p || 'mine' in p) { if (lib.settings.mode === 'server' && lib.settings.server) lib.connect(lib.settings.server); else lib.disconnect(); await (lib.scanning || 0); lib.scan(); }
    },
    setKey: async (name, combo) => {
      const names = { shot: 'Take a screenshot', show: 'Show UnderGOG', search: 'Search your games', back: 'Go back' }; if (!names[name]) return;
      if (combo) {
        const why = keyTools.problem(combo, name === 'shot' || name === 'show'); if (why) throw new Error(why);
        const same = Object.keys(names).find(n => n !== name && lib.settings.keys[n] === combo); if (same) throw new Error(`That’s already the key for “${names[same]}”.`);
      }
      await lib.setSettings({ keys: { ...lib.settings.keys, [name]: combo || '' } }); if (lib.running.size) watchKeys();
    },
    openShots: async () => { await fsp.mkdir(shotRoot(), { recursive: true }); const e = await shell.openPath(shotRoot()); if (e) throw new Error(e); },
    linuxHelp: async () => { const f = path.join(data, 'Games on Linux.html'); await fsp.writeFile(f, await fsp.readFile(path.join(__dirname, '..', 'renderer', 'guide', 'linux.html'))); const e = await shell.openPath(f); if (e) throw new Error(e); },
    guide: async () => { const f = path.join(data, 'UnderGOG guide.html'); await fsp.writeFile(f, await fsp.readFile(path.join(__dirname, '..', 'renderer', 'guide', 'guide.html'))); const e = await shell.openPath(f); if (e) throw new Error(e); },
    // ---- game guides ----
    gameGuide: (key, part) => openGuide(key, part),
    gameGuideAgain: async key => { const g = lib.get(key); if (g.remote && lib.remote && !guides.special(g)) { await offlineMsg(g, () => lib.remote.save('/ug/asset', { k: key, f: 'guide.html' }, null, guides.file(key))); } else await guides.refresh(g).catch(e => { throw new Error(/ENOTFOUND|INTERNET|fetch|network|abort/i.test(String(e.message) + e.code) ? 'No internet right now, so the guide you have was kept.' : e.message); }); lib.push(); const w = guideWins.get(key); if (w && !w.isDestroyed()) w.reload(); },
    // ---- walkthroughs: look for one online, or add one the owner saved themselves ----
    walkFind: key => openUrl('https://www.google.com/search?q=' + encodeURIComponent(`${lib.get(key).title} walkthrough`.replace(/[™®©]/g, ''))),
    walkAdd: async key => {
      const g = lib.get(key), r = await dialog.showOpenDialog(win1, { title: `Pick the walkthrough you saved for ${g.title}`, properties: ['openFile'], filters: [{ name: 'Text files and saved web pages', extensions: ['txt', 'text', 'md', 'nfo', 'faq', 'html', 'htm', 'xhtml'] }] }); if (r.canceled || !r.filePaths[0]) return null;
      const f = r.filePaths[0]; if ((await fsp.stat(f)).size > walkBooks.OWN_MAX) throw new Error('That file is too big. The limit is 30 MB.');
      await walkOwn(g, () => lib.remote.put('/ug/walk-own', { k: key, n: path.basename(f) }, fs.readFileSync(f)), async () => guides.addOwn(g, path.basename(f), await fsp.readFile(f))); return guides.row(key);
    },
    walkRemove: async key => { const g = lib.get(key); await walkOwn(g, () => lib.remote.post('/ug/walk-own-del?k=' + encodeURIComponent(key), {}), () => guides.removeOwn(g)); return guides.row(key); },
    gameGuideSave: async key => {
      const g = lib.get(key), f = await guideFile(g), r = await dialog.showSaveDialog(win1, { title: 'Save this guide', defaultPath: path.join(app.getPath('documents'), `${U.safeName(g.title)} guide.html`), filters: [{ name: 'Web page', extensions: ['html'] }] });
      if (r.canceled) return false; await fsp.copyFile(f, r.filePath); return true;
    },
    guidesNow: () => { guides.retry(); if (lib.remote) lib.mirror(); guides.run(lib.games.filter(g => !g.remote || guides.special(g))).catch(() => {}); },
    guidesSave: async () => {
      const r = await dialog.showOpenDialog(win1, { title: 'Where should the guides go?', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return 0;
      const d = path.join(r.filePaths[0], 'UnderGOG Guides'); await fsp.mkdir(d, { recursive: true }); let n = 0;
      const rows = []; for (const g of lib.games) try { const name = `${U.safeName(g.title)}.html`; await fsp.copyFile(await guideFile(g), path.join(d, name)); const w = guides.row(g.key) || {}; rows.push({ title: g.title, href: encodeURIComponent(name), walk: w.walk > 0 || w.mine > 0 }); n++; } catch {}
      if (rows.length) await fsp.writeFile(path.join(d, '!' + guideIndex.NAME), guideIndex.make(rows));       // the "!" keeps the list at the top of the folder
      shell.openPath(d); return n;
    },
    // ---- the folder for reinstalling without internet ----
    ...keep.api({ open: d => shell.openPath(d), pick: title => api.pickFolder(title), again: () => { quitting = true; app.relaunch(); app.quit(); } }),
    // ---- free games: with a server they are fetched and kept there. Without one, beside the backup folder this computer reads ----
    free: async () => {
      if (lib.settings.mode !== 'server') { const root = lib.settings.mode === 'folder' ? lib.settings.roots[0] : null; if (root && !free.busy() && Date.now() - (free.seen || 0) > 15000) { free.seen = Date.now(); await free.look(root).catch(() => {}); } return { at: 'here', can: !!root, list: free.view() }; }
      if (!lib.remote || lib.offline.includes('server')) return { at: 'server', off: true, list: free.view() };
      try {
        const list = await lib.remote.json('/ug/free', {}, 8000);
        // The moment the server has one, it belongs in the library here too.
        if (Object.entries(list).some(([id, f]) => f.added && !f.busy && !lib.games.some(g => g.free === id)) && !lib.scanning && Date.now() - (lib.lastScan || 0) > 4000) lib.scan({ quiet: true });
        return { at: 'server', list };
      } catch (e) { return e.status === 404 ? { at: 'server', old: true, list: free.view() } : { at: 'server', off: true, list: free.view() }; }
    },
    // ---- the Luanti world the server keeps open for everyone at home ----
    host: async () => {
      if (lib.settings.mode !== 'server' || !lib.remote || lib.offline.includes('server')) return null;
      try {
        const h = await lib.remote.json('/ug/host', {}, 6000);
        return { can: !!h.can, open: !!h.open, busy: !!h.busy, set: !!h.set, game: String(h.game || '').slice(0, 40), players: (Array.isArray(h.players) ? h.players : []).slice(0, 40).map(x => String(x).slice(0, 20)), server: (lib.settings.server || {}).name || 'your server' };
      } catch (e) { return e.status === 404 ? { old: true } : null; }
    },
    // Starts Luanti straight into that world. The address is the one this computer already reaches the server at.
    hostJoin: async (key, name) => {
      const g = lib.get(key); if (g.free !== 'luanti') throw new Error('Only Luanti can join that world.');
      name = String(name || '').trim(); if (!/^[A-Za-z0-9_-]{1,19}$/.test(name) || /^singleplayer$/i.test(name)) throw new Error('A name is up to 19 letters and numbers, with no spaces.');
      if (lib.settings.mode !== 'server' || !lib.remote) throw new Error('Connect to your server first.');
      let h; try { h = await lib.remote.json('/ug/host', {}, 6000); } catch (e) { throw new Error(e.status === 404 ? 'Update UnderGOG Server first. Then it can keep a world open.' : 'Can’t reach the server right now. Check that UnderGOG Server is running.'); }
      if (!h.open) throw new Error(h.busy ? 'The world is still getting ready. Try again in a moment.' : 'The world isn’t running. Start it in the UnderGOG Server window.');
      const at = new URL(lib.remote.url).hostname, port = Number(h.port); if (!/^[\w.-]+$/.test(at) || !(Number.isInteger(port) && port > 0 && port < 65536)) throw new Error('The server gave an address that can’t be used.');
      if (lib.settings.playerName !== name) await lib.setSettings({ playerName: name });
      return playGame(key, 0, `--go --address ${at} --port ${port} --name ${name}`);
    },
    freeGet: (id, what = 'get') => {
      if (!['get', 'stop', 'check'].includes(what)) return;
      if (lib.settings.mode !== 'server') return what === 'stop' ? free.stop(id) : what === 'check' ? free.check(lib.settings.roots[0], toast, true) : free.start(id, lib.settings.mode === 'folder' ? lib.settings.roots[0] : null, toast);
      if (!lib.remote) throw new Error('Can’t reach the server right now. Check that UnderGOG Server is running.');
      return lib.remote.post('/ug/free-' + what, { n: id }).catch(e => { throw e.status === 405 || e.status === 404 ? new Error('Update UnderGOG Server first. Then it can add free games.') : e.status ? e : new Error('Can’t reach the server right now. Check that UnderGOG Server is running.'); });
    },
    // ---- whole wikis for offline reading ----
    wikiOpen: async name => {
      if (lib.settings.mode === 'server') await askWikis(); if (!onServer(name)) await wikis._.reader(name);
      const old = guideWins.get('wiki:' + name); if (old && !old.isDestroyed()) { if (old.isMinimized()) old.restore(); old.focus(); return; }
      const w = new BrowserWindow({ width: 1280, height: 1000, title: wikis.ALL[name].name, icon: iconPath, backgroundColor: '#14181d', autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
      w.removeMenu(); w.on('page-title-updated', e => e.preventDefault()); w.webContents.setWindowOpenHandler(({ url }) => { openUrl(url); return { action: 'deny' }; });
      const stay = (e, url) => { if (!url.startsWith('uc://wiki/')) { e.preventDefault(); openUrl(url); } }; w.webContents.on('will-navigate', stay); w.webContents.on('will-frame-navigate', e => stay(e, e.url));
      w.loadURL(`uc://wiki/${name}/-/shell`); guideWins.set('wiki:' + name, w); w.on('closed', () => guideWins.delete('wiki:' + name));
    },
    wikiGet: async (name, where) => {
      if (where !== 'server' || lib.settings.mode !== 'server') return wikis.start(name, toast, fromServer(name));
      try { takeFar(await lib.remote.post('/ug/wiki-get', { n: name })); } catch (e) { throw e.status === 405 || e.status === 404 ? new Error('Update UnderGOG Server first. Then it can keep this wiki.') : e.status ? e : new Error('Can’t reach the server right now. Check that UnderGOG Server is running.'); }
    },
    wikiStop: async (name, where) => { if (where !== 'server' || lib.settings.mode !== 'server') return wikis.stop(name); takeFar(await lib.remote.post('/ug/wiki-stop', { n: name })); },
    wikiRemove: name => { const w = guideWins.get('wiki:' + name); if (w && !w.isDestroyed()) w.close(); return wikis.remove(name); },
    guidesState: () => guides.status(lib.games),
    updateCheck: () => upd.check(),
    updateGet: () => upd.fetch(),
    updatePage: () => shell.openExternal(require('./updates').PAGE),
    updateApply: async () => {
      if (lib.running.size) throw new Error('Close your game first, then restart UnderGOG.');
      if (jobs.list.some(j => j.state === 'active')) throw new Error('Something is still downloading or installing. Restart when it’s done.');
      quitting = true; app.relaunch(); app.quit();
    },
    holdKeys: async on => { gameKeys.paused = !!on; },
    game: async (key, patch) => {
      const s = lib.st(key), allow = ['fav', 'hidden', 'cols', 'notes', 'launchArgs', 'title', 'defaultTask', 'skipAsk', 'saveDirs', 'rating', 'review'];
      if ('rating' in patch) patch.rating = Math.min(5, Math.max(0, Math.round(+patch.rating || 0))) || null;
      if ('rating' in patch || 'review' in patch) s.ratedAt = Date.now();
      for (const k of Object.keys(patch)) if (allow.includes(k)) { if (patch[k] === null || patch[k] === '') delete s[k]; else s[k] = patch[k]; }
      const all = new Set(lib.state._collections || []); (patch.cols || []).forEach(c => all.add(c)); lib.state._collections = [...all];
      await lib.saveState(); lib.push();
    },
    noNet: async (key, on) => {
      const g = lib.get(key), inst = lib.installOf(g), s = lib.st(key); if (!inst) throw new Error('This game is not installed.');
      const r = await nonet.apply(key, g.title, inst, !!on); if (on) s.noNet = r.files; else delete s.noNet; await lib.saveState(); lib.push();
      toast(on ? (r.off ? 'The block is set, but Windows Firewall is turned off, so it does nothing yet. Turn the firewall on in Windows Security.' : `${g.title} can’t use the internet anymore.${lib.running.has(key) ? ' Restart the game to be sure.' : ''}`) : `${g.title} can use the internet again.`, r.off ? 'bad' : undefined);
    },
    collections: async (op, name, to) => {
      let c = lib.state._collections || [];
      if (op === 'add' && !c.includes(name)) c = [...c, name];
      if (op === 'remove') c = c.filter(x => x !== name);
      if (op === 'rename') c = [...new Set(c.map(x => (x === name ? to : x)))];
      lib.state._collections = c;
      if (op !== 'add') for (const [k, s] of Object.entries(lib.state)) if (k !== '_collections' && s.cols) s.cols = [...new Set(s.cols.map(x => (op === 'rename' && x === name ? to : x)).filter(x => op !== 'remove' || x !== name))];
      await lib.saveState(); lib.push();
    },
    play: (key, pick) => playGame(key, pick),
    tasks: async key => { const i = lib.installOf(lib.get(key)); return i ? (await launcher.tasks(i)).map(({ name, kind, url }) => ({ name, kind, url })) : []; },
    runTask: async (key, name) => { const i = lib.installOf(lib.get(key)), t = (await launcher.tasks(i)).find(x => x.name === name); if (!t) return; if (t.url) return openUrl(t.url); if (t.kind === 'document') { if (/\.pdf$/i.test(t.file)) return reader(t.file, t.name); const e = await shell.openPath(t.file); if (e) throw new Error(e); return; } const can = (await launcher.tasks(i)).filter(x => x.kind === 'game' || x.kind === 'tool'); return playGame(key, can.findIndex(x => x.name === name)); },
    stop: async (key, force) => { const r = lib.running.get(key); if (!r || !r.ctl) return; await r.ctl.stop(force); if (force) setTimeout(() => lib.running.get(key) === r && r.ctl.end(), 6000); },

    plan: async key => {                             // everything the Install window needs
      const g = lib.get(key), off = lib.offline.includes(g.root), inst = lib.installOf(g);
      const src = U.isWin ? g.installers : [...(g.others || []).filter(u => u.os === 'linux'), ...g.installers];
      const langs = [...new Set(src.map(u => u.lang).filter(Boolean))];
      const units = await Promise.all(src.map(async u => {
        const c = u.incomplete || u.os ? null : await lib.contents(g, u).catch(() => null);
        return { name: u.name, desc: u.desc, version: u.version, lang: u.lang, kind: u.kind, os: u.os || 'windows', size: u.size, isize: c ? c.size : null, incomplete: u.incomplete, installed: (!u.os || !!u.pack) && lib.unitInstalled(g, u), rec: (lib.st(key).installedFrom || []).some(r => r.name === u.name) };
      }));
      const libs = await Promise.all(lib.settings.libraries.map(async d => ({ dir: d, ...(await U.freeSpace(d)) })));
      return { other: !!g.other, addons: g.addons || null, units, libs, langs, lang: lib.settings.lang, folder: U.safeName(g.title), wine: U.isWin || !!linux.wine(), native: !!(inst && inst.native), onGog: !U.isWin && !src.some(u => u.os) && ((meta.peek(key) || {}).os || []).includes('linux'), offline: off, path: inst ? inst.path : null };
    },
    install: async (key, o) => {
      const g = lib.get(key), inst = lib.installOf(g);
      if (!o.units || !o.units.length) throw new Error('Nothing selected to install.');
      if (!g.backedUp) throw new Error('To install this, connect to your server or pick your GOG folder in Settings.');
      const order = lib.all(g).map(u => u.name), native = o.units.every(n => lib.unit(g, n).os === 'linux'); if (!native && o.units.some(n => lib.unit(g, n).os)) throw new Error('Pick either the Linux version or the Windows version.');
      const units = o.units.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b)); units.forEach(n => lib.unit(g, n));
      const libDir = inst ? path.dirname(inst.path) : o.lib;
      if (!inst && !lib.settings.libraries.includes(libDir)) throw new Error('Pick an install location first.');
      return jobs.add({ type: 'install', native, key, title: g.title, units, lib: libDir, dir: inst ? inst.path : path.join(libDir, U.safeName(g.title)), silent: o.silent !== false, shortcut: !!o.shortcut, startMenu: !!o.startMenu, label: o.label || null });
    },
    // Only the installer files, in a folder per game. What happens with them after that is up to the person.
    fetch: (key, o) => {
      const g = lib.get(key); if (!o.units || !o.units.length) throw new Error('Nothing selected to download.'); if (!g.backedUp) throw new Error('To download this, connect to your server or pick your GOG folder in Settings.');
      if (!lib.settings.libraries.includes(o.lib)) throw new Error('Pick a location first.'); o.units.forEach(n => lib.unit(g, n));
      return jobs.add({ type: 'fetch', key, title: g.title, units: o.units, lib: o.lib, dir: path.join(o.lib, 'Installers', U.safeName(g.title)) });
    },
    openFetched: async id => { const j = jobs.find(id), e = j && j.result && (await shell.openPath(j.result.path)); if (e) throw new Error('That folder can’t be opened. It may have been moved.'); },
    uninstall: key => jobs.add({ type: 'uninstall', key, title: lib.get(key).title }),
    verify: key => jobs.add({ type: 'verify', key, title: lib.get(key).title }),
    repair: key => { const g = lib.get(key); if (!g.backedUp) throw new Error('To repair this, connect to your server or pick your GOG folder in Settings.'); const v = lib.st(key).verify, inst = lib.installOf(g); if (!v || !inst) throw new Error('Verify the game first.'); return jobs.add({ type: 'install', key, title: g.title, units: v.units, lib: path.dirname(inst.path), dir: inst.path, silent: true, label: 'Repair' }); },
    update: key => { const g = lib.get(key), inst = lib.installOf(g), u = lib.updateFor(g); if (!u || !inst) throw new Error('Already up to date.'); const rec = lib.st(key).installedFrom; const was = (rec[0] || {}).os || 'windows', units = lib.all(g).filter(x => (x.os || 'windows') === was).filter(x => x.name === u.unit || (x.kind !== 'patch' && rec.some(r => r.desc === x.desc && r.lang === x.lang))).map(x => x.name); return jobs.add({ type: 'install', native: was === 'linux', key, title: g.title, units, lib: path.dirname(inst.path), dir: inst.path, silent: true, label: 'Update' }); },
    checkBackup: key => jobs.add({ type: 'checkbackup', key, title: key === '*' ? 'Whole backup' : lib.get(key).title }),
    job: (op, id, x) => { if (!['pause', 'resume', 'cancel', 'top', 'retry', 'clearDone'].includes(op)) return; return jobs[op](id, x); },

    browse: async (key, what) => {
      const g = lib.get(key), i = lib.installOf(g);
      const d = what === 'backup' ? g.dir : what === 'shots' ? shotDir(g) : what === 'saves' ? path.join(lib.settings.saveStore, U.safeName(g.title)) : i && i.path;
      if (!d && g.remote && what === 'backup') throw new Error('The backup is on the server, so it can’t be opened from here.');
      if (!d) throw new Error(what === 'backup' ? 'This game is not in your backup.' : 'This game is not installed.');
      if (what === 'shots' || what === 'saves') await fsp.mkdir(d, { recursive: true });
      const e = await shell.openPath(d); if (e) throw new Error(U.OSN + ' could not open that folder. If it is on the other computer, check that it is on.');
    },
    shortcut: async key => { await shortcut(key); toast('Shortcut added to your desktop.'); },
    locate: async key => {
      const r = await dialog.showOpenDialog(win1, { title: 'Pick the program that starts the game', properties: ['openFile'], ...(U.isWin ? { filters: [{ name: 'Programs', extensions: ['exe', 'bat', 'lnk'] }] } : {}) });
      if (r.canceled) return false;
      lib.st(key).manual = { exe: r.filePaths[0], path: path.dirname(r.filePaths[0]) }; await lib.saveState(); await lib.refreshInstalled(); return true;
    },
    forgetLocation: async key => { delete lib.st(key).manual; await lib.saveState(); await lib.refreshInstalled(); },
    pickFolder: async title => { const r = await dialog.showOpenDialog(win1, { title, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
    customArt: async (key, kind, clear) => {
      if (!['cover', 'hero', 'logo', 'icon'].includes(kind)) return;
      const s = lib.st(key); s.art = s.art || {};
      if (clear) { delete s.art[kind]; if (clear === 'none') s.art[kind] = 'none'; } else {
        const r = await dialog.showOpenDialog(win1, { title: 'Pick a picture', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
        if (r.canceled) return false; s.art[kind] = await meta.setCustom(key, kind, r.filePaths[0]);
      }
      await lib.saveState(); lib.push(); return true;
    },

    extraList: (key, name) => offlineMsg(null, () => xList(key, name)),
    // Gets files ready to view; returns addresses the window can load.
    extraOpen: (key, name, files) => offlineMsg(null, async () => { const r = await xGet(key, name, files, null, progress(key, name)); emit('unpack', { key, name, p: 1 }); return Object.fromEntries(Object.entries(r.files).map(([k, v]) => [k, serve(v)])); }),
    extraRead: (key, name, file) => offlineMsg(null, async () => { const r = await xGet(key, name, [file], null, progress(key, name)); emit('unpack', { key, name, p: 1 }); reader(Object.values(r.files)[0], `${lib.get(key).title} - ${path.basename(file)}`); }),
    extraText: (key, name, file) => offlineMsg(null, async () => { const r = await xGet(key, name, [file]); const b = await fsp.readFile(Object.values(r.files)[0]); const t = b.toString('utf8'); return (t.includes('\uFFFD') ? b.toString('latin1') : t).slice(0, 400000); }),
    extraExternal: (key, name, file) => offlineMsg(null, async () => {
      const p = Object.values((await xGet(key, name, file ? [file] : null, null, progress(key, name))).files)[0]; emit('unpack', { key, name, p: 1 });
      if (/\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jse|wsf|hta|reg|lnk|cpl|pif|jar)$/i.test(p)) { shell.showItemInFolder(p); return; }   // programs are shown, never run
      const e = await shell.openPath(p); if (e) throw new Error(U.OSN + ' has no program set up to open this file.');
    }),
    extraSave: (key, name, files) => offlineMsg(null, async () => {
      const r = await dialog.showOpenDialog(win1, { title: 'Save a copy to…', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return false;
      const to = path.join(r.filePaths[0], U.safeName(lib.get(key).title) + ' - ' + U.safeName(name.replace(/\.zip$/i, '')));
      await xGet(key, name, files || null, to, progress(key, name)); emit('unpack', { key, name, p: 1 }); shell.openPath(to); return true;
    }),
    allExtras: () => lib.games.flatMap(g => g.extras.map(e => ({ key: g.key, game: lib.st(g.key).title || g.title, name: e.name, title: e.title, type: e.type, size: e.size, art: lib.art(g) }))),
    cacheSize: () => extras.cacheSize(), clearCache: () => { served.clear(); return extras.clearCache(); },

    shots: async key => { const d = shotDir(lib.get(key)); const l = (await fsp.readdir(d).catch(() => [])).filter(f => /\.png$/i.test(f)).sort().reverse(); return l.map(f => ({ name: f, url: serve(path.join(d, f)) })); },
    deleteShot: async (key, name) => { await shell.trashItem(path.join(shotDir(lib.get(key)), path.basename(name))); },
    savesInfo: async key => { const g = lib.get(key), i = lib.installOf(g); if (i) await findSaves(g, i).catch(() => {}); return { dirs: lib.st(key).saveDirs || [], backups: await saves.list(lib.settings.saveStore, g.title) }; },
    saveBackup: async key => { const g = lib.get(key), d = (lib.st(key).saveDirs || []).map(x => x.dir); if (!d.length) throw new Error('Pick the folder this game saves to first.'); const r = await saves.backup(lib.settings.saveStore, g.title, d); if (!r) throw new Error('No save files there yet. Play the game first.'); return r; },
    saveRestore: async (key, name) => { if (lib.running.has(key)) throw new Error('Close the game first.'); return saves.restore(lib.settings.saveStore, lib.get(key).title, name); },
    freeSpace: d => U.freeSpace(d),
    openUrl, copy: t => clipboard.writeText(String(t)), fullscreen: () => win1.setFullScreen(!win1.isFullScreen()), exit: () => quit(),
  };
  ipcMain.handle('uc', async (e, name, ...args) => {
    if (!win1 || e.sender !== win1.webContents || !Object.hasOwn(api, name)) return { error: 'Not allowed' };
    try { return { ok: await api[name](...args) }; } catch (err) { return { error: err.message || String(err) }; }
  });

  app.on('second-instance', (_e, argv) => { const k = argKey(argv); if (k) playGame(k).then(r => { if (r.ask) { show(); emit('ask', { key: k, tasks: r.ask }); } }).catch(er => { show(); toast(er.message, 'bad'); }); else show(); });
  app.on('before-quit', () => { quitting = true; guides.halt(); keep.halt(); });
  app.on('window-all-closed', () => { if (quitting) app.quit(); });

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(p === 'fullscreen'));
    protocol.handle('uc', req => handle(req).catch(() => new Response('', { status: 500 })));
    process.env.UC_DOCUMENTS = app.getPath('documents');
    await keep.finish(data).catch(() => {}); win.setup(data);
    meta.init(path.join(data, 'art'), (u, o) => net.fetch(u, o), require('./logo')(nativeImage));
    inno.init(toolPath, path.join(data, 'store')); extras.init(path.join(data, 'extras'));
    lib = new Library(data, emit);
    { let t = null; await guides.init(data, (u, o) => net.fetch(u, o), () => { if (!t) t = setTimeout(() => { t = null; emit('guides', guides.status(lib.games)); }, 400); }, g => { const i = lib.installOf(g); return i ? i.path : null; }); }
    { let t = null; await keep.init({ data, who: 'app', pc: os.hostname(), get: (u, o) => net.fetch(u, { cache: 'no-store', ...o }), home: process.env.UC_UPDATES || require('./updates').HOME, tell: () => { if (!t) t = setTimeout(() => { t = null; emit('keep', keep.view()); }, 300); } }); }
    await wikis.init(data, (u, o) => net.fetch(u, o), () => tellWikis());
    await free.init(data, (u, o) => net.fetch(u, { cache: 'no-store', ...o }), () => {}, async () => { await (lib.scanning || 0); await lib.scan({ quiet: true }); });
    await fsp.mkdir(path.join(data, 'extras'), { recursive: true });
    const env = process.env.UC_ROOT ? { roots: [process.env.UC_ROOT], mode: 'folder', libraries: [process.env.UC_LIB] } : {};
    await lib.open({ saveStore: path.join(app.getPath('documents'), 'UnderGOG Saves'), ...env });
    jobs = new Jobs(lib, path.join(data, 'jobs.json'), emit, {
      runSetups,
      installed: async j => { const s = lib.st(j.key), i = lib.installOf(lib.get(j.key)); if (s.noNet && i && !i.native && (await nonet.programs(i)).some(p => !s.noNet.some(x => x.toLowerCase() === p.toLowerCase()))) toast(`${j.title} has a new program that isn’t blocked from the internet yet. Turn the block off and on again in Properties.`, 'bad'); },
      done: async j => {
        if (j.type === 'install') { if (j.shortcut) await shortcut(j.key).catch(() => {}); notify(`${j.title} is ready to play`, j.label === 'Repair' ? 'Repair finished.' : 'Install finished.', j.key); toast(`${j.title} is ready to play.`); if (j.label === 'Repair') jobs.add({ type: 'verify', key: j.key, title: j.title }); }
        if (j.type === 'fetch') { toast(`${j.title} is downloaded. It’s in ${j.dir}.`); notify(`${j.title} is downloaded`, j.dir, j.key); }
        if (j.type === 'uninstall') toast(j.result && j.result.left ? `${j.title} was removed. Some files it made (often saves) were left in its folder.` : `${j.title} was removed.`);
        if (j.type === 'verify' && j.result) { const n = j.result.missing.length + j.result.changed.length; toast(n ? `${j.title}: ${n} file${n === 1 ? ' needs' : 's need'} repair.` : `${j.title}: all ${j.result.files} files are fine.`, n ? 'warn' : 'ok'); notify(j.title, n ? `${n} files need repair.` : 'All files are fine.', j.key); }
        if (j.type === 'checkbackup' && j.result) { const n = j.result.bad.length + j.result.gone.length; toast(n ? `${n} backup file${n === 1 ? ' has' : 's have'} a problem. See Downloads.` : 'Backup files are all good.', n ? 'warn' : 'ok'); }
      },
      failed: j => { toast(`${j.title}: ${j.error}`, 'bad'); notify(j.title, j.error, j.key); },
    });
    lib.busy = key => jobs.list.some(j => j.key === key && j.state === 'active' && j.lane === 'install');
    await jobs.load();
    makeWindow(); fixShortcuts();
    if (U.isWin && app.isPackaged && lib.settings.startWithWindows) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
    try { tray = new Tray(U.isWin ? iconPath : nativeImage.createFromPath(iconPath).resize({ width: 16 })); tray.setToolTip('UnderGOG'); tray.on('click', show); trayMenu(); } catch {}
    const k = argKey(process.argv); if (k) win1.webContents.once('did-finish-load', () => playGame(k).then(r => r.ask && emit('ask', { key: k, tasks: r.ask })).catch(e => toast(e.message, 'bad')));
    win1.webContents.once('did-finish-load', () => lib.scan());
    // New games from a backup run show up by themselves, and anything not saved for offline yet gets another try.
    if (lib.settings.mode === 'folder' && !lib.settings.toldServer) setTimeout(async () => { const l = await net2.discover(hints()).catch(() => []); if (l.length) { await lib.setSettings({ toldServer: true }); toast(`UnderGOG Server is running on ${l[0].name}. You can connect to it in Settings.`); } }, 20000);
    upd = new Updates({ data, version: app.getVersion(), base: (global.__undergog || {}).base || app.getVersion(), get: (u, o) => net.fetch(u, { cache: 'no-store', ...o }), home: app.isPackaged ? null : process.env.UC_UPDATES, onChange: d => emit('update', d) });
    const look = () => upd.check().catch(() => {}); setTimeout(look, process.env.UC_UPDATES ? 500 : 8000); setInterval(look, 4 * 3600e3);
    if (keep.wanted() && !Object.keys(lib.state).length) keep.find(lib.settings.roots.map(keep.beside)).catch(() => {});
    setTimeout(() => keep.tidy(wikis.busy()).catch(() => {}), Number(process.env.UC_TIDY) || 5 * 60000); setInterval(() => keep.tidy(wikis.busy()).catch(() => {}), 30 * 60000);
    setInterval(() => { if (lib.remote && !far && !farOld && !lib.offline.includes('server')) askWikis(); else tellWikis(); }, 3000); setTimeout(() => wikis.resume(fromServer), 15000); setInterval(() => wikis.resume(fromServer), 10 * 60000);
    setInterval(() => poll().catch(() => {}), Number(process.env.UC_POLL) || 30000);
    // Free games kept beside this computer's own backup folder: a download that was cut off goes on, and once a day each one is checked for a newer version.
    const freeTick = () => { if (lib.settings.mode !== 'folder') return; const r = lib.settings.roots[0]; free.resume(toast); if (r) free.check(r, toast).catch(() => {}); }; setTimeout(freeTick, Number(process.env.UC_FREE_TICK) || 25000); setInterval(freeTick, 10 * 60000);
    setInterval(() => { if ((lib.settings.mode === 'folder' || lib.settings.mine.length) && Date.now() - (lib.lastScan || 0) > 15 * 60000) lib.scan({ quiet: true }); }, 60000);
    if (process.env.UC_TEST) global.__uc = { guides, wikis, keep, free, openGuide, lib, jobs, api, meta, gameKeys, capture, launcher };
  });
}
