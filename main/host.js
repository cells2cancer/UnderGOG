'use strict';
// UnderGOG Server can keep one Luanti world open for everyone at home.
// Luanti and the chosen game are unpacked from the zips beside the GOG backup into a folder of this program's own. The world lives next to that
// folder, never inside it, so a new version of Luanti or of the game can't touch what people built.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const dgram = require('dgram');
const { spawn } = require('child_process');
const { isWin, readJson, writeJson, exists, sleep, freeSpace, dirSize } = require('./util');
const pack = require('./pack'), free = require('./free');
const { OTHER } = require('./scanner');

const TEST = !!process.env.UC_TEST, env = (k, d) => (TEST && Number(process.env[k])) || d;
const PORT = 30000, KEEP = 4, MOD = 'undergog_host', STATUS = 'undergog_status.json', STOP = 'undergog_stop';
const POLL = env('UC_HOST_POLL', 2000);            // how often the list of players is read
const IDLE = env('UC_HOST_IDLE', 3 * 60000);       // how long the world must be empty before a copy is made
const GAP = TEST ? Number(process.env.UC_HOST_GAP) || 0 : 12 * 3600e3;   // at most one copy in this long
const BOOT = env('UC_HOST_BOOT', 180000), QUIT = env('UC_HOST_QUIT', 10000);
const NAME = /^[A-Za-z0-9_-]{1,19}$/;

const CAT = free.ALL.luanti, P = id => CAT.packages.find(p => p.id === id), ENGINE = P('engine');
// VoxeLibre first: it is what a new world gets unless another game is picked.
const GAMES = CAT.packages.filter(p => p.kind === 'dlc').sort((a, b) => (b.id === 'voxelibre') - (a.id === 'voxelibre'));
// Luanti names a game after its folder, without a "_game" at the end.
const gid = p => p.into.split('/').pop().replace(/_game$/, '');
// It runs the Windows program that comes in the zip, so this computer has to be a Windows one.
const can = () => isWin || (TEST && !!process.env.UC_HOST_TEST);

// The small helper that goes into the world. It tells UnderGOG who is playing, and lets it close the world the gentle way.
const LUA = `-- Written by UnderGOG Server each time the world starts. Changes made here are lost.
local wp = core.get_worldpath()
local status, stop = wp .. "/${STATUS}", wp .. "/${STOP}"
local function tell(up)
  local names = {}
  for _, p in ipairs(core.get_connected_players()) do names[#names + 1] = p:get_player_name() end
  core.safe_file_write(status, core.write_json({ up = up, players = table.concat(names, ","), at = os.time() }))
end
os.remove(stop)
core.register_on_joinplayer(function() core.after(0, tell, true) end)
core.register_on_leaveplayer(function() core.after(0.5, tell, true) end)
local t, s = 0, 0
core.register_globalstep(function(d)
  t = t + d; s = s + d
  if s >= 1 then
    s = 0
    local f = io.open(stop, "r")
    if f then f:close(); os.remove(stop); core.request_shutdown("The world is closing for a moment.", false, 0) end
  end
  if t >= 5 then t = 0; tell(true) end
end)
core.register_on_shutdown(function() tell(false) end)
core.after(0, tell, true)
`;

let dir = null, tell = () => {}, say = () => {}, rootOf = () => null, nameOf = () => 'Home';
let st = { on: false, game: 'voxelibre', creative: false, damage: true, pvp: false, admin: '', port: PORT, v4: false, fw: '', copied: {}, dirty: {} };
let run = null, phase = 'off', what = '', error = null, more = null, chain = Promise.resolve(), crashes = [], ticker = null, closing = false;
let seen = { worlds: [], unpacked: false, copies: 0, last: 0 };

const app = () => path.join(dir || '', 'app'), exe = () => path.join(app(), ...ENGINE.start.split('/')), worldOf = id => path.join(dir, 'worlds', id), copiesOf = id => path.join(dir, 'copies', id);
const save = () => writeJson(path.join(dir, 'host.json'), st).catch(() => {});
const soft = (m, extra) => Object.assign(new Error(m), extra);
// One thing at a time: starting, stopping and copying never run into each other.
const queue = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const status = w => readJson(path.join(w, STATUS), null);
async function tail(file, from = 0) {
  try { const s = await fsp.stat(file), a = Math.max(from > s.size ? 0 : from, s.size - 65536), h = await fsp.open(file, 'r'); try { const b = Buffer.alloc(s.size - a); await h.read(b, 0, b.length, a); return b.toString('utf8'); } finally { await h.close(); } } catch { return ''; }
}
// The lines Luanti itself wrote about what went wrong, without their dates.
const said = text => text.split(/\r?\n/).filter(l => /ERROR|ModError|Exception/i.test(l)).map(l => l.replace(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d: /, '').trim()).filter(Boolean).slice(-6).join('\n').slice(0, 900) || null;

