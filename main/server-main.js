'use strict';
// UnderGOG Server: sits on the computer that holds the GOG backup and shares it with UnderGOG at home.
const { app, BrowserWindow, ipcMain, dialog, shell, net, Tray, Menu, nativeImage, clipboard, powerSaveBlocker, session, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const crypto = require('crypto');

if (process.env.UC_DATA) app.setPath('userData', process.env.UC_DATA);
const { settled } = require('./updates');
if (!app.requestSingleInstanceLock()) { settled(app.getPath('userData')); app.quit(); } else { app.on('second-instance', () => setTimeout(() => settled(app.getPath('userData')), 4000)); boot(); }

function boot() {
  app.setAppUserModelId('app.undergog.server');
  const U = require('./util'), win = require('./win'), meta = require('./meta'), inno = require('./inno'), extras = require('./extras'), guides = require('./guides'), wikis = require('./wikis'), keep = require('./keep'), linuxget = require('./linuxget'), free = require('./free'), host = require('./host');
  const { Library } = require('./library'), { Jobs } = require('./jobs'), { Server, makeCode } = require('./server'), lan = require('./net'), { Updates, PAGE, HOME } = require('./updates'); let upd = null;
  const linux = require('./linux'), headless = app.commandLine.getSwitchValue('ozone-platform') === 'headless';
  const data = app.getPath('userData'), icon = path.join(__dirname, '..', 'assets', U.isWin ? 'server.ico' : 'server.png');
  let w = null, tray = null, lib, jobs, srv, cfg, quitting = false, scan = null, block = null, problem = null;
  const cfgFile = path.join(data, 'server.json'), save = () => U.writeJson(cfgFile, cfg);
  const emit = (ch, d) => { if (w && !w.isDestroyed()) w.webContents.send('uc', ch, d); };
  const toast = (text, kind = 'ok') => emit('toast', { text, kind });

  // Windows knows which folders this computer shares, so the GOG-Backup share gives its own location away.
  async function guess() {
    const looks = async d => { try { const l = await fsp.readdir(d); return l.some(x => /^games$/i.test(x)) && (l.some(x => /^tool$/i.test(x)) || (await fsp.readdir(path.join(d, l.find(x => /^games$/i.test(x))))).length > 0); } catch { return false; } };
    const found = [];
    if (U.isWin) {
      const r = await win.run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\LanmanServer\\Shares']);
      for (const m of r.stdout.matchAll(/Path=([^\r\n]+?)(?:\\0|$)/gim)) found.push(m[1].trim());
      for (const c of 'CDEFGHIJKLMNOPQRSTUVWXYZ') found.push(`${c}:\\GOG-Backup`, `${c}:\\GOG Backup`);
    } else {
      if (process.env.UC_ROOT) found.push(process.env.UC_ROOT);
      const near = [os.homedir(), '/srv', '/data', '/mnt', '/media']; for (const d of ['/mnt', '/media', '/media/' + os.userInfo().username, '/run/media/' + os.userInfo().username]) for (const n of await fsp.readdir(d).catch(() => [])) near.push(path.join(d, n));
      for (const d of near) for (const n of await fsp.readdir(d).catch(() => [])) if (/^gog[-_ ]?backup$/i.test(n)) found.push(path.join(d, n));
    }
    for (const d of found.sort((a, b) => /gog/i.test(b) - /gog/i.test(a))) if (await looks(d)) return d;
    return null;
  }
  const atLogin = async on => { if (!app.isPackaged) return; if (U.isWin) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }); else if (!headless) await linux.autostart(!!on, 'undergog-server', { name: 'UnderGOG Server', icon: path.join(path.dirname(process.execPath), 'icon.png') }); };
  // With no screen, the things a person needs are written where the "undergog-server" command can show them.
  const note = () => { if (U.isWin || !lib) return; const a = lan.myAddress(); fsp.writeFile(path.join(data, 'status.txt'), `UnderGOG Server ${app.getVersion()} is ${problem ? 'not running: ' + problem : 'running'}\n\nConnect code:  ${cfg.code}\nAddress:       ${a}${srv && srv.port !== lan.PORT ? ':' + srv.port : ''}\nIn a browser:  http://${a}:${srv ? srv.port : lan.PORT}\nGOG backup:    ${lib.settings.roots[0] || 'not picked yet. Run: undergog-server --folder=/path/to/GOG-Backup'}\nGames:         ${lib.games.filter(g => g.backedUp).length}\n`).catch(() => {}); };
  const folderArg = async argv => { const d = (argv.find(x => x.startsWith('--folder=')) || '').slice(9); if (!d) return; await (lib.scanning || 0); await lib.setSettings({ roots: [path.resolve(d)] }); lib.games = []; await findBat(); watch(); lib.scan(); };
  const view = () => {
    const v = lib.view(), real = v.games.filter(g => g.backedUp), root = lib.settings.roots[0] || null;
    return {
      name: cfg.name, code: cfg.code, address: srv && srv.port ? `${lan.myAddress()}${srv.port === lan.PORT ? '' : ':' + srv.port}` : null, web: srv && srv.port ? lan.addresses().map(ip => `http://${ip}:${srv.port}`) : [], host: os.hostname(), problem, root, offline: lib.offline.length > 0, warnings: lib.warnings,
      games: real.length, size: real.reduce((n, g) => n + g.size, 0), bad: real.filter(g => g.incomplete).map(g => g.title), scan, pics: lib.pics || null, guides: guides.status(lib.games), wikis: wikis.view(), free: free.view(), host: host.view(), hostAt: lan.myAddress(), keep: keep.view(), jobs: jobs.view(), bat: lib.bat || null, lin: linuxGames(),
      devices: cfg.devices.map(({ id, name, at, seen }) => ({ id, name, at, seen })), active: srv ? srv.downloads() : [], startWithWindows: cfg.startWithWindows, linux: !U.isWin, version: app.getVersion(), update: upd ? upd.view() : null,
    };
  };
  let t; const push = () => { if (!t) t = setTimeout(() => { t = null; if (lib && jobs) { if (!headless) emit('server', view()); note(); } }, 250); };

  function tend() { // keep the computer awake only while something is being sent, or someone is playing in the world it hosts
    const busy = (srv && srv.active.size > 0) || host.playing() > 0;
    if (busy && block === null) block = powerSaveBlocker.start('prevent-app-suspension'); else if (!busy && block !== null) { powerSaveBlocker.stop(block); block = null; }
    push();
  }
  async function findBat() { const r = lib.settings.roots[0]; free.look(r).catch(() => {}); lib.bat = null; if (r) { const l = (await fsp.readdir(r).catch(() => [])).filter(f => (U.isWin ? /\.(bat|cmd)$/i : /\.sh$/i).test(f)); if (l.length === 1) lib.bat = path.join(r, l[0]); } push(); }

  // Games GOG also sells for Linux, and how many of those Linux versions the backup already holds.
  const linuxMissing = () => lib.games.filter(g => g.backedUp && !g.own && /^\d+$/.test(String(g.id)) && ((meta.peek(g.key) || {}).os || []).includes('linux') && !(g.others || []).some(u => u.os === 'linux')).map(g => ({ id: g.id, title: g.title, size: meta.peek(g.key).lin || 0 }));
  const linuxGames = () => { const m = linuxMissing(); return { have: lib.games.filter(g => (g.others || []).some(u => u.os === 'linux')).length, missing: m.length, size: m.reduce((n, g) => n + g.size, 0) }; };

  // The same as double-clicking it: its own window, started from its own folder.
  async function runBat(f) {
    if (!U.isWin && !process.env.UC_TEST) return linux.terminal(f, path.join(data, 'backup-log.txt'));
    const name = path.basename(f); if (!U.isWin || /[%"&^!]/.test(name)) { const e = await shell.openPath(f); if (e) throw new Error(e); return; }
    await new Promise((ok, no) => { const p = require('child_process').spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"start "UnderGOG backup" /D "${path.dirname(f)}" cmd.exe /c "${name}""`], { cwd: path.dirname(f), windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' }); p.on('error', no); p.on('exit', c => (c ? no(new Error('Windows couldn’t start your backup file.')) : ok())); });
  }

  // Watches the backup folder, and reads it again once things have been quiet for a moment.
  let eyes = [], calm = null, since = 0;
  async function watch() {
    eyes.forEach(x => x.close()); eyes = []; const r = lib.settings.roots[0]; if (!r) return;
    const stir = () => { const now = Date.now(); if (!since) since = now; clearTimeout(calm); calm = setTimeout(() => { since = 0; if (lib.scanning) return stir(); lib.scan({ quiet: true }); }, now - since > 4 * 60000 ? 0 : Number(process.env.UC_CALM) || 45000); };
    const games = (await fsp.readdir(r).catch(() => [])).find(x => /^games$/i.test(x));
    for (const d of [r, path.join(r, 'Tool'), games && path.join(r, games)].filter(Boolean)) try { const x = fs.watch(d, (_e, f) => { if (!/\.(log|tmp|part)$|token|resume/i.test(String(f || ''))) stir(); }); x.on('error', () => {}); eyes.push(x); } catch {}
  }

  function makeWindow() {
    w = new BrowserWindow({ width: 900, height: 640, minWidth: 720, minHeight: 480, show: false, backgroundColor: '#14181d', icon, title: 'UnderGOG Server', titleBarStyle: 'hidden', titleBarOverlay: { color: '#0e1115', symbolColor: '#9aa6b2', height: 38 }, webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
    w.removeMenu(); w.loadFile(path.join(__dirname, '..', 'renderer', 'server.html'));
    w.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) w.show(); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', e => e.preventDefault());
    w.on('close', e => { if (!quitting && tray) { e.preventDefault(); w.hide(); if (!cfg.toldTray) { cfg.toldTray = true; save(); if (Notification.isSupported()) new Notification({ title: 'UnderGOG Server is still running', body: 'It’s by the clock. Right-click it there to stop it.' }).show(); } } });
    w.on('closed', () => { w = null; });
  }
  const show = () => { if (!w) return; if (w.isMinimized()) w.restore(); w.show(); w.focus(); };
  // The world it hosts is closed first, the gentle way, so nothing people built is lost.
  const quit = async () => { quitting = true; guides.halt(); keep.halt(); await host.close().catch(() => {}); if (srv) srv.stop(); app.quit(); };
  const again = async () => { quitting = true; guides.halt(); keep.halt(); await host.close().catch(() => {}); if (srv) srv.stop(); app.relaunch(); app.quit(); };

  const api = {
    state: async () => view(),
    setFolder: async () => { const r = await dialog.showOpenDialog(w, { title: 'Pick your GOG backup folder', properties: ['openDirectory'] }); if (r.canceled) return; await (lib.scanning || 0); await lib.setSettings({ roots: [r.filePaths[0]] }); lib.games = []; await findBat(); watch(); lib.scan(); },
    rescan: async () => { const had = new Set(lib.games.filter(g => g.backedUp).map(g => g.key)); if (lib.scanning) await lib.scanning; await findBat(); await lib.scan(); if (lib.offline.length) throw new Error('That folder can’t be opened right now.'); return { fresh: lib.games.filter(g => g.backedUp && !had.has(g.key)).length, games: lib.games.filter(g => g.backedUp).length }; },
    openFolder: async () => { const e = await shell.openPath(lib.settings.roots[0]); if (e) throw new Error('Windows could not open that folder.'); },
    runBackup: async () => { if (!lib.bat) throw new Error('There is no backup file to run in that folder.'); await runBat(lib.bat); },
    linuxLook: async () => { const games = linuxMissing(), p = lib.bat ? await linuxget.plan(lib.bat, games.map(g => g.id)) : { why: 'nofile' }; return { games, bat: lib.bat, why: p.why || null, changes: p.changes || [], free: (await U.freeSpace(lib.settings.roots[0])).free }; },
    linuxAdd: async () => { const ids = linuxMissing().map(g => g.id); if (!lib.bat || !ids.length) throw new Error('There is nothing to add.'); const r = await linuxget.apply(lib.bat, ids, data); await runBat(r.once); },
    checkBackup: () => { jobs.add({ type: 'checkbackup', key: '*', title: 'Whole backup' }); },
    job: (op, id) => { if (['pause', 'resume', 'cancel'].includes(op)) return jobs[op](id); },
    newCode: async () => { cfg.code = makeCode(); await save(); push(); },
    remove: async id => { cfg.devices = cfg.devices.filter(d => d.id !== id); await save(); push(); },
    rename: async n => { n = String(n).trim().slice(0, 40); if (n) { cfg.name = n; await save(); push(); } },
    autostart: async on => { cfg.startWithWindows = !!on; await save(); await atLogin(cfg.startWithWindows); push(); },
    savePictures: () => { lib.keepOffline(); },
    // ---- free games: fetched from their makers and kept beside the GOG backup ----
    freeGet: n => free.start(n, lib.settings.roots[0], toast), freeStop: n => free.stop(n), freeCheck: () => free.check(lib.settings.roots[0], toast, true),
    // ---- the Luanti world this computer keeps open for everyone at home ----
    hostStart: () => host.start({ ask: true }), hostStop: () => host.stop(), hostSet: p => host.set(p), hostFirewall: () => host.firewall(),
    hostFolder: async () => { await fsp.mkdir(host.folder(), { recursive: true }); const e = await shell.openPath(host.folder()); if (e) throw new Error('That folder could not be opened.'); },
    wikiAll: async () => { for (const [k, v] of Object.entries(wikis.view())) if (!v.ready) await wikis.start(k, toast); },
    // ---- the folder for reinstalling without internet ----
    ...keep.api({ again, open: d => shell.openPath(d), pick: async title => { const r = await dialog.showOpenDialog(w, { title, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; } }),
    wikiGet: n => wikis.start(n, toast), wikiStop: n => wikis.stop(n), wikiRemove: n => wikis.remove(n),
    guidesNow: () => { guides.retry(); lib.keepGuides(lib.games); },
    guide: async () => { const f = path.join(data, 'UnderGOG guide.html'); await fsp.writeFile(f, await fsp.readFile(path.join(__dirname, '..', 'renderer', 'guide', 'guide.html'))); const e = await shell.openPath(f); if (e) throw new Error(e); },
    updateCheck: () => upd.check(), updateGet: () => upd.fetch(), updatePage: () => shell.openExternal(PAGE),
    updateApply: async () => { if (srv && srv.active.size) throw new Error('Someone is downloading a game right now. Restart when it’s done.'); if (host.playing()) throw new Error('Someone is playing in the Luanti world right now. Restart when they’re done.'); await again(); },
    openWeb: async () => { if (srv && srv.port) await shell.openExternal(`http://${lan.addresses()[0] || '127.0.0.1'}:${srv.port}/`); },
    copy: s => clipboard.writeText(String(s)),
    // Only computers on the same home network are let through, and only to this program.
    firewall: async () => {
      if (!U.isWin) return linux.firewall(srv.port, lan.FIND);
      const rule = 'UnderGOG Server', c = await win.runAsAdmin(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'), `/d /s /c "netsh advfirewall firewall delete rule name="${rule}" & netsh advfirewall firewall add rule name="${rule}" dir=in action=allow program="${process.execPath}" enable=yes profile=any remoteip=localsubnet"`);
      if (c === 1223) throw new Error('Windows asked for permission and it was not given.'); if (c) throw new Error('Windows would not change the firewall.');
    },
    exit: quit,
  };
  ipcMain.handle('uc', async (e, name, ...a) => { if (!w || e.sender !== w.webContents || !Object.hasOwn(api, name)) return { error: 'Not allowed' }; try { return { ok: await api[name](...a) }; } catch (err) { return { error: err.message || String(err) }; } });
  app.on('second-instance', (_e, argv) => { folderArg(argv).catch(() => {}); if (!headless && !argv.some(x => x.startsWith('--folder='))) show(); }); app.on('before-quit', () => { quitting = true; }); app.on('window-all-closed', () => {});

  app.whenReady().then(async () => {
    await keep.finish(data).catch(() => {});
    session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
    cfg = { id: crypto.randomUUID(), name: os.hostname(), code: makeCode(), devices: [], startWithWindows: true, ...(await U.readJson(cfgFile, {})) }; const first = !fs.existsSync(cfgFile); await save();
    meta.init(path.join(data, 'art'), (u, o) => net.fetch(u, o), require('./logo')(nativeImage));
    inno.init(U.isWin || app.isPackaged ? path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'tools'), 'innoextract', U.isWin ? 'innoextract.exe' : 'innoextract') : 'innoextract', path.join(data, 'store')); extras.init(path.join(data, 'extras'));
    lib = new Library(data, (ch, d) => { if (ch === 'scan') scan = d.busy ? d.text : null; if (ch === 'arrived' && d.fresh.length) toast(`New: ${d.fresh.slice(0, 3).map(g => g.title).join(', ')}${d.fresh.length > 3 ? ` and ${d.fresh.length - 3} more` : ''}`); if (srv && ch !== 'scan') srv.bump(); push(); });
    let wasBusy = false; await guides.init(data, (u, o) => net.fetch(u, o), () => { const b = guides.status([]).busy; if (wasBusy && !b && srv) srv.bump(); wasBusy = b; push(); });
    await keep.init({ data, who: 'server', pc: os.hostname(), get: (u, o) => net.fetch(u, { cache: 'no-store', ...o }), home: process.env.UC_UPDATES || HOME, tell: push });
    await wikis.init(data, (u, o) => net.fetch(u, o), push); setTimeout(wikis.resume, 15000); setInterval(wikis.resume, 10 * 60000);
    await free.init(data, (u, o) => net.fetch(u, { cache: 'no-store', ...o }), push, async () => { await (lib.scanning || 0); await lib.scan({ quiet: true }); });
    await host.init({ data, tell: () => tend(), say: toast, root: () => (lib ? lib.settings.roots[0] : null), name: () => cfg.name });
    lib.headless = true; await lib.open();
    if (!lib.settings.roots.length) { const g = await guess(); if (g) await lib.setSettings({ roots: [g] }); }
    jobs = new Jobs(lib, path.join(data, 'jobs.json'), push, { runSetups: async () => [], done: () => toast('Finished checking the backup.'), failed: j => toast(j.error, 'bad') }); await jobs.load();
    srv = new Server(lib, cfg, save, tend);
    try { await srv.start(); } catch (e) { problem = `The server could not start (${e.code || e.message}).`; }
    if (first) await atLogin(true).catch(() => {});
    if (!headless) makeWindow();
    if (!headless) try { tray = new Tray(U.isWin ? icon : nativeImage.createFromPath(icon).resize({ width: 16 })); tray.setToolTip('UnderGOG Server'); tray.on('click', show); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open', click: show }, { label: 'Look for new games', click: () => lib.scan() }, { type: 'separator' }, { label: 'Stop the server', click: quit }])); } catch {}
    upd = new Updates({ data, version: app.getVersion(), base: (global.__undergog || {}).base || app.getVersion(), get: (u, o) => net.fetch(u, { cache: 'no-store', ...o }), home: app.isPackaged ? null : process.env.UC_UPDATES, onChange: push });
    // A fresh install looks for what an earlier one saved. Otherwise the folder next to the backup is kept up to date.
    const tidy = async () => { const d = keep.beside(lib.settings.roots[0]); if (!keep.cfg().dir && d) await keep.put({ dir: d }); await keep.tidy(wikis.busy()); push(); };
    if (keep.wanted()) await keep.find([keep.beside(lib.settings.roots[0])]); setTimeout(() => tidy().catch(() => {}), Number(process.env.UC_TIDY) || 3 * 60000); setInterval(() => tidy().catch(() => {}), 30 * 60000);
    const look = () => upd.check().catch(() => {}); setTimeout(look, process.env.UC_UPDATES ? 500 : 8000); setInterval(look, 4 * 3600e3);
    await findBat(); watch(); await folderArg(process.argv); if (lib.settings.roots.length) lib.scan();
    host.boot();   // a world that was open when the server last closed opens again
    // Free games: a download that was cut off goes on, and once a day each one is checked for a newer version.
    const freeTick = () => { const r = lib.settings.roots[0]; free.resume(toast); if (r) free.check(r, toast).catch(() => {}); }; free.look(lib.settings.roots[0]).catch(() => {}); setTimeout(freeTick, Number(process.env.UC_FREE_TICK) || 25000); setInterval(freeTick, 10 * 60000);
    setInterval(() => { if (srv.active.size) push(); }, 1000);
    setInterval(() => { if (guides.status([]).busy) srv.bump(); }, 10 * 60000);       // let the other computers pick up finished guides along the way
    setInterval(() => { if (lib.settings.roots.length && Date.now() - (lib.lastScan || 0) > 10 * 60000) lib.scan({ quiet: true }); }, 60000);
    if (process.env.UC_TEST) global.__uc = { lib, srv, cfg, api, wikis, keep, free, host, guides: () => guides };
  });
}
