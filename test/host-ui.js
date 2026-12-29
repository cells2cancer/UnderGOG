// The home world in the real windows: the server window starts a real Luanti world, a connected computer sees it on Luanti's page and presses Join,
// and a real Luanti player goes in with exactly the words that button made. Pictures go to /tmp/shots.
// Needs UC_LUANTI, the same as host.js. UC_APP=/path/to/undergog-x.y.z.asar runs the packed update instead of the code here.
const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const R = '/tmp/fx', O = '/tmp/shots', ROOT = R + '/host-root2', LIB = R + '/lib-host', DS = R + '/data-hs', DC = R + '/data-hc'; fs.mkdirSync(O, { recursive: true });
const APP = process.env.UC_APP || path.join(__dirname, '..'), SRC = process.env.UC_LUANTI;
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const raw = (port, p, o = {}) => new Promise((y, n) => { const q = http.request({ host: '127.0.0.1', port, path: p, method: o.method || 'GET', headers: o.headers || {} }, r => { const b = []; r.on('data', d => b.push(d)); r.on('end', () => y({ s: r.statusCode, b: Buffer.concat(b) })); }); q.on('error', n); q.end(o.body); });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
if (!SRC || !fs.existsSync(path.join(SRC, 'bin', 'luanti'))) { console.log('skipped: set UC_LUANTI to a real Luanti to run this'); process.exit(0); }
(async () => {
  for (const d of [ROOT, LIB, DS, DC]) fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(R + '/GOG-Backup', ROOT, { recursive: true }); fs.mkdirSync(LIB, { recursive: true });
  for (const d of [DS, DC]) { fs.cpSync(R + '/data', d, { recursive: true }); fs.rmSync(d + '/state.json', { force: true }); }
  require('./host-fx').makeBackup(ROOT, SRC, '0.92.4');
  const env = { ...process.env, DISPLAY: ':77', UC_TEST: '1', UC_POLL: '2500', UC_FREE_TICK: '600000', UC_HOST_TEST: '1', UC_HOST_POLL: '300', UC_HOST_IDLE: '600000' }, quiet = a => a.process().stderr.on('data', d => { if (!/dbus|gpu|vaInit|ERROR:|Gtk|Fontconfig/i.test(d)) process.stdout.write('E ' + d); });
  const server = async () => { const S = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', APP + '/main/server-main.js'], cwd: __dirname + '/..', env: { ...env, UC_DATA: DS, UC_ROOT: ROOT } }), s = await S.firstWindow(); quiet(S); s.on('pageerror', e => console.log('SRV PAGEERR', e.message)); await s.waitForSelector('.code b'); await S.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 940)); return [S, s]; };
  let [S, s] = await server(); await s.waitForTimeout(8000); const code = await s.textContent('.code b'), port = await S.evaluate(() => global.__uc.srv.port);
  const shot = async (p, n, sel) => { if (sel) { await p.locator(sel).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(350); } await p.screenshot({ path: `${O}/${n}.png` }); };
  let world = s.locator('section.world'); await world.waitFor(); await shot(s, 'h01-server-before', 'section.world');
  let t = await world.textContent();
  ok('the server window offers a world, with VoxeLibre picked', /A Luanti world for everyone at home/.test(t) && /Start the world/.test(t) && (await world.locator('select').inputValue()) === 'voxelibre' && /Players can get hurt/.test(t) && !/is open/.test(t));
  ok('other computers can’t see it without the connect code', (await raw(port, '/ug/host')).s === 401);

  // ---- settings, then Start ----
  await world.locator('input[placeholder="Nobody"]').fill('Mom'); await s.keyboard.press('Tab'); await world.locator('label.toggle:has-text("Creative mode")').click(); await s.waitForTimeout(700);
  ok('the settings stick', await S.evaluate(() => { const v = global.__uc.host.view(); return v.admin === 'Mom' && v.creative && v.damage && !v.pvp; }));
  await shot(s, 'h02-server-set', 'section.world');
  await world.locator('button:has-text("Start the world")').click(); await world.locator('text=is open').waitFor({ timeout: 60000 }); await s.waitForTimeout(700); await shot(s, 'h03-server-open', 'section.world'); t = await world.textContent();
  const hport = await S.evaluate(() => global.__uc.host.view().port), pid = await S.evaluate(() => global.__uc.host._.pid());
  ok('the world is open: ' + t.replace(/\s+/g, ' ').slice(60, 150), /VoxeLibre is open\. Nobody is playing right now\./.test(t) && /Stop the world/.test(t) && new RegExp(`port ${hport}`).test(t) && /no passwords/.test(t) && alive(pid) && !/hasn't let the world through/.test(t));
  ok('the computer may sleep while nobody plays', !(await S.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3, 4].some(i => powerSaveBlocker.isStarted(i)))));

  // ---- another computer: connect, install Luanti, and look at its page ----
  const C = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', APP], cwd: __dirname + '/..', env: { ...env, UC_DATA: DC } }), c = await C.firstWindow(); quiet(C); c.on('pageerror', e => console.log('PAGEERR', e.message)); c.on('console', m => m.type() === 'error' && console.log('C', m.text().slice(0, 200)));
  await C.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 900));
  await c.waitForSelector('.two'); await c.waitForTimeout(3000); await c.click('.two button:first-child'); await c.waitForSelector('.choices button', { timeout: 15000 }); await c.fill('.codebox', code); await c.click('.modal .primary'); await c.waitForSelector('.cover', { timeout: 20000 }); await c.waitForTimeout(6000);
  await C.evaluate((_a, l) => { global.__uc.lib.settings.libraries = [l]; }, LIB);
  for (let i = 0; i < 40 && !(await C.evaluate(() => global.__uc.lib.games.some(g => g.key === 'luanti'))); i++) await c.waitForTimeout(500);
  await c.click('nav button:has-text("Settings")'); await c.waitForSelector('.paths.free button:has-text("Show it")', { timeout: 20000 }); await c.click('.paths.free button:has-text("Show it")'); await c.waitForSelector('.big.get');
  const note = c.locator('.note.home'); await note.waitFor({ timeout: 15000 }); await c.waitForTimeout(600); await shot(c, 'h04-page-not-installed'); t = await note.textContent();
  ok('Luanti’s page shows the open world: ' + t.replace(/\s+/g, ' ').slice(0, 110), /The home world is open/.test(t) && /with VoxeLibre/.test(t) && /Nobody is in it yet/.test(t) && /Install Luanti to join/.test(t) && !(await note.locator('button').count()));
  await c.click('.big.get'); await c.waitForSelector('.units'); await c.click('.modal footer .primary'); await c.waitForSelector('.big.go', { timeout: 90000 }); await c.waitForTimeout(1200);
  ok('installed, and now there is a Join button', fs.existsSync(LIB + '/Luanti/bin/luanti.exe') && (await note.locator('button:has-text("Join")').count()) === 1); await shot(c, 'h05-page-join');

  // ---- Join. The game itself can't be started through Wine here, so what UnderGOG was about to run is written down, and then run for real ----
  await C.evaluate(() => { global.__played = []; global.__uc.launcher.play = async (inst, task, args, o) => { global.__played.push({ file: task.file, args, cwd: task.cwd }); global.__end = o.onEnd; return { since: Date.now(), stop: async () => {}, end() {} }; }; });
  await note.locator('button:has-text("Join")').click(); await c.waitForSelector('.modal input'); await c.waitForTimeout(300); await shot(c, 'h06-name');
  ok('it asks for a name once', /Your name in the world/.test(await c.textContent('.modal')) && (await c.locator('.modal .primary').isDisabled()));
  await c.fill('.modal input', 'two words'); ok('a name with a space can’t be used', await c.locator('.modal .primary').isDisabled());
  await c.fill('.modal input', 'Mom'); await c.click('.modal .primary'); for (let i = 0; i < 40 && !(await C.evaluate(() => global.__played.length)); i++) await c.waitForTimeout(200);
  const run = (await C.evaluate(() => global.__played))[0] || {};
  ok('Join starts Luanti straight into the world: ' + run.args, run.file === LIB + '/Luanti/bin/luanti.exe' && new RegExp(`^--go --address [\\w.-]+ --port ${hport} --name Mom$`).test(run.args || '') && (await C.evaluate(() => global.__uc.lib.settings.playerName)) === 'Mom');
  fs.writeFileSync(LIB + '/player.conf', 'video_driver = null\nenable_sound = false\nviewing_range = 20\nenable_minimap = false\nenable_post_processing = false\n');
  const player = spawn(run.file, ['--config', LIB + '/player.conf', ...run.args.split(' ')], { cwd: run.cwd, stdio: 'ignore', env: { ...process.env, SDL_VIDEODRIVER: process.env.UC_SDL || 'dummy', ALSOFT_DRIVERS: 'null' } }), gone = new Promise(y => player.once('exit', y));
  await world.locator('text=1 player in it: Mom.').waitFor({ timeout: 60000 }); await s.waitForTimeout(500); await shot(s, 'h07-server-playing', 'section.world');
  ok('the server window shows who is playing', /1 player in it: Mom\./.test(await world.textContent()));
  ok('the computer stays awake while someone plays', await S.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3, 4].some(i => powerSaveBlocker.isStarted(i))));
  await note.locator('text=1 player in it: Mom.').waitFor({ timeout: 15000 }); await c.waitForTimeout(400); await shot(c, 'h08-page-playing');
  ok('and so does Luanti’s page, with no second Join while the game runs', /1 player in it: Mom\./.test(await note.textContent()) && !(await note.locator('button:has-text("Join")').count()) && (await c.locator('.big.run').count()) === 1);
  await s.locator('.srv section').last().scrollIntoViewIfNeeded(); await S.evaluate(() => global.__uc.api.updateApply()).then(() => ok('no restart for an update while someone plays', false), e => ok('no restart for an update while someone plays: ' + String(e.message).split('Error: ').pop(), /playing in the Luanti world/.test(e.message)));

  // ---- Stop with someone inside asks first ----
  await world.locator('button:has-text("Stop the world")').click(); await s.waitForSelector('.modal'); await s.waitForTimeout(300); await shot(s, 'h09-server-stop-ask');
  ok('stopping with a player inside asks first', /Mom is in it right now/.test(await s.textContent('.modal')) && /Nothing they built is lost/.test(await s.textContent('.modal'))); await s.keyboard.press('Escape'); await s.waitForTimeout(300);
  ok('and Escape leaves the world open', /is open/.test(await world.textContent()) && alive(pid));

  // ---- the player leaves ----
  player.kill('SIGINT'); await gone; await C.evaluate(() => global.__end(5)); await world.locator('text=Nobody is playing right now.').waitFor({ timeout: 30000 });
  ok('when the player leaves, the list is empty and the computer may sleep again', !(await S.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3, 4].some(i => powerSaveBlocker.isStarted(i)))));
  await note.locator('text=You play as').waitFor({ timeout: 15000 }); await c.waitForTimeout(300); await shot(c, 'h10-page-again'); t = await note.textContent();
  ok('next time Join needs no name: ' + t.replace(/\s+/g, ' ').slice(-60), /You play as Mom\./.test(t) && /Change name/.test(t) && (await note.locator('button:has-text("Join")').count()) === 1);
  await note.locator('button:has-text("Join")').click(); for (let i = 0; i < 40 && (await C.evaluate(() => global.__played.length)) < 2; i++) await c.waitForTimeout(200);
  ok('one press and it starts', (await C.evaluate(() => global.__played.length)) === 2 && !(await c.locator('.modal').count())); await C.evaluate(() => global.__end(1)); await c.waitForTimeout(600);

  // ---- an UnderGOG Server from before this says what to do ----
  await C.evaluate(() => { const r = global.__uc.lib.remote; global.__json = r.json; r.json = function (p, ...a) { return p === '/ug/host' ? Promise.reject(Object.assign(new Error('old'), { status: 404 })) : global.__json.call(this, p, ...a); }; });
  await c.locator('.note:has-text("Update UnderGOG Server first")').waitFor({ timeout: 15000 }); await shot(c, 'h11-page-old-server'); ok('an older server: the page says to update it', !(await c.locator('.note.home').count()));
  await C.evaluate(() => global.__uc.api.hostJoin('luanti', 'Mom')).then(() => ok('and Join says so too', false), e => ok('and Join says so too', /Update UnderGOG Server first/.test(e.message)));
  await C.evaluate(() => { global.__uc.lib.remote.json = global.__json; }); await note.waitFor({ timeout: 15000 });
  await C.evaluate(() => global.__uc.api.hostJoin('luanti', 'x y')).then(() => ok('a bad name is refused by the app itself', false), e => ok('a bad name is refused by the app itself', /19 letters/.test(e.message)));
  const other = await C.evaluate(() => global.__uc.lib.games.find(g => !g.other && g.backedUp).key);
  await C.evaluate((_e, k) => global.__uc.api.hostJoin(k, 'Mom'), other).then(() => ok('no other game can be sent there', false), e => ok('no other game can be sent there', /Only Luanti/.test(e.message)));

  // ---- Stop ----
  await world.locator('button:has-text("Stop the world")').click(); await world.locator('button:has-text("Start the world")').waitFor({ timeout: 30000 }); await s.waitForTimeout(500); await shot(s, 'h12-server-stopped', 'section.world');
  ok('Stop closes the world and Luanti with it', !alive(pid) && /VoxeLibre \(has a world\)/.test(await world.locator('select').textContent()) && /Open its folder/.test(await world.textContent()));
  await c.locator('.note:has-text("is closed right now")').waitFor({ timeout: 15000 }); await shot(c, 'h13-page-closed'); ok('Luanti’s page says the world is closed, and how to open it', /Start the world/.test(await c.locator('.note:has-text("is closed right now")').textContent()));
  await C.evaluate(() => global.__uc.api.hostJoin('luanti', 'Mom')).then(() => ok('Join into a closed world says why', false), e => ok('Join into a closed world says why', /isn’t running/.test(e.message)));

  // ---- the world goes down with the server, and comes back with it ----
  await world.locator('button:has-text("Start the world")').click(); await world.locator('text=is open').waitFor({ timeout: 60000 }); const pid2 = await S.evaluate(() => global.__uc.host._.pid());
  const closed = new Promise(y => S.process().once('exit', y)); await S.evaluate(() => { global.__uc.api.exit(); }).catch(() => {}); await Promise.race([closed, new Promise(y => setTimeout(y, 30000))]);
  ok('closing UnderGOG Server closes the world too, the gentle way', !alive(pid2) && /Shutting down/.test(fs.readFileSync(DS + '/luanti-host/log.txt', 'utf8').split('\n').slice(-6).join('\n')));
  [S, s] = await server(); world = s.locator('section.world'); await world.locator('text=is open').waitFor({ timeout: 90000 }); await shot(s, 'h14-server-back', 'section.world');
  ok('starting UnderGOG Server again opens the world by itself', /VoxeLibre is open/.test(await world.textContent()));
  await world.locator('button:has-text("Stop the world")').click(); await world.locator('button:has-text("Start the world")').waitFor({ timeout: 30000 });
  await C.close().catch(() => {}); await S.close().catch(() => {});
  console.log(process.exitCode ? 'HOST-UI FAILED' : 'HOST-UI OK'); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