async function look() {
  const worlds = []; for (const p of GAMES) if (await exists(path.join(worldOf(p.id), 'world.mt'))) worlds.push(p.id);
  const l = (await fsp.readdir(copiesOf(st.game)).catch(() => [])).filter(n => /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d$/.test(n));
  seen = { worlds, unpacked: await exists(exe()), copies: l.length, last: st.copied[st.game] || 0 };
}

async function init(o) {
  dir = path.join(o.data, 'luanti-host'); tell = o.tell || tell; say = o.say || say; rootOf = o.root || rootOf; nameOf = o.name || nameOf;
  const j = await readJson(path.join(dir, 'host.json'), {}); st = { ...st, ...(j && typeof j === 'object' ? j : {}) };
  if (!GAMES.some(p => p.id === st.game)) st.game = 'voxelibre';
  if (!st.copied || typeof st.copied !== 'object') st.copied = {}; if (!st.dirty || typeof st.dirty !== 'object') st.dirty = {};
  if (!(st.port > 1023 && st.port < 65000)) st.port = PORT; if (!NAME.test(st.admin || '')) st.admin = '';
  await look();
  ticker = setInterval(() => watch().catch(() => {}), POLL); if (ticker.unref) ticker.unref();
}

// ---- Luanti and the game, unpacked from the zips in the backup ----
// Only when the backup holds another version than the one already unpacked, so a normal start takes no time and needs no backup drive.
async function prepare(game) {
  const root = rootOf(), home = root ? path.join(root, OTHER, CAT.folder) : null, j = home ? await readJson(path.join(home, '!game.json'), null) : null, pk = j && Array.isArray(j.packages) ? j.packages : [];
  const noteFile = path.join(dir, 'app.json'), note = await readJson(noteFile, {}), have = note && note.have && typeof note.have === 'object' ? note.have : {};
  let fresh = false;
  for (const id of ['engine', game]) {
    const c = P(id), p = pk.find(x => x && x.id === id && typeof x.file === 'string' && /^[^\\/]+\.zip$/i.test(x.file)), zip = p ? path.join(home, p.file) : null;
    const mark = id === 'engine' ? exe() : path.join(app(), ...c.into.split('/'), 'game.conf'), ready = !!have[id] && (await exists(mark));
    const there = !!zip && (await fsp.stat(zip).then(s => s.size === p.size, () => false));
    if (!there) { if (ready) continue; throw soft(id === 'engine' ? 'Luanti isn’t in your library yet. Add it under Free games first.' : `${c.name} isn’t in your backup right now. Under Free games, press “Check for a new version” to fetch it.`); }
    if (ready && have[id].file === p.file && have[id].size === p.size) continue;
    what = `Unpacking ${c.name}${p.version ? ' ' + p.version : ''}`; tell();
    const f = await freeSpace(dir).catch(() => null); if (f && f.free != null && f.free < p.size * 4) throw soft('There isn’t enough free space on this computer to unpack Luanti.');
    await fsp.mkdir(app(), { recursive: true });
    // Where things go is UnderGOG's own choice, never something read from a file.
    const files = await pack.extract(zip, { into: c.into || '', anchor: c.anchor || '' }, app()); await pack.settle(app(), id, files);
    if (!isWin && id === 'engine') await fsp.chmod(exe(), 0o755).catch(() => {});
    if (have[id]) fresh = true; have[id] = { file: p.file, size: p.size, version: p.version || null }; await writeJson(noteFile, { have });
  }
  return { fresh };
}

