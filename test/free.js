// Free games, with no window: a pretend GitHub and ContentDB, then add, install, play, verify, repair, update, uninstall, and the same through a server.
process.env.UC_TEST = '1'; process.env.UC_FREE_STALL = '400';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const R = '/tmp/fx', D = R + '/data-free', ROOT = R + '/free-root', LIB = R + '/lib-free', M = '../main/';
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const { W, makeWorld, zip, noise, sha, start, stop } = require('./free-net');

(async () => {
  await start();
  const { Library } = require(M + 'library'), { Jobs } = require(M + 'jobs'), inno = require(M + 'inno'), meta = require(M + 'meta'), extras = require(M + 'extras'), launcher = require(M + 'launcher'), free = require(M + 'free'), pack = require(M + 'pack'), { Server } = require(M + 'server'), { Remote } = require(M + 'remote');
  for (const d of [D, ROOT, LIB, D + '-c', LIB + '-c']) fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(ROOT + '/Games', { recursive: true }); fs.mkdirSync(ROOT + '/Tool'); fs.mkdirSync(LIB, { recursive: true }); fs.mkdirSync(D, { recursive: true });
  for (const g of ['silence', 'hacknet', 'terraria']) fs.cpSync(`${R}/GOG-Backup/Games/${g}`, `${ROOT}/Games/${g}`, { recursive: true });
  makeWorld('9.9.1', '0.118.1');
  meta.init(D + '/art', async () => { throw new Error('offline'); }); inno.init('innoextract-not-here', D + '/store'); extras.init(D + '/extras');
  const lib = new Library(D, () => {}); lib.headless = false; await lib.open({ roots: [ROOT], mode: 'folder', libraries: [LIB], saveStore: R + '/saves-free' });
  const said = []; let addedCalls = 0; await free.init(D, (u, o) => fetch(u, o), () => {}, () => { addedCalls++; });
  const idle = async () => { for (let i = 0; i < 400 && free.busy(); i++) await sleep(25); await sleep(30); };
  const jobs = new Jobs(lib, D + '/jobs.json', () => {}, { runSetups: async () => { throw new Error('a zip game must never start an installer'); }, done() {}, failed(j) { console.log('   job failed:', j.error); } });
  const wait = id => new Promise(r => { const f = () => { const j = jobs.find(id); if (!j) return r({ state: 'gone' }); if (['done', 'error'].includes(j.state)) return r(j); setTimeout(f, 30); }; f(); });
  const G = ROOT + '/Other games/luanti', L = LIB + '/Luanti';

  // ---- nothing yet ----
  await lib.scan(); ok('GOG games read, no free game yet', lib.games.length === 3 && !lib.games.some(g => g.other));
  ok('the list offers Luanti', free.view().luanti && !free.view().luanti.added && free.view().luanti.parts.length === 4);
  await free.start('luanti', null).then(() => ok('needs a backup folder', false), e => ok('needs a backup folder: ' + e.message, /backup folder/.test(e.message)));

  // ---- a checksum that doesn't match is never kept ----
  W.wrong.add('engine'); await free.start('luanti', ROOT, (t, k) => said.push([k, t])); await idle();
  ok('damaged download refused: ' + free.view().luanti.error, /damaged/.test(free.view().luanti.error || '') && !fs.existsSync(G + '/!game.json') && !fs.readdirSync(G).some(f => /luanti.*\.zip$/.test(f)));
  W.wrong.clear();

  // ---- add it, with a connection that drops halfway ----
  W.cut.add('luanti-9.9.1-win64.zip'); W.cut.add('mineclone2-0.92.4.zip'); W.hang.add('mineclonia-0.118.1.zip'); W.hits = [];
  await free.start('luanti', ROOT, (t, k) => said.push([k, t])); await idle();
  const v1 = free.view().luanti; ok('added after the connection dropped twice and went dead once: ' + JSON.stringify(said.at(-1)), v1.added && v1.version === '9.9.1' && !v1.error && addedCalls === 1 && /in your library now/.test(said.at(-1)[1]));
  const info = JSON.parse(fs.readFileSync(G + '/!game.json', 'utf8'));
  ok('four packages kept with their checksums', info.packages.length === 4 && info.packages.every(p => fs.statSync(G + '/' + p.file).size === p.size && p.md5 === crypto.createHash('md5').update(fs.readFileSync(G + '/' + p.file)).digest('hex') && p.sha256 === sha(W.files[p.file])));
  ok('a game release that needs a newer Luanti is skipped', !W.hits.includes('/dl/nope.zip') && info.packages[1].version === '0.118.1');
  ok('only the 64-bit zip was fetched', !W.hits.includes('/dl/x.exe') && !W.hits.includes('/dl/y.zip'));
  ok('pictures saved: ' + fs.readdirSync(G + '/!art').join(' '), ['cover.jpg', 'logo.png', 'icon.png', 'hero.jpg', 'shot-1.jpg', 'shot-7.jpg'].every(f => fs.existsSync(G + '/!art/' + f)) && info.art.cover && info.art.hero && info.screens.length === 7);
  ok('no half files left', !fs.readdirSync(G).some(f => /\.part$|\.tmp$/.test(f)));

  // ---- it's a game in the library now ----
  await lib.scan(); while (lib.keeping) await sleep(30);
  const g = lib.games.find(x => x.key === 'luanti'); ok('in the library as a game that isn’t from GOG', !!g && g.other && g.free === 'luanti' && g.backedUp && g.installers.length === 4 && g.installers[0].kind === 'base' && g.installers.filter(u => u.kind === 'dlc').length === 3 && lib.games.length === 4);
  const row = lib.row(g), d = lib.detail('luanti'); ok('cover, logo, page picture and screenshots', !!row.art.cover && !!row.art.hero && !!row.art.logo && !!row.art.icon && d.screens.length === 7 && fs.existsSync(await meta.screenshot('luanti', 0, true)));
  ok('details: ' + [row.genre, d.developers, row.os, d.links.store, d.addons].join(' | '), row.genre === 'Sandbox' && d.developers[0] === 'Luanti Team' && row.os.join() === 'windows' && d.links.store === 'https://www.luanti.org/' && /Three of the best/.test(d.about) && d.backupVersion === '9.9.1' && d.addons === 'Games to play in it' && !row.incomplete && !row.newer);
  ok('GOG is never asked about it', meta.peek('luanti').id === null && meta.fresh(meta.peek('luanti'), g));

  // ---- install ----
  const plan = async () => { const c = []; for (const u of g.installers) c.push(await lib.contents(g, u)); return c; }; const lists = await plan();
  ok('the zips say what is inside: ' + lists.map(c => c && c.files.length), lists.every(c => c && c.files.length) && lists[0].files.some(f => f.p === 'bin/luanti.exe') && lists[1].files.some(f => f.p === 'games/mineclonia/game.conf') && lists[2].files.some(f => f.p === 'games/mineclone2/game.conf') && lists[3].files.some(f => f.p === 'games/minetest_game/mods/default/init.lua'));
  let j = await wait(jobs.add({ type: 'install', key: 'luanti', title: 'Luanti', units: g.installers.map(u => u.name), lib: LIB, dir: L, silent: true }));
  ok('installed: ' + (j.error || j.state), j.state === 'done' && fs.existsSync(L + '/bin/luanti.exe') && fs.existsSync(L + '/games/mineclonia/game.conf') && fs.existsSync(L + '/games/mineclone2/mods/CORE/mcl_core/init.lua') && fs.existsSync(L + '/games/minetest_game/game.conf') && !fs.existsSync(L + '/luanti-9.9.1-win64') && !fs.existsSync(L + '/games/mineclone2/VoxeLibre-0.92.4') && !fs.existsSync(L + '/games/mineclone2/LICENSE.txt'));
  const inst = lib.installOf(g); ok('counts as installed, version ' + (inst && inst.version), !!inst && inst.portable && inst.version === '9.9.1' && inst.exe === path.join(L, 'bin', 'luanti.exe') && lib.row(g).installed && g.installers.every(u => lib.unitInstalled(g, u)) && !fs.existsSync(LIB + '/.undergog-temp'));
  const t = await launcher.tasks(inst); ok('Play starts luanti.exe from its own folder', t.length === 1 && t[0].file === inst.exe && t[0].cwd === path.join(L, 'bin') && t[0].kind === 'game');
  ok('worlds are where save backups look', JSON.stringify(lib.st('luanti').saveDirs) === JSON.stringify([{ dir: path.join(L, 'worlds'), auto: true }]));
  fs.mkdirSync(L + '/worlds/home', { recursive: true }); fs.writeFileSync(L + '/worlds/home/map.sqlite', 'my world'); fs.writeFileSync(L + '/minetest.conf', 'name = me\n'); fs.mkdirSync(L + '/games/own_game', { recursive: true }); fs.writeFileSync(L + '/games/own_game/game.conf', 'mine');

  // ---- verify, damage, repair ----
  j = await wait(jobs.add({ type: 'verify', key: 'luanti', title: 'x' })); ok('verify: all fine, ' + (j.result && j.result.files) + ' files', j.state === 'done' && j.result.missing.length + j.result.changed.length === 0 && j.result.files === lists.reduce((n, c) => n + c.files.length, 0));
  const b = fs.readFileSync(L + '/bin/libcurl.dll'); b[100] ^= 1; fs.writeFileSync(L + '/bin/libcurl.dll', b); fs.rmSync(L + '/games/mineclone2/textures/a.png');
  j = await wait(jobs.add({ type: 'verify', key: 'luanti', title: 'x' })); ok('verify finds the damage: ' + JSON.stringify([j.result.missing, j.result.changed]), j.result.missing.join() === 'games/mineclone2/textures/a.png' && j.result.changed.join() === 'bin/libcurl.dll');
  jobs.list = []; j = await wait(jobs.add({ type: 'install', key: 'luanti', title: 'Luanti', units: j.result.units, lib: LIB, dir: L, silent: true, label: 'Repair' })); const j2 = await wait(jobs.add({ type: 'verify', key: 'luanti', title: 'x' }));
  ok('repair puts it right', j.state === 'done' && j2.result.missing.length + j2.result.changed.length === 0 && fs.readFileSync(L + '/worlds/home/map.sqlite', 'utf8') === 'my world');
  jobs.list = []; j = await wait(jobs.add({ type: 'checkbackup', key: 'luanti', title: 'x' })); ok('the backup files check out against their checksums', j.state === 'done' && j.result.files === 4 && !j.result.bad.length && !j.result.unknown);

  // ---- Stop works at once, even on a download that is standing still ----
  { makeWorld('9.9.15', '0.118.1'); W.hang.add('luanti-9.9.15-win64.zip'); process.env.UC_FREE_STALL = '60000'; const before = fs.readFileSync(G + '/!game.json', 'utf8'), t0 = Date.now();
    free.check(ROOT, (t, k) => said.push([k, t]), true); for (let i = 0; i < 100 && !(free.view().luanti.busy && /Downloading/.test(free.view().luanti.busy.what)); i++) await sleep(20); await sleep(150);
    await free.stop('luanti'); await idle(); ok('Stop ends a stalled download in ' + (Date.now() - t0) + ' ms and changes nothing', Date.now() - t0 < 5000 && !free.busy() && !free.view().luanti.error && fs.readFileSync(G + '/!game.json', 'utf8') === before && free.view().luanti.version === '9.9.1');
    for (const f of fs.readdirSync(G)) if (/\.part$/.test(f)) fs.rmSync(G + '/' + f); makeWorld('9.9.1', '0.118.1'); }

  // ---- a new version comes out ----
  ok('nothing newer yet: no update', lib.updateFor(g) === null);
  await free.check(ROOT, (t, k) => said.push([k, t]), true); await idle(); ok('checking again with nothing new downloads nothing', addedCalls === 1 && !free.view().luanti.error);
  makeWorld('9.9.2', '0.119.0'); W.hits = []; await free.check(ROOT, (t, k) => said.push([k, t]), true); await idle();
  ok('the new version was fetched: ' + said.at(-1)[1], free.view().luanti.version === '9.9.2' && addedCalls === 2 && /new version/.test(said.at(-1)[1]) && W.hits.filter(h => h.startsWith('/dl/')).sort().join() === '/dl/luanti-9.9.2-win64.zip,/dl/mineclonia-0.119.0.zip');
  ok('old zips made way, the unchanged ones stayed', fs.readdirSync(G).filter(f => f.endsWith('.zip')).sort().join() === 'luanti-9.9.2-win64.zip,mineclone2-0.92.4.zip,mineclonia-0.119.0.zip,minetest_game-5.8.0.zip');
  await lib.scan(); while (lib.keeping) await sleep(30); const g2 = lib.get('luanti'), up = lib.updateFor(g2); ok('shows as an update: ' + JSON.stringify(up), !!up && up.from === '9.9.1' && up.to === '9.9.2');
  { const rec = lib.st('luanti').installedFrom, units = lib.all(g2).filter(x => x.name === up.unit || (x.kind !== 'patch' && rec.some(r => r.desc === x.desc && r.lang === x.lang))).map(x => x.name); jobs.list = []; j = await wait(jobs.add({ type: 'install', key: 'luanti', title: 'Luanti', units, lib: LIB, dir: L, silent: true, label: 'Update' })); }
  ok('updated in place: ' + (j.error || j.state), j.state === 'done' && lib.installOf(g2).version === '9.9.2' && fs.readFileSync(L + '/builtin/init.lua', 'utf8').includes('9.9.2') && lib.updateFor(g2) === null);
  ok('files the old version had and the new one doesn’t are gone', !fs.existsSync(L + '/builtin/old_only.lua') && fs.existsSync(L + '/builtin/new_only.lua') && !fs.existsSync(L + '/games/mineclonia/mods/OLD') && fs.readFileSync(L + '/games/mineclonia/game.conf', 'utf8').includes('0.119.0'));
  ok('worlds, settings and a game added by hand survive the update', fs.readFileSync(L + '/worlds/home/map.sqlite', 'utf8') === 'my world' && fs.existsSync(L + '/minetest.conf') && fs.existsSync(L + '/games/own_game/game.conf'));
  j = await wait(jobs.add({ type: 'verify', key: 'luanti', title: 'x' })); ok('verify after the update: all fine', j.result.missing.length + j.result.changed.length === 0);

  // ---- one game source is down: the rest still arrives, the old copy is kept ----
  W.down.add('mineclone2'); makeWorld('9.9.3', '0.119.0'); await free.check(ROOT, (t, k) => said.push([k, t]), true); await idle();
  ok('a source that is down doesn’t hold the rest up: ' + free.view().luanti.error, free.view().luanti.version === '9.9.3' && /One of its games/.test(free.view().luanti.error) && JSON.parse(fs.readFileSync(G + '/!game.json', 'utf8')).packages.length === 4 && fs.existsSync(G + '/mineclone2-0.92.4.zip'));
  W.down.clear(); W.down.add('all'); await free.check(ROOT, (t, k) => said.push([k, t]), true); await idle(); ok('no internet: says so and keeps what it has: ' + free.view().luanti.error, /No internet/.test(free.view().luanti.error) && free.view().luanti.added && fs.existsSync(G + '/!game.json'));
  { const n = said.length; JSON.parse(fs.readFileSync(D + '/free.json', 'utf8')); const st = JSON.parse(fs.readFileSync(D + '/free.json', 'utf8')); st.checked = {}; fs.writeFileSync(D + '/free.json', JSON.stringify(st)); await free.init(D, (u, o) => fetch(u, o), () => {}, () => { addedCalls++; });
    W.down.clear(); await free.check(ROOT, (t, k) => said.push([k, t]), true); await idle(); W.down.add('all'); st.checked = {}; fs.writeFileSync(D + '/free.json', JSON.stringify({ want: {}, checked: {} })); await free.init(D, (u, o) => fetch(u, o), () => {}, () => { addedCalls++; });
    await free.check(ROOT, (t, k) => said.push([k, t])); await idle(); ok('its own daily look with no internet says nothing and shows no warning', said.length === n && !free.view().luanti.error && free.view().luanti.added); W.down.clear(); }

  // ---- the server shares it, and only with an UnderGOG that knows what it is ----
  const cfg = { id: 'srv-1', name: 'GAMES-PC', code: '123456', devices: [] }, slib = new Library(D + '-s', () => {}); fs.rmSync(D + '-s', { recursive: true, force: true }); slib.headless = true;
  // one engine in this test, so the server reads the same art folder
  await slib.open({ roots: [ROOT] }); const S = new Server(slib, cfg, async () => {}, () => {}); await S.start(); await slib.scan(); while (slib.keeping) await sleep(30);
  const post = (p, body, head = {}) => fetch(`http://127.0.0.1:${S.port}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...head }, body: JSON.stringify(body) });
  const tok = (await (await post('/ug/pair', { code: '123456', name: 'pc', pc: 'pc-1' })).json()).token, H = { Authorization: 'Bearer ' + tok }, get = async p => (await fetch(`http://127.0.0.1:${S.port}${p}`, { headers: H })).json();
  ok('an older UnderGOG isn’t shown the game', !(await get('/ug/library')).games.some(x => x.other) && (await get('/ug/library')).games.length === 3);
  const far = (await get('/ug/library?o=1')).games.find(x => x.key === 'luanti'); ok('a new one is, without any folder names', !!far && !('dir' in far) && !('info' in far) && !JSON.stringify(far).includes(ROOT));
  ok('free list from the server', (await get('/ug/free')).luanti.added === true);
  ok('adding needs a connected computer', (await post('/ug/free-get', { n: 'luanti' })).status === 401 && (await post('/ug/free-get', { n: 'nope' }, H)).status === 404 && (await post('/ug/free-get', { n: 'luanti' }, H)).status === 200); await idle();
  ok('a browser can’t ask for it', (await post('/ug/free-get', { n: 'luanti' }, { Cookie: 'undergog=' + tok })).status === 401);
  const assets = await get('/ug/assets'); ok('its pictures are offered to other computers: ' + assets.luanti.files.length, assets.luanti.files.some(f => f[0] === 'cover.jpg') && assets.luanti.files.filter(f => /^p-/.test(f[0])).length === 7 && assets.luanti.m.screens.length === 7);

  // ---- another computer installs it from the server ----
  // Server and client share one engine in this test, so they also share the folder of pictures. test/free-ui.js runs them apart.
  const cl = new Library(D + '-c', () => {}); await cl.open({ mode: 'server', server: { id: 'srv-1', name: 'GAMES-PC', url: `http://127.0.0.1:${S.port}`, token: tok }, libraries: [LIB + '-c'], saveStore: R + '/saves-free' }); fs.mkdirSync(LIB + '-c', { recursive: true });
  await cl.scan(); while (cl.keeping) await sleep(30); const cg = cl.games.find(x => x.key === 'luanti');
  ok('listed on the other computer, from the server', !!cg && cg.remote && cg.other && cl.games.length === 4 && !!cl.row(cg).art.cover && cl.detail('luanti').screens.length === 7 && fs.existsSync(await meta.screenshot('luanti', 2, false)));
  const cj = new Jobs(cl, D + '-c/jobs.json', () => {}, { runSetups: async () => { throw new Error('no installer'); }, done() {}, failed(x) { console.log('   job failed:', x.error); } });
  const id = cj.add({ type: 'install', key: 'luanti', title: 'Luanti', units: cg.installers.map(u => u.name), lib: LIB + '-c', dir: LIB + '-c/Luanti', silent: true }); j = await new Promise(r => { const f = () => { const x = cj.find(id); if (['done', 'error'].includes(x.state)) return r(x); setTimeout(f, 30); }; f(); });
  ok('installed over the network: ' + (j.error || j.state), j.state === 'done' && fs.existsSync(LIB + '-c/Luanti/bin/luanti.exe') && fs.existsSync(LIB + '-c/Luanti/games/mineclone2/game.conf') && cl.installOf(cg).version === '9.9.3');
  S.stop(); await cl.scan(); ok('server off: it stays in the library and stays installed', cl.games.some(x => x.key === 'luanti') && !!cl.installOf(cl.get('luanti')));

  // ---- uninstall takes the program and leaves the worlds ----
  jobs.list = []; j = await wait(jobs.add({ type: 'uninstall', key: 'luanti', title: 'Luanti' }));
  ok('uninstalled: ' + JSON.stringify(j.result), j.state === 'done' && !lib.installOf(lib.get('luanti')) && !fs.existsSync(L + '/bin') && !fs.existsSync(L + '/games/mineclonia') && !fs.existsSync(L + '/' + pack.NOTE) && !lib.st('luanti').portable);
  ok('worlds, settings and the hand-added game are still there', fs.readFileSync(L + '/worlds/home/map.sqlite', 'utf8') === 'my world' && fs.existsSync(L + '/minetest.conf') && fs.existsSync(L + '/games/own_game/game.conf') && j.result.left === 3);
  await lib.scan(); j = await wait(jobs.add({ type: 'install', key: 'luanti', title: 'Luanti', units: [lib.get('luanti').installers[0].name], lib: LIB, dir: L, silent: true })); ok('installing again finds the old world, and only the game itself when the extras are unticked', j.state === 'done' && fs.existsSync(L + '/worlds/home/map.sqlite') && fs.existsSync(L + '/bin/luanti.exe') && !fs.existsSync(L + '/games/mineclonia'));

  // ---- any game someone describes by hand works the same way, and can be played ----
  const O = ROOT + '/Other games/Tiny Game'; fs.mkdirSync(O + '/!art', { recursive: true }); fs.writeFileSync(O + '/tiny.zip', zip([['tiny/run.sh', '#!/bin/sh\ntouch "$(dirname "$0")/ran"\nsleep 1\n', 0o755], ['tiny/data.bin', noise(3000, 9)]])); fs.writeFileSync(O + '/Manual.pdf', 'pdf'); fs.writeFileSync(O + '/evil.zip', zip([['../../escaped.txt', 'x']]));
  fs.writeFileSync(O + '/!game.json', JSON.stringify({ undergog: 1, title: 'Tiny Game', packages: [{ file: 'tiny.zip', name: 'Tiny Game', version: '1.0', start: 'run.sh' }, { file: '../Games/silence/x.zip' }, { file: 'evil.zip', name: 'Evil', kind: 'dlc', into: '../../outside' }], links: { store: 'javascript:alert(1)' }, description: '<p>Small.</p>' }));
  await lib.scan(); while (lib.keeping) await sleep(30); const tg = lib.games.find(x => x.title === 'Tiny Game');
  ok('a hand-made game is read: ' + (tg && tg.installers.map(u => u.name)), !!tg && tg.key === 'Tiny Game' && tg.installers.length === 2 && tg.extras.length === 1 && tg.extras[0].name === 'Manual.pdf' && lib.detail(tg.key).links.store === null);
  jobs.list = []; j = await wait(jobs.add({ type: 'install', key: tg.key, title: 'Tiny Game', units: [tg.installers[0].name], lib: LIB, dir: LIB + '/Tiny Game', silent: true })); ok('a hand-made game installs: ' + (j.error || j.state), j.state === 'done');
  jobs.list = []; j = await wait(jobs.add({ type: 'install', key: tg.key, title: 'Tiny Game', units: [tg.installers[1].name], lib: LIB, dir: LIB + '/Tiny Game', silent: true }));
  ok('a zip can’t write outside the game’s folder: ' + (j.error || j.state), j.state === 'error' && !fs.existsSync(LIB + '/escaped.txt') && !fs.existsSync(R + '/escaped.txt') && !fs.existsSync(LIB + '/outside') && !fs.existsSync(R + '/outside'));
  if (process.platform !== 'win32') {
    const ti = lib.installOf(tg); ok('installed with its start file allowed to run', !!ti && (fs.statSync(ti.exe).mode & 0o111) > 0);
    let ended = null; const run = await launcher.play(ti, (await launcher.tasks(ti))[0], '', { onEnd: s => { ended = s; } }); for (let i = 0; i < 80 && !fs.existsSync(LIB + '/Tiny Game/ran'); i++) await sleep(50);
    ok('Play runs it', fs.existsSync(LIB + '/Tiny Game/ran')); run.end(); ok('play time is counted', ended !== null);
  }
  stop(); console.log(process.exitCode ? 'FREE FAILED' : 'FREE OK'); process.exit();
})().catch(e => { console.error('TEST FAILED', e); process.exit(1); });
