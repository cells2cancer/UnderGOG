// Hosting a Luanti world, with no window: UnderGOG Server's own part unpacks Luanti from the backup, opens a world, sees a real player come and go,
// makes copies, takes a new version of the game, gets back up after a crash, steps aside for a busy port, and closes the world the gentle way.
//
// It runs a real Luanti. Point UC_LUANTI at a Luanti built for this computer as a client (bin/luanti, with builtin, games/devtest, textures, fonts and
// client beside it). The same program plays the server (--server) and the player, the way luanti.exe does on Windows. Without it, the test is skipped.
process.env.UC_TEST = '1'; process.env.UC_HOST_TEST = '1'; process.env.UC_HOST_POLL = '150'; process.env.UC_HOST_IDLE = '1500'; process.env.UC_HOST_BOOT = '60000';
const fs = require('fs'), path = require('path'), dgram = require('dgram'), { spawn } = require('child_process');
const R = '/tmp/fx', D = R + '/data-host', ROOT = R + '/host-root', PLAYER = R + '/host-player', M = '../main/';
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(100); } return false; };
const SRC = process.env.UC_LUANTI;
if (!SRC || !fs.existsSync(path.join(SRC, 'bin', 'luanti'))) { console.log('skipped: set UC_LUANTI to a real Luanti to run this'); process.exit(0); }

const { makeBackup: mk } = require('./host-fx'), makeBackup = (v, extra) => mk(ROOT, SRC, v, extra);
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