// ---- copies of the world ----
const stamp = d => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}`; };
// Only ever made while the world is closed, so a copy is never caught half-written.
async function copy(game) {
  const w = worldOf(game); if (!(await exists(path.join(w, 'world.mt')))) return false;
  const to = copiesOf(game), size = await dirSize(w).catch(() => 0), f = await freeSpace(dir).catch(() => null);
  if (f && f.free != null && f.free < size * 2 + 2e8) return false;
  await fsp.mkdir(to, { recursive: true }); const name = stamp(new Date()), tmp = path.join(to, name + '.part');
  try {
    await fsp.rm(tmp, { recursive: true, force: true });
    await fsp.cp(w, tmp, { recursive: true, filter: s => ![STATUS, STOP].includes(path.basename(s)) });
    // A virus scanner may hold a fresh folder for a moment, so moving it into place gets a few tries.
    for (let i = 0; ; i++) { try { await fsp.rename(tmp, path.join(to, name)); break; } catch (e) { if (i >= 5 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e; await sleep(200 * (i + 1)); } }
  } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); throw e; }
  const l = (await fsp.readdir(to)).filter(n => /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d$/.test(n)).sort(); for (const n of l.slice(0, -KEEP)) await fsp.rm(path.join(to, n), { recursive: true, force: true }).catch(() => {});
  st.copied[game] = Date.now(); st.dirty[game] = false; await save(); return true;
}
const due = game => !!st.dirty[game] && Date.now() - (st.copied[game] || 0) >= GAP;

// ---- the settings Luanti reads. Lines Luanti or a person added are kept ----
async function writeConf(f, port) {
  const mine = {
    server_name: String(nameOf() || 'Home').replace(/[\r\n"]/g, ' ').slice(0, 40), server_description: 'A world for everyone at home, kept open by UnderGOG Server.', server_announce: false,
    name: st.admin || null, creative_mode: !!st.creative, enable_damage: st.damage !== false, enable_pvp: !!st.pvp, port, ipv6_server: st.v4 ? false : null,
  };
  const old = await fsp.readFile(f, 'utf8').catch(() => ''), rest = old.split(/\r?\n/).filter(l => { const m = /^\s*([\w.]+)\s*=/.exec(l); return l.trim() && !(m && Object.hasOwn(mine, m[1])); });
  await fsp.writeFile(f, [...Object.entries(mine).filter(([, v]) => v !== null).map(([k, v]) => `${k} = ${v}`), ...rest].join('\n') + '\n');
}
const open = p => new Promise(ok => { const s = dgram.createSocket('udp4'); s.once('error', () => { try { s.close(); } catch {} ok(false); }); s.bind(p, () => s.close(() => ok(true))); });
async function pickPort(from) { for (let p = from; p < from + 10; p++) if (await open(p)) return p; return from; }

// A world left open by an UnderGOG Server that was cut off: it is asked to close before a new one starts.
async function evict(w) {
  const s = await status(w); if (!s || !s.up || Date.now() - s.at * 1000 > 15000) return;
  await fsp.writeFile(path.join(w, STOP), '1').catch(() => {});
  for (let i = 0; i < 40; i++) { await sleep(300); const n = await status(w); if (!n || !n.up || (i > 24 && n.at === s.at)) return; }
  throw soft('An earlier copy of the world is still open on this computer. Restart the computer, then start the world again.');
}

async function launch() {
  const game = st.game, w = worldOf(game), conf = path.join(dir, 'server.conf'), log = path.join(dir, 'log.txt'), outFile = path.join(dir, 'out.txt'), mod = path.join(w, 'worldmods', MOD);
  await evict(w);
  await fsp.mkdir(mod, { recursive: true });
  await fsp.writeFile(path.join(mod, 'init.lua'), LUA); await fsp.writeFile(path.join(mod, 'mod.conf'), `name = ${MOD}\ndescription = Lets UnderGOG Server see who is playing and close the world safely.\n`);
  await fsp.rm(path.join(w, STOP), { force: true }); await fsp.rm(path.join(w, STATUS), { force: true });
  if ((await fsp.stat(log).then(s => s.size, () => 0)) > 4e6) await fsp.rename(log, path.join(dir, 'log-before.txt')).catch(() => {});
  for (let tries = 0; ; tries++) {
    const port = await pickPort(st.port), from = await fsp.stat(log).then(s => s.size, () => 0), t0 = Date.now(); await writeConf(conf, port);
    // Its messages go to a file, and it gets no window of its own.
    const fd = fs.openSync(outFile, 'w'); let child;
    try { child = spawn(exe(), [...(TEST && process.env.UC_HOST_PLAIN ? [] : ['--server']), '--world', w, '--gameid', gid(P(game)), '--config', conf, '--port', String(port), '--logfile', log], { cwd: path.dirname(exe()), stdio: ['ignore', fd, fd], windowsHide: true }); } finally { fs.closeSync(fd); }
    const r = { child, game, port, since: t0, from, players: [], asked: false, gone: false, left: t0 };
    r.dead = new Promise(ok => { child.once('error', e => { r.gone = true; r.err = e; ok(); }); child.once('exit', () => { r.gone = true; ok(); }); });
    let up = false, heard = 0;
    while (!r.gone && Date.now() - t0 < BOOT) {
      const s = await status(w); if (s && s.up) { up = true; break; }
      // The helper should speak first. If Luanti says it is listening and the helper stays silent, the world is open all the same.
      if (!heard && /listening on/.test(await tail(log, from))) heard = Date.now(); if (heard && Date.now() - heard > 8000) { up = true; break; }
      await sleep(250);
    }
    if (up) { run = r; phase = 'on'; what = ''; error = null; more = null; r.dead.then(() => ended(r)); await look(); tell(); return; }
    if (!r.gone) { try { child.kill(); } catch {} await Promise.race([r.dead, sleep(3000)]); throw soft('The world took too long to open.', { more: said(await tail(log, from)) }); }
    if (r.err) throw soft(['EACCES', 'EPERM'].includes(r.err.code) ? 'This computer wouldn’t let Luanti start. A virus scanner may be holding it back.' : 'Luanti couldn’t be started on this computer.', { more: r.err.message });
    const text = (await tail(log, from)) + '\n' + (await tail(outFile));
    // The two things that can be put right without asking anyone: a computer with no IPv6, and a port something else already uses.
    if (!st.v4 && /ipv6_server|Address family not supported|Failed to (create|bind) socket/i.test(text)) { st.v4 = true; await save(); if (tries < 3) continue; }
    if (/Failed to bind socket|Address already in use/i.test(text) && tries < 3) { st.port = port + 1; await save(); continue; }
    throw soft(/Game .*not found|could not find game|No such game/i.test(text) ? `${P(game).name}’s files are missing. Under Free games, press “Check for a new version” to fetch them again.` : 'The world couldn’t open.', { more: said(text) });
  }
}
// The world closed without being asked: Luanti stopped, or someone in charge typed /shutdown. It is opened again, a few times.
async function ended(r) {
  if (run !== r || r.asked) return; run = null;
  const text = await tail(path.join(dir, 'log.txt'), r.from); crashes = crashes.filter(t => Date.now() - t < 10 * 60000); crashes.push(Date.now());
  if (st.on && !closing && crashes.length <= 3) {
    phase = 'starting'; what = 'The world stopped by itself. Opening it again'; tell();
    setTimeout(() => queue(async () => { if (!st.on || run || closing) return; try { await up(); } catch (e) { fail(e); } }), TEST ? 300 : 3000);
  } else { phase = 'off'; what = ''; error = 'The world keeps stopping by itself.'; more = said(text); tell(); }
}
function fail(e) { phase = 'off'; what = ''; error = e.message; more = e.more || null; tell(); }

// Asked nicely first: Luanti saves everything and tells the players. Only when it doesn't answer is it closed the hard way.
async function halt() {
  const r = run; if (!r) return; r.asked = true;
  if (!r.gone) { await fsp.writeFile(path.join(worldOf(r.game), STOP), '1').catch(() => {}); await Promise.race([r.dead, sleep(QUIT)]); }
  if (!r.gone) { try { r.child.kill(); } catch {} await Promise.race([r.dead, sleep(4000)]); }
  if (!r.gone) { try { r.child.kill('SIGKILL'); } catch {} await Promise.race([r.dead, sleep(2000)]); }
  run = null;
}

async function up(o = {}) {
  const game = st.game, { fresh } = await prepare(game);
  // Before a new version of Luanti or of the game first touches the world, and when people have played since the last copy.
  if (fresh || due(game)) { what = 'Making a safety copy of the world'; tell(); await copy(game).catch(() => {}); }
  if (o.ask && isWin && st.fw !== exe()) { what = 'Waiting for Windows to allow it'; tell(); await firewall().catch(() => {}); }
  what = 'Opening the world'; tell();
  await launch();
}

function start(o = {}) {
  return queue(async () => {
    if (!can()) throw new Error('Hosting a world needs UnderGOG Server on a Windows computer for now.');
    if (run || closing) return;
    st.on = true; await save(); error = null; more = null; crashes = []; phase = 'starting'; what = 'Getting ready'; tell();
    try { await up(o); } catch (e) { fail(e); throw e; }
  });
}
function stop() {
  return queue(async () => {
    st.on = false; await save(); error = null; more = null; const r = run;
    if (r) { phase = 'stopping'; what = 'Closing the world'; tell(); await halt(); if (due(r.game)) await copy(r.game).catch(() => {}); }
    phase = 'off'; what = ''; await look(); tell();
  });
}
// UnderGOG Server itself is closing. The world goes with it, and comes back by itself next time.
function close() { closing = true; clearInterval(ticker); return queue(async () => { if (run) await halt(); phase = 'off'; }); }

// Who is playing. Once people have played and the world has been empty for a while, it is closed for a moment to make a copy, then opened again.
async function watch() {
  const r = run; if (!r || phase !== 'on') return;
  const s = await status(worldOf(r.game)); if (run !== r || !s) return;
  const l = s.up ? String(s.players || '').split(',').filter(n => NAME.test(n)).slice(0, 64) : [];
  if (l.join() !== r.players.join()) { if (l.length && !st.dirty[r.game]) { st.dirty[r.game] = true; save(); } if (!l.length) r.left = Date.now(); r.players = l; tell(); }
  if (!l.length && due(r.game) && Date.now() - r.left >= IDLE) queue(async () => {
    if (run !== r || phase !== 'on' || r.players.length || closing) return;
    phase = 'copying'; what = 'Making a safety copy of the world'; tell();
    try { await halt(); await copy(r.game).catch(() => {}); st.dirty[r.game] = false; if (st.on && !closing) await up(); else phase = 'off'; } catch (e) { fail(e); }
  }).catch(() => {});
}

async function set(p) {
  if (run || phase !== 'off') throw new Error('Stop the world first. Then you can change this.');
  if (p && Object.hasOwn(p, 'game') && GAMES.some(g => g.id === p.game)) st.game = p.game;
  for (const k of ['creative', 'damage', 'pvp']) if (p && Object.hasOwn(p, k)) st[k] = !!p[k];
  if (p && Object.hasOwn(p, 'admin')) { const n = String(p.admin || '').trim(); if (n && (!NAME.test(n) || /^singleplayer$/i.test(n))) throw new Error('A player’s name is up to 19 letters and numbers, with no spaces.'); st.admin = n; }
  error = null; more = null; await save(); await look(); tell();
}

// Windows Firewall: computers on the home network are let through to this one program, and nobody else.
async function firewall() {
  if (!isWin) return; const f = exe(); if (!(await exists(f))) throw new Error('Start the world once first.');
  const win = require('./win'), rule = 'UnderGOG Luanti world';
  const c = await win.runAsAdmin(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'), `/d /s /c "netsh advfirewall firewall delete rule name=all program="${f}" & netsh advfirewall firewall add rule name="${rule}" dir=in action=allow program="${f}" enable=yes profile=any remoteip=localsubnet"`);
  if (c === 1223) throw new Error('Windows asked for permission and it was not given.'); if (c) throw new Error('Windows would not change the firewall.');
  st.fw = f; await save(); tell();
}

const gameName = id => (P(id) || {}).name || '';
// What the server's own window shows.
const view = () => ({
  can: can(), phase, what, on: !!st.on, game: st.game, games: GAMES.map(p => ({ id: p.id, name: p.name, world: seen.worlds.includes(p.id) })), creative: !!st.creative, damage: st.damage !== false, pvp: !!st.pvp, admin: st.admin || '',
  port: run ? run.port : st.port, players: run ? run.players : [], error, more, added: !!(free.view().luanti || {}).added || seen.unpacked, firewall: isWin && phase === 'on' && st.fw !== exe(), asks: isWin && st.fw !== exe(), copies: seen.copies, copied: seen.last,
});
// What the other computers at home are told. set: there is a world, open or not.
const pub = () => ({ v: 1, can: can(), open: phase === 'on', busy: phase === 'starting' || phase === 'copying', set: !!st.on || seen.worlds.includes(st.game), game: gameName(run ? run.game : st.game), port: run ? run.port : st.port, players: run ? run.players : [] });

module.exports = { init, start, stop, close, set, firewall, view, pub, playing: () => (run ? run.players.length : 0), folder: () => dir, boot: () => { if (st.on && can()) start().catch(() => {}); }, _: { copy, watch, GAMES, gid, pid: () => (run ? run.child.pid : null) } };
