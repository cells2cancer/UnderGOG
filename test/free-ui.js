// Free games in the real windows: the server fetches Luanti because a connected computer asked, and that computer installs it. Pictures go to /tmp/shots.
// UC_FREE_PICS=<Luanti's code>/fastlane/metadata/android/en-US/images/phoneScreenshots puts Luanti's own pictures in them instead of noise.
const { _electron } = require('playwright-core'); const fs = require('fs'), http = require('http');
const { W, makeWorld, start, stop } = require('./free-net');
const R = '/tmp/fx', O = '/tmp/shots', ROOT = R + '/free-root2', LIB = R + '/lib-free2'; fs.mkdirSync(O, { recursive: true });
const APP = process.env.UC_APP || require('path').join(__dirname, '..');       // UC_APP=/path/to/undergog-x.y.z.asar runs the packed update instead of the code here
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const raw = (port, path, o = {}) => new Promise((y, n) => { const q = http.request({ host: '127.0.0.1', port, path, method: o.method || 'GET', headers: o.headers || {} }, r => { const b = []; r.on('data', d => b.push(d)); r.on('end', () => y({ s: r.statusCode, h: r.headers, b: Buffer.concat(b) })); }); q.on('error', n); q.end(o.body); });
(async () => {
  await start(); makeWorld('5.18.1', '0.118.1');
  for (const d of [ROOT, LIB, R + '/data-fs', R + '/data-fc']) fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(R + '/GOG-Backup', ROOT, { recursive: true }); fs.mkdirSync(LIB, { recursive: true });
  for (const d of ['/data-fs', '/data-fc']) { fs.cpSync(R + '/data', R + d, { recursive: true }); fs.rmSync(R + d + '/state.json', { force: true }); }
  const env = { ...process.env, DISPLAY: ':77', UC_TEST: '1', UC_POLL: '2500', UC_FREE_TICK: '600000' }, quiet = a => a.process().stderr.on('data', d => { if (!/dbus|gpu|vaInit|ERROR:|Gtk|Fontconfig/i.test(d)) process.stdout.write('E ' + d); });
  const S = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', APP + '/main/server-main.js'], cwd: __dirname + '/..', env: { ...env, UC_DATA: R + '/data-fs', UC_ROOT: ROOT } }), s = await S.firstWindow(); quiet(S); s.on('pageerror', e => console.log('SRV PAGEERR', e.message));
  await s.waitForSelector('.code b'); await s.waitForTimeout(9000); const code = await s.textContent('.code b'), port = await S.evaluate(() => global.__uc.srv.port);
  await S.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 900));
  const sfree = s.locator('section:has(> h3:text("Free games"))'); await sfree.scrollIntoViewIfNeeded(); await s.waitForTimeout(400); await s.screenshot({ path: O + '/f01-server-before.png' });
  ok('the server window offers Luanti', /Luanti/.test(await sfree.textContent()) && /Add to my library/.test(await sfree.textContent()));

  const C = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', APP], cwd: __dirname + '/..', env: { ...env, UC_DATA: R + '/data-fc' } }), c = await C.firstWindow(); quiet(C); c.on('pageerror', e => console.log('PAGEERR', e.message)); c.on('console', m => m.type() === 'error' && console.log('C', m.text().slice(0, 200)));
  await C.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 900));
  await c.waitForSelector('.two'); await c.waitForTimeout(3000); await c.click('.two button:first-child'); await c.waitForSelector('.choices button', { timeout: 15000 }); await c.fill('.codebox', code); await c.click('.modal .primary'); await c.waitForSelector('.cover', { timeout: 20000 }); await c.waitForTimeout(6000);
  await C.evaluate((_a, l) => { global.__uc.lib.settings.libraries = [l]; }, LIB);
  const before = await C.evaluate(() => global.__uc.lib.games.length); ok('connected, ' + before + ' games, none of them free yet', before > 50 && !(await C.evaluate(() => global.__uc.lib.games.some(g => g.other))));
  await c.click('nav button:has-text("Settings")'); const free = c.locator('section:has(> h2:text("Free games"))'); await free.waitFor(); await c.waitForSelector('.paths.free li'); await free.scrollIntoViewIfNeeded(); await c.waitForTimeout(500); await c.screenshot({ path: O + '/f02-settings-before.png' });
  ok('Settings has Free games, kept on the server', /on your server/.test(await free.textContent()) && /Luanti/.test(await free.textContent()));
  W.slow = 12000; await free.locator('button:has-text("Add to my library")').click(); await s.waitForSelector('.paths.free .jbar', { timeout: 8000 }); await s.waitForTimeout(700); await s.screenshot({ path: O + '/f04-server-busy.png' }); ok('the server window shows the download: ' + (await sfree.locator('li small').first().textContent()), /Downloading|Getting|Looking/.test(await sfree.textContent()));
  await c.waitForSelector('.paths.free .jbar', { timeout: 8000 }); await c.waitForTimeout(900); await c.screenshot({ path: O + '/f03-settings-busy.png' });
  ok('and so does the computer that asked: ' + (await free.locator('li small').first().textContent()), /Downloading|Getting/.test(await free.textContent()));
  W.slow = 0; await c.waitForSelector('.paths.free button:has-text("Show it")', { timeout: 60000 }); await c.waitForTimeout(600); await c.screenshot({ path: O + '/f05-settings-added.png' });
  ok('added: ' + (await free.locator('li small').first().textContent()), /in your library, version 5\.18\.1/.test(await free.textContent()));
  for (let i = 0; i < 40 && !(await C.evaluate(() => global.__uc.lib.games.some(g => g.key === 'luanti'))); i++) await c.waitForTimeout(500);
  ok('Luanti arrived in this computer’s library by itself', await C.evaluate(() => global.__uc.lib.games.some(g => g.key === 'luanti' && g.remote && g.other)));
  const A = R + '/data-fc/art/luanti', pics = () => { try { return fs.readdirSync(A).filter(f => /^p-/.test(f)).length; } catch { return 0; } };
  for (let i = 0; i < 60 && !(pics() >= 7 && fs.existsSync(A + '/cover.jpg') && fs.existsSync(A + '/hero.jpg')); i++) await c.waitForTimeout(500);
  ok('its cover and screenshots were copied from the server', pics() === 7 && fs.existsSync(A + '/cover.jpg') && fs.existsSync(A + '/hero.jpg') && fs.existsSync(A + '/logo.png'));
  await sfree.scrollIntoViewIfNeeded(); await s.waitForTimeout(500); await s.screenshot({ path: O + '/f06-server-added.png' });

  await c.click('nav button:has-text("Library")'); await c.fill('#q', 'lu'); await c.waitForTimeout(700); await c.screenshot({ path: O + '/f07-library.png' }); await c.fill('#q', '');
  await c.click('nav button:has-text("Settings")'); await free.waitFor(); await c.click('.paths.free button:has-text("Show it")'); await c.waitForSelector('.big.get'); await c.waitForTimeout(2500); await c.screenshot({ path: O + '/f08-game.png' });
  ok('its page: ' + (await c.textContent('.actbar')).slice(0, 60), await c.evaluate(() => !!document.querySelector('.hero-img') && document.querySelectorAll('.shots img').length > 0));
  await c.evaluate(() => document.querySelector('main').scrollTo(0, 700)); await c.waitForTimeout(500); await c.screenshot({ path: O + '/f09-game-2.png' }); await c.evaluate(() => document.querySelector('main').scrollTo(0, 99999)); await c.waitForTimeout(500); await c.screenshot({ path: O + '/f10-game-3.png' }); await c.evaluate(() => document.querySelector('main').scrollTo(0, 0));
  ok('says Website, not Store page', /Website/.test(await c.textContent('.links')) && !/Store page/.test(await c.textContent('.links')));
  await c.click('.big.get'); await c.waitForSelector('.units'); await c.waitForTimeout(900); await c.screenshot({ path: O + '/f11-install.png' });
  const modal = await c.textContent('.modal'); ok('Install window lists the game and the games to play in it', /Games to play in it/.test(modal) && /Mineclonia/.test(modal) && /VoxeLibre/.test(modal) && /Minetest Game/.test(modal) && !/GOG's own installer|More options/.test(modal));
  await c.click('.modal footer .primary'); await c.waitForSelector('.big.go', { timeout: 60000 }); await c.waitForTimeout(1500); await c.screenshot({ path: O + '/f12-installed.png' });
  ok('installed on this computer', fs.existsSync(LIB + '/Luanti/bin/luanti.exe') && fs.existsSync(LIB + '/Luanti/games/mineclone2/game.conf') && fs.existsSync(LIB + '/Luanti/games/mineclonia/game.conf'));
  await c.evaluate(() => document.querySelector('main').scrollTo(0, 99999)); await c.waitForTimeout(500); await c.screenshot({ path: O + '/f13-installed-2.png' }); await c.evaluate(() => document.querySelector('main').scrollTo(0, 0));
  await c.click('.sq[title=Properties]'); await c.waitForTimeout(400); await c.click('.props nav button:has-text("Installed files")'); await c.click('text=Verify files'); await c.waitForSelector('.vres', { timeout: 30000 }); await c.waitForTimeout(300); await c.screenshot({ path: O + '/f14-verify.png' }); ok('verify: ' + (await c.textContent('.vres')).slice(0, 70), /fine|good|All/i.test(await c.textContent('.vres')));
  await c.click('.props nav button:has-text("Save")'); await c.waitForTimeout(700); await c.screenshot({ path: O + '/f15-saves.png' }); await c.keyboard.press('Escape');

  // the guide: the hand-written part is there with no internet
  const gw = C.waitForEvent('window'); await C.evaluate(() => global.__uc.openGuide('luanti')); const q = await gw; await q.waitForTimeout(3000);
  const gshot = async n => fs.writeFileSync(`${O}/${n}.png`, Buffer.from(await C.evaluate(async ({ BrowserWindow }) => { const x = BrowserWindow.getAllWindows().find(w => /guide/i.test(w.getTitle())); return (await x.webContents.capturePage()).toPNG().toString('base64'); }), 'base64'));
  await gshot('f16-guide'); const gt = await q.evaluate(() => document.body.textContent); ok('guide has controls, cheats and no walkthrough', /Sneak/.test(gt) && /grantme all/.test(gt) && /Host Server/.test(gt) && !(await q.evaluate(() => !!document.querySelector('section#wiki'))));
  await q.evaluate(() => { const e = [...document.querySelectorAll('h2')].find(x => /Controls/.test(x.textContent)); if (e) e.scrollIntoView(); }); await q.waitForTimeout(500); await gshot('f17-guide-controls');
  await C.evaluate(({ BrowserWindow }) => { const x = BrowserWindow.getAllWindows().find(w => /guide/i.test(w.getTitle())); if (x) x.close(); });

  // the browser version lists it and hands out its files
  const J = { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}`, Host: `127.0.0.1:${port}` }, lg = await raw(port, '/web/login', { method: 'POST', headers: J, body: JSON.stringify({ code }) }), H = { Cookie: String(lg.h['set-cookie']).split(';')[0] };
  const wl = JSON.parse((await raw(port, '/web/games', { headers: H })).b), wg = JSON.parse((await raw(port, '/web/game?k=luanti', { headers: H })).b);
  ok('browser version lists it with its cover', wl.games.some(g => g.key === 'luanti' && /cover/.test(g.cover)) && wg.units.length === 4 && wg.screens.length === 7 && (await raw(port, wg.art.cover, { headers: H })).s === 200 && (await raw(port, wg.screens[0].t, { headers: H })).s === 200);
  const dl = await raw(port, '/web/get?k=luanti&f=' + encodeURIComponent(wg.units[0].files[0].name), { headers: H }); ok('and downloads its zip whole', dl.s === 200 && dl.b.length === wg.units[0].files[0].size);

  // uninstall from the window
  fs.mkdirSync(LIB + '/Luanti/worlds/home', { recursive: true }); fs.writeFileSync(LIB + '/Luanti/worlds/home/map.sqlite', 'w');
  await C.evaluate(() => global.__uc.api.uninstall('luanti')); await c.waitForSelector('.big.get', { timeout: 30000 }); await c.waitForTimeout(800); await c.screenshot({ path: O + '/f18-uninstalled.png' });
  ok('uninstalled, the world stays', !fs.existsSync(LIB + '/Luanti/bin') && fs.existsSync(LIB + '/Luanti/worlds/home/map.sqlite'));
  await C.evaluate(({ app }) => app.exit(0)).catch(() => {}); await S.evaluate(({ app }) => app.exit(0)).catch(() => {});

  // with no server: the app reads a backup folder itself, and keeps free games beside it
  const ROOT3 = R + '/free-root3'; fs.rmSync(ROOT3, { recursive: true, force: true }); fs.mkdirSync(ROOT3 + '/Tool', { recursive: true }); fs.mkdirSync(ROOT3 + '/Games'); for (const g of ['silence', 'hacknet', 'terraria', 'stardew_valley']) fs.cpSync(`${R}/GOG-Backup/Games/${g}`, `${ROOT3}/Games/${g}`, { recursive: true });
  fs.rmSync(R + '/data-ff', { recursive: true, force: true }); fs.cpSync(R + '/data', R + '/data-ff', { recursive: true });
  const F = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', APP], cwd: __dirname + '/..', env: { ...env, UC_DATA: R + '/data-ff', UC_ROOT: ROOT3, UC_LIB: LIB } }), f = await F.firstWindow(); quiet(F); f.on('pageerror', e => console.log('PAGEERR', e.message));
  await F.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 900)); await f.waitForSelector('.cover', { timeout: 30000 }); await f.waitForTimeout(3000);
  await f.click('nav button:has-text("Settings")'); const ff = f.locator('section:has(> h2:text("Free games"))'); await ff.waitFor(); await f.waitForSelector('.paths.free li'); await ff.scrollIntoViewIfNeeded(); await f.waitForTimeout(400); await f.screenshot({ path: O + '/f19-folder-before.png' });
  ok('folder mode: kept beside the backup', /beside your GOG backup/.test(await ff.textContent()) && /Add to my library/.test(await ff.textContent()));
  await ff.locator('button:has-text("Add to my library")').click(); await f.waitForSelector('.paths.free button:has-text("Show it")', { timeout: 60000 }); await f.waitForTimeout(2500); await f.screenshot({ path: O + '/f20-folder-added.png' });
  ok('added beside the folder', fs.existsSync(ROOT3 + '/Other games/luanti/!game.json') && (await F.evaluate(() => global.__uc.lib.games.some(g => g.key === 'luanti' && g.other && !g.remote))));
  await f.click('.paths.free button:has-text("Show it")'); await f.waitForSelector('.big.get'); await f.waitForTimeout(1500); await f.screenshot({ path: O + '/f21-folder-game.png' }); ok('and it opens', /Luanti/.test(await f.evaluate(() => (document.querySelector('.hero-logo') || {}).alt || '')));
  await F.evaluate(({ app }) => app.exit(0)).catch(() => {}); stop(); console.log(process.exitCode ? 'FREE-UI FAILED' : 'FREE-UI OK'); process.exit();
})().catch(e => { console.error('FAIL', e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