(async () => {
  for (const d of [D, ROOT, PLAYER]) fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
  const B = makeBackup('0.92.4');
  const free = require(M + 'free'), pack = require(M + 'pack'); await free.init(D, async () => { throw new Error('offline'); }); await free.look(ROOT);
  let host = require(M + 'host'), tells = 0; const H = D + '/luanti-host', W = H + '/worlds/voxelibre', said = [];
  const opts = { data: D, root: () => ROOT, name: () => 'Test "house"', tell: () => { tells++; }, say: t => said.push(t) };
  await host.init(opts);

  // ---- before anything ----
  let v = host.view();
  ok('can host here, nothing open, VoxeLibre picked', v.can && v.phase === 'off' && !v.on && v.game === 'voxelibre' && v.games[0].id === 'voxelibre' && v.games.length === 3 && v.added && v.players.length === 0);
  ok('the other computers are told it is closed', (p => p.v === 1 && p.can && !p.open && !p.busy && !p.set && p.game === 'VoxeLibre' && p.port === 30000)(host.pub()));
  await host.set({ creative: true, pvp: false, damage: true, admin: 'Mom' }); v = host.view(); ok('settings are kept', v.creative && v.damage && !v.pvp && v.admin === 'Mom');
  await host.set({ admin: 'two words' }).then(() => ok('a name with a space is refused', false), e => ok('a name with a space is refused: ' + e.message, /19 letters/.test(e.message) && host.view().admin === 'Mom'));
  await host.set({ game: 'not-a-game' }); ok('an unknown game changes nothing', host.view().game === 'voxelibre');
  await host.set({ game: 'mineclonia' });
  await host.start().then(() => ok('a game that isn’t in the backup can’t start', false), e => ok('a game that isn’t in the backup says so: ' + e.message, /Mineclonia isn’t in your backup/.test(e.message) && host.view().phase === 'off' && host.view().error === e.message));
  await host.stop(); await host.set({ game: 'voxelibre' }); ok('picking the game again clears the message', !host.view().error && !host.view().on);

  // A mod the family put in the world themselves must stay. This one also writes down what the player in charge is allowed to do.
  fs.mkdirSync(W + '/worldmods/probe', { recursive: true }); fs.writeFileSync(W + '/worldmods/probe/mod.conf', 'name = probe\n');
  fs.writeFileSync(W + '/worldmods/probe/init.lua', 'core.register_on_joinplayer(function(p) local n = p:get_player_name(); core.after(0.2, function() core.safe_file_write(core.get_worldpath() .. "/probe.json", core.write_json({ name = n, privs = core.get_player_privs(n), creative = core.settings:get_bool("creative_mode"), pvp = core.settings:get_bool("enable_pvp") })) end) end)\n');

  // ---- the first start ----
  tells = 0; const t0 = Date.now(); await host.start(); v = host.view(); const port = v.port;
  ok(`the world opens (${Date.now() - t0} ms)`, v.phase === 'on' && v.on && !v.error && tells > 2 && port >= 30000 && port < 30010);
  ok('Luanti and the game were unpacked from the backup', fs.existsSync(H + '/app/bin/luanti.exe') && fs.existsSync(H + '/app/builtin/init.lua') && fs.existsSync(H + '/app/games/mineclone2/game.conf') && JSON.parse(fs.readFileSync(H + '/app.json')).have.voxelibre.version === '0.92.4');
  const mt = fs.readFileSync(W + '/world.mt', 'utf8'), conf = fs.readFileSync(H + '/server.conf', 'utf8');
  ok('the world is made with the picked game', /^gameid = mineclone2$/m.test(mt) && fs.existsSync(W + '/map.sqlite'));
  ok('Luanti gets the settings', /^creative_mode = true$/m.test(conf) && /^enable_damage = true$/m.test(conf) && /^enable_pvp = false$/m.test(conf) && /^name = Mom$/m.test(conf) && /^server_announce = false$/m.test(conf) && new RegExp(`^port = ${port}$`, 'm').test(conf) && /^server_name = Test  house $/m.test(conf));
  ok('the helper is in the world and reports', fs.existsSync(W + '/worldmods/undergog_host/init.lua') && JSON.parse(fs.readFileSync(W + '/undergog_status.json')).up === true && fs.existsSync(W + '/worldmods/probe/init.lua'));
  ok('the other computers are told it is open', (p => p.open && !p.busy && p.set && p.port === port && p.players.length === 0)(host.pub()));
  await host.set({ creative: false }).then(() => ok('settings are locked while it runs', false), e => ok('settings are locked while it runs: ' + e.message, /Stop the world first/.test(e.message)));
  const pid1 = host._.pid(); await host.start(); ok('pressing Start twice keeps the one world', host._.pid() === pid1 && alive(pid1));
  // A line Luanti or a person added to the settings file stays there.
  fs.appendFileSync(H + '/server.conf', 'time_speed = 36\n');

  // ---- a real player joins, with the very words UnderGOG's Join button uses ----
  await pack.extract(B.engine, { into: '', anchor: 'bin/luanti.exe' }, PLAYER); fs.chmodSync(PLAYER + '/bin/luanti.exe', 0o755);
  fs.writeFileSync(PLAYER + '/client.conf', 'video_driver = null\nenable_sound = false\nviewing_range = 20\nenable_minimap = false\nenable_post_processing = false\n');
  const join = name => { const c = spawn(PLAYER + '/bin/luanti.exe', ['--config', PLAYER + '/client.conf', ...`--go --address 127.0.0.1 --port ${host.view().port} --name ${name}`.split(' ')], { cwd: PLAYER + '/bin', stdio: ['ignore', fs.openSync(PLAYER + `/${name}.txt`, 'w'), fs.openSync(PLAYER + `/${name}.txt`, 'a')], env: { ...process.env, SDL_VIDEODRIVER: process.env.UC_SDL || 'dummy', ALSOFT_DRIVERS: 'null' } }); c.gone = new Promise(y => c.once('exit', y)); return c; };
  let mom = join('Mom');
  ok('the player shows up in the server window', await until(() => host.view().players.join() === 'Mom', 60000) && host.playing() === 1 && host.pub().players.join() === 'Mom');
  ok('the player in charge runs the world and may hand out permissions, and the settings reached the game', await until(() => fs.existsSync(W + '/probe.json'), 8000) && (p => p.name === 'Mom' && p.privs.server === true && p.privs.privs === true && p.creative === true && p.pvp === false)(JSON.parse(fs.readFileSync(W + '/probe.json'))));
  const sunny = join('Sunny');
  ok('a second player is seen too', await until(() => host.view().players.length === 2 && host.view().players.includes('Sunny'), 60000));
  ok('a new player needs no password and is only a player', await until(() => { try { return JSON.parse(fs.readFileSync(W + '/probe.json')).name === 'Sunny'; } catch { return false; } }, 8000) && (p => !p.privs.server && p.privs.interact === true)(JSON.parse(fs.readFileSync(W + '/probe.json'))));
  ok('no copy is made while people play', !fs.existsSync(H + '/copies') && host.view().phase === 'on');
  sunny.kill('SIGINT'); await sunny.gone; ok('a player who leaves is taken off the list', await until(() => host.view().players.join() === 'Mom', 20000));
  mom.kill('SIGINT'); await mom.gone; ok('the world is empty again', await until(() => host.playing() === 0, 20000));

  // ---- once people have played and gone, the world closes for a moment and a copy is made ----
  const copies = () => (fs.existsSync(H + '/copies/voxelibre') ? fs.readdirSync(H + '/copies/voxelibre').filter(n => !/\.part$/.test(n)) : []);
  ok('a copy is made by itself', await until(() => copies().length === 1 && host.view().phase === 'on', 40000) && host.view().copies === 1 && host._.pid() !== pid1 && !alive(pid1));
  const c1 = H + '/copies/voxelibre/' + copies()[0];
  ok('the copy is a whole world, without the helper’s notes', fs.existsSync(c1 + '/world.mt') && fs.statSync(c1 + '/map.sqlite').size > 0 && fs.existsSync(c1 + '/auth.sqlite') && !fs.existsSync(c1 + '/undergog_status.json') && !fs.existsSync(c1 + '/undergog_stop') && fs.existsSync(c1 + '/worldmods/probe/init.lua'));
  await sleep(2500); ok('an empty world nobody played in gets no more copies', copies().length === 1 && host.view().phase === 'on');
  ok('the added settings line survived the restart', /^time_speed = 36$/m.test(fs.readFileSync(H + '/server.conf', 'utf8')) && (fs.readFileSync(H + '/server.conf', 'utf8').match(/^creative_mode/gm) || []).length === 1);

  // ---- the player comes back to the same world, with the same name ----
  mom = join('Mom'); ok('the same player gets back in after the restart', await until(() => host.view().players.join() === 'Mom', 60000));
  mom.kill('SIGINT'); await mom.gone; await until(() => host.playing() === 0, 20000);
  ok('a second copy follows the second visit', await until(() => copies().length === 2 && host.view().phase === 'on', 40000));

  // ---- Luanti stops by itself: the world is opened again ----
  const pid2 = host._.pid(); process.kill(pid2, 'SIGKILL');
  ok('after a crash the world comes back', await until(() => host.view().phase === 'on' && host._.pid() && host._.pid() !== pid2, 40000) && host.view().on && !host.view().error);

  // ---- stop, and a new version of the game in the backup ----
  const pid3 = host._.pid(); await host.stop(); v = host.view();
  ok('Stop closes it the gentle way', v.phase === 'off' && !v.on && !alive(pid3) && JSON.parse(fs.readFileSync(W + '/undergog_status.json')).up === false && /Shutting down/.test(fs.readFileSync(H + '/log.txt', 'utf8')) && !host.pub().open && host.pub().set === true);
  makeBackup('0.93.0', [['new_in_this_version.txt', 'hello']]); const before = copies().length; fs.writeFileSync(W + '/keep-me.txt', 'built by hand');
  await host.start(); v = host.view();
  ok('the new version of the game is unpacked', v.phase === 'on' && fs.existsSync(H + '/app/games/mineclone2/new_in_this_version.txt') && JSON.parse(fs.readFileSync(H + '/app.json')).have.voxelibre.version === '0.93.0');
  ok('a copy was made before the new version touched the world, and the world is still there', copies().length === Math.min(4, before + 1) && fs.existsSync(W + '/keep-me.txt') && fs.existsSync(W + '/map.sqlite'));

  // ---- the backup drive is away: the world still starts from what is unpacked ----
  await host.stop(); fs.renameSync(ROOT, ROOT + '-away'); await host.start(); ok('it starts without the backup drive', host.view().phase === 'on'); await host.stop(); fs.renameSync(ROOT + '-away', ROOT);

  // ---- something else already uses the port ----
  const squat = dgram.createSocket('udp4'); await new Promise(y => squat.bind(port, y));
  await host.start(); ok(`a busy port is stepped around (${host.view().port})`, host.view().phase === 'on' && host.view().port === port + 1 && host.pub().port === port + 1);
  await host.stop(); await new Promise(y => squat.close(y));

  // ---- a world left open by an UnderGOG Server that was cut off is closed before a new one starts ----
  const orphan = spawn(H + '/app/bin/luanti.exe', ['--server', '--world', W, '--gameid', 'mineclone2', '--config', H + '/server.conf', '--port', String(port), '--logfile', H + '/orphan.txt'], { stdio: 'ignore' }); let orphanGone = false; orphan.once('exit', () => { orphanGone = true; });
  ok('(a stray world is running)', await until(() => { try { return JSON.parse(fs.readFileSync(W + '/undergog_status.json')).up === true; } catch { return false; } }, 30000));
  await host.start(); ok('the stray world was asked to close, and the new one is open', orphanGone && host.view().phase === 'on' && alive(host._.pid()));

  // ---- UnderGOG Server closes and opens again: the world goes with it and comes back by itself ----
  const pid4 = host._.pid(); await host.close(); ok('closing the server closes the world', !alive(pid4) && JSON.parse(fs.readFileSync(H + '/host.json')).on === true);
  delete require.cache[require.resolve(M + 'host')]; host = require(M + 'host'); await host.init(opts); ok('a fresh server remembers', host.view().on && host.view().phase === 'off' && host.view().admin === 'Mom' && host.view().copies >= 2);
  host.boot(); ok('and opens the world by itself', await until(() => host.view().phase === 'on', 40000));
  await host.stop(); ok('stopped for good', !host.view().on && host.view().phase === 'off');

  // ---- at most four copies are kept ----
  for (let i = 0; i < 4; i++) { fs.mkdirSync(`${H}/copies/voxelibre/2020-01-0${i + 1} 10.00.00`); } JSON.parse(fs.readFileSync(H + '/host.json')); const hj = JSON.parse(fs.readFileSync(H + '/host.json')); hj.dirty = { voxelibre: true }; fs.writeFileSync(H + '/host.json', JSON.stringify(hj));
  delete require.cache[require.resolve(M + 'host')]; host = require(M + 'host'); await host.init(opts); await host._.copy('voxelibre');
  ok('old copies make way', copies().length === 4 && !copies().some(n => /^2020-01-01/.test(n)) && host.view().phase === 'off');
  await host.close();

  // ---- a server that isn't on Windows says so ----
  delete process.env.UC_HOST_TEST; delete require.cache[require.resolve(M + 'host')]; host = require(M + 'host'); await host.init(opts);
  ok('not offered where it can’t work', host.view().can === false && host.pub().can === false);
  await host.start().then(() => ok('and Start says why', false), e => ok('and Start says why: ' + e.message, /Windows computer/.test(e.message)));
  host.boot(); await sleep(300); ok('nothing was started', host.view().phase === 'off');
  await host.close();
  console.log(process.exitCode ? 'HOST FAILED' : 'HOST OK'); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
