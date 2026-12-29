'use strict';
// Free games UnderGOG can add to the library. Each one is fetched from the people who make it, checked against their own checksum,
// and kept in "Other games" beside the GOG backup. From there it installs like any other game, with no internet.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { readJson, writeJson, exists, sleep, freeSpace } = require('./util');
const { OTHER } = require('./scanner');

const TEST = !!process.env.UC_TEST;
const GITHUB = (TEST && process.env.UC_FREE_GITHUB) || 'https://api.github.com', CONTENTDB = (TEST && process.env.UC_FREE_CONTENTDB) || 'https://content.luanti.org', RAW = (TEST && process.env.UC_FREE_RAW) || 'https://raw.githubusercontent.com';
const okUrl = u => (TEST && (process.env.UC_FREE_GITHUB || process.env.UC_FREE_CONTENTDB) ? /^http:\/\/127\.0\.0\.1:\d+\//.test(u) : /^https:\/\/(github\.com|content\.luanti\.org|cdn\.content\.luanti\.org|raw\.githubusercontent\.com)\//.test(u));

const ALL = {
  luanti: {
    title: 'Luanti', folder: 'luanti', mb: 135, by: 'the Luanti Team', site: 'luanti.org',
    blurb: 'The free block-building game that used to be called Minetest. Comes with three games to play in it: Mineclonia, VoxeLibre and Minetest Game.',
    addons: 'Games to play in it', saves: ['worlds'],
    packages: [
      { id: 'engine', from: 'github', repo: 'luanti-org/luanti', asset: '^luanti-\\d+(\\.\\d+)+-win64\\.zip$', name: 'Luanti', kind: 'base', start: 'bin/luanti.exe', anchor: 'bin/luanti.exe' },
      { id: 'mineclonia', from: 'contentdb', pkg: 'ryvnf/mineclonia', name: 'Mineclonia', kind: 'dlc', into: 'games/mineclonia', anchor: 'game.conf' },
      { id: 'voxelibre', from: 'contentdb', pkg: 'Wuzzy/mineclone2', name: 'VoxeLibre', kind: 'dlc', into: 'games/mineclone2', anchor: 'game.conf' },
      { id: 'minetest_game', from: 'contentdb', pkg: 'Luanti/minetest_game', name: 'Minetest Game', kind: 'dlc', into: 'games/minetest_game', anchor: 'game.conf' },
    ],
    // Luanti's own pictures, from the project's page on GitHub, as they were when that version came out.
    pictures: v => ({ hero: `${RAW}/luanti-org/luanti/${v}/fastlane/metadata/android/en-US/images/phoneScreenshots/8.jpg`, screens: [2, 5, 6, 1, 7, 4, 3].map(n => `${RAW}/luanti-org/luanti/${v}/fastlane/metadata/android/en-US/images/phoneScreenshots/${n}.jpg`) }),
    info: {
      summary: 'A free, open-source world of blocks to dig, build and survive in, alone or together. Formerly called Minetest.',
      description: [
        '<p><b>Luanti</b> is a free, open-source block game, known as Minetest until 2024. You dig, build, craft, farm and explore in worlds made of cubes that go on in every direction, alone or with others on your home network. It costs nothing, has no account, no ads and no shop.</p>',
        '<p><b>Luanti is the player, and games run inside it.</b> Three of the best known come with it here, so you can start right away and need no internet:</p>',
        '<ul><li><b>Mineclonia</b> and <b>VoxeLibre</b>: survival and creative games in the style of Minecraft, with animals, monsters, villages, farming, redstone-like machines, the Nether and the End.</li><li><b>Minetest Game</b>: the calm classic. No monsters, just digging, crafting and building.</li></ul>',
        '<p><b>How to start a world:</b> press Play. On Luanti’s start screen, click a game’s picture in the row at the bottom, press <b>New</b>, give the world a name, press <b>Create</b>, then <b>Play Game</b>.</p>',
        '<p><b>Playing together at home:</b> UnderGOG Server can keep one world open for everyone. Press <b>Start the world</b> in the server’s window, then press <b>Join</b> on this page on every other computer. Without a server, one person ticks <b>Host Server</b> before pressing Host Game, and the others open the <b>Join Game</b> tab and type that computer’s address.</p>',
        '<p><b>More games and mods:</b> the <b>Content</b> tab inside Luanti has thousands more to download for free. That part needs internet.</p>',
        '<p><b>Your worlds are safe:</b> they live in a folder called <b>worlds</b> inside the game’s folder. Updating keeps them, uninstalling leaves them where they are, and UnderGOG backs them up with your other saves.</p>',
        '<p><small>Luanti is made by the Luanti Team and many volunteers. Its logo is by erle and its pictures come from the Luanti project, used under the Creative Commons BY-SA licenses. UnderGOG fetches it from luanti.org’s official downloads, and the games from Luanti’s own ContentDB.</small></p>',
      ].join(''),
      genres: ['Sandbox', 'Survival', 'Building'], tags: ['Sandbox', 'Building', 'Survival', 'Crafting', 'Open world', 'Exploration', 'Mods', 'Free', 'Open source'], features: ['Single-player', 'Multi-player', 'Co-op'],
      developers: ['Luanti Team'], publishers: [], release: '2010-11-02', copyright: 'Luanti is free software under the LGPL 2.1 or later. Artwork CC BY-SA 3.0 and 4.0.',
      links: { store: 'https://www.luanti.org/', forum: 'https://forum.luanti.org/', support: 'https://docs.luanti.org/' },
      requirements: [['System', 'Windows 8, 8.1, 10 or 11, 64-bit']],
    },
  },
};
const ART = id => path.join(__dirname, 'free', id);

let file, net, tell = () => {}, added = () => {}, st = { want: {}, checked: {} };
const now = new Map(), errs = {}, have = {};
async function init(data, fetcher, onChange, onAdded) { file = path.join(data, 'free.json'); net = fetcher; tell = onChange || tell; added = onAdded || added; const j = await readJson(file, {}); st = { want: j.want && typeof j.want === 'object' ? j.want : {}, checked: j.checked && typeof j.checked === 'object' ? j.checked : {} }; }
const keep = () => writeJson(file, st).catch(() => {});
const home = (root, id) => path.join(root, OTHER, ALL[id].folder);

const soft = (m, more) => Object.assign(new Error(m), more);
// How long a download may stand still before it is dropped and picked up again.
const STALL = (TEST && Number(process.env.UC_FREE_STALL)) || 60000;
const nums = v => String(v || '').split(/[^\d]+/).filter(Boolean).map(Number), newerThan = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
async function ask(url, who) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), STALL / 2);
  try {
    let r; try { r = await net(url, { headers: { Accept: 'application/json' }, signal: c.signal }); } catch (e) { throw soft(e.message, { offline: true }); }
    if (!r.ok) throw soft(`${who} isn’t answering right now. Try again later.`);
    try { return await r.json(); } catch { throw soft(c.signal.aborted ? 'timed out' : `${who} gave an answer that can’t be read. Try again later.`, c.signal.aborted ? { offline: true } : {}); }
  } finally { clearTimeout(t); }
}
const SOURCE = {
  // The newest official release on the project's GitHub page, and the one file in it whose name fits.
  async github(p) {
    const j = await ask(`${GITHUB}/repos/${p.repo}/releases/latest`, 'GitHub'), re = new RegExp(p.asset), a = (Array.isArray(j.assets) ? j.assets : []).find(x => x && re.test(x.name)), version = String(j.tag_name || '').replace(/^v/, '');
    if (!a || !/^[\w.+-]{1,40}$/.test(version) || !okUrl(a.browser_download_url)) throw soft(`${p.name}’s newest release has no file UnderGOG can use yet. Try again in a day or two.`);
    return { file: a.name, url: a.browser_download_url, size: Number(a.size) || 0, sha256: (/^sha256:([0-9a-f]{64})$/i.exec(a.digest || '') || [])[1] || null, version };
  },
  // The newest release of a game on ContentDB, Luanti's own library, that runs on the Luanti being fetched.
  async contentdb(p, engine) {
    const l = await ask(`${CONTENTDB}/api/packages/${p.pkg}/releases/`, 'Luanti’s ContentDB'), need = x => (x && x.name ? String(x.name) : null);
    const x = (Array.isArray(l) ? l : []).find(r => r && r.url && Number(r.size) > 0 && (!engine || !need(r.min_minetest_version) || !newerThan(need(r.min_minetest_version), engine)) && (!engine || !need(r.max_minetest_version) || !newerThan(engine.split('.').slice(0, 2).join('.'), need(r.max_minetest_version))));
    const version = x && String(x.name || x.title || x.id).replace(/[^\w.+-]+/g, '_').slice(0, 40);
    if (!x || !version || !okUrl(x.url)) throw soft(`${p.name} has no release UnderGOG can use right now.`);
    return { file: `${p.pkg.split('/')[1]}-${version}.zip`, url: x.url, size: Number(x.size), sha256: /^[0-9a-f]{64}$/i.test(x.sha256 || '') ? x.sha256.toLowerCase() : null, version };
  },
};
// A virus scanner may hold a fresh file for a moment, so moving it into place gets a few tries.
async function move(a, b) { for (let i = 0; ; i++) { try { return await fsp.rename(a, b); } catch (e) { if (i >= 5 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e; await sleep(120 * (i + 1)); } } }
const sums = f => new Promise((ok, no) => { const a = crypto.createHash('sha256'), b = crypto.createHash('md5'); fs.createReadStream(f, { highWaterMark: 1 << 20 }).on('data', d => { a.update(d); b.update(d); }).on('error', no).on('end', () => ok({ sha256: a.digest('hex'), md5: b.digest('hex') })); });

// One file, which can stop and go on later. It only counts once its size and checksum match what its makers published.
async function download(job, n, dest) {
  const part = dest + '.part'; let mine = 0, t = 0;
  for (let tries = 0, bad = 0; ;) {
    let from = await fsp.stat(part).then(s => s.size, () => 0); if (n.size && from > n.size) { await fsp.rm(part, { force: true }); from = 0; }
    job.done += from - mine; mine = from;
    if (from && from === n.size) {
      const s = await sums(part); if (!n.sha256 || s.sha256 === n.sha256.toLowerCase()) { await move(part, dest); return { ...s, size: from }; }
      await fsp.rm(part, { force: true }); if (++bad > 2) throw soft(`${n.file} keeps arriving damaged. Try again later.`); continue;
    }
    // A connection that goes quiet is cut after a minute, so a dead line never leaves this waiting forever. Stop cuts it at once.
    const c = new AbortController(); let idle; const alive = () => { clearTimeout(idle); idle = setTimeout(() => c.abort(), STALL); }; job.cut = () => c.abort();
    try {
      alive();
      let r; try { r = await net(n.url, { headers: from ? { Range: `bytes=${from}-` } : {}, signal: c.signal }); } catch (e) { throw soft(e.message, { offline: true }); }
      if (!r.ok || !r.body) throw soft('The download didn’t start. Try again later.');
      const add = from && r.status === 206, w = await fsp.open(part, add ? 'a' : 'w'); if (!add) { job.done -= mine; mine = 0; }
      try { for await (const b of r.body) { alive(); if (job.stop) break; await w.write(b); mine += b.length; job.done += b.length; tries = 0; if (Date.now() - t > 400) { t = Date.now(); tell(); } } } catch (e) { throw c.signal.aborted ? soft('The connection went quiet.', { offline: true }) : e; } finally { await w.close(); }
      if (job.stop) throw 0;
      if (!n.size) { const s = await sums(part); await move(part, dest); return { ...s, size: mine }; }
      if (mine <= from) throw soft('The download keeps stopping. Try again later.');
    } catch (e) { if (job.stop) { c.abort(); throw soft('stopped', { hard: true, quiet: true }); } if (e.hard || e.code === 'ENOSPC' || ++tries > 6) throw e; await sleep(TEST ? 50 : 1500 * tries); } finally { clearTimeout(idle); job.cut = null; }
  }
}
async function picture(url, dest) {
  if (!okUrl(url)) return false;
  const c = new AbortController(), t = setTimeout(() => c.abort(), STALL);
  try { const r = await net(url, { signal: c.signal }); if (!r.ok) return false; const b = Buffer.from(await r.arrayBuffer()); if (b.length < 2000 || b.length > 12e6 || !(b[0] === 0xff && b[1] === 0xd8)) return false; await fsp.writeFile(dest + '.tmp', b); await move(dest + '.tmp', dest); return true; } catch { return false; } finally { clearTimeout(t); }
}

async function get(id, root) {
  const c = ALL[id]; if (!c || now.has(id)) return; const job = { done: 0, total: c.mb * 1048576, what: 'Looking for the newest version', stop: false }; now.set(id, job); delete errs[id]; tell();
  try {
    st.want[id] = root; await keep();
    const dir = home(root, id), jf = path.join(dir, '!game.json'), art = path.join(dir, '!art'); await fsp.mkdir(art, { recursive: true });
    const old = await readJson(jf, null), was = new Map(((old && Array.isArray(old.packages) && old.packages) || []).map(p => [p.id, p])), there = async p => !!p && (await fsp.stat(path.join(dir, p.file)).then(s => s.size === p.size, () => false));
    // What is newest. The game itself is needed. An extra that can't be found right now keeps the copy already here, or is left for next time.
    const plan = []; let engine = null, missed = 0;
    for (const p of c.packages) {
      let n = null; try { n = await SOURCE[p.from](p, engine); } catch (e) { if (p.kind !== 'dlc' || e.offline) throw e; missed++; }
      if (p.kind !== 'dlc' && n) engine = n.version;
      const o = was.get(p.id); if (!n && !(await there(o))) continue;
      plan.push({ p, n, o, same: !n || (!!o && o.file === n.file && (await there(o))) });
    }
    const todo = plan.filter(x => !x.same); job.total = todo.reduce((a, x) => a + x.n.size, 0) || 1; job.done = 0; tell();
    const f = await freeSpace(root).catch(() => null); if (f && f.free != null && f.free < job.total * 1.05) throw soft('There isn’t enough free space on the drive with your backup.');
    const out = [];
    for (const x of plan) {
      if (x.same) { out.push(x.o); continue; }
      job.what = `Downloading ${x.p.name} ${x.n.version}`; tell();
      const s = await download(job, x.n, path.join(dir, x.n.file));
      out.push({ id: x.p.id, file: x.n.file, name: x.p.name, version: x.n.version, kind: x.p.kind, into: x.p.into || '', anchor: x.p.anchor || '', start: x.p.start || null, size: s.size, md5: s.md5, sha256: s.sha256, from: x.n.url });
    }
    job.what = 'Getting the pictures'; tell();
    const pics = {}, screens = [];
    // These come with UnderGOG itself, so they are read the plain way that also works from inside its own package.
    let own = []; try { own = fs.readdirSync(ART(id)); } catch {}
    for (const n of own) { const m = /^(cover|logo|icon|wide|hero)\.(jpg|png)$/.exec(n); if (m) { await fsp.writeFile(path.join(art, n), fs.readFileSync(path.join(ART(id), n))); pics[m[1]] = n; } }
    const P = c.pictures ? c.pictures(engine || (out[0] || {}).version) : {};
    if (P.hero && ((await exists(path.join(art, 'hero.jpg'))) || (await picture(P.hero, path.join(art, 'hero.jpg'))))) pics.hero = 'hero.jpg';
    for (const [i, u] of (P.screens || []).entries()) { const n = `shot-${i + 1}.jpg`; if ((await exists(path.join(art, n))) || (await picture(u, path.join(art, n)))) screens.push(n); }
    const info = { undergog: 1, key: c.folder, free: id, title: c.title, addons: c.addons || null, saves: c.saves || [], ...c.info, art: pics, screens, packages: out, at: Date.now() };
    await fsp.writeFile(jf + '.tmp', JSON.stringify(info, null, 1)); await move(jf + '.tmp', jf);
    // Older versions this fetched earlier make way for the new ones. Files someone else put in the folder are left alone.
    const kept = new Set(out.map(p => p.file.toLowerCase())); for (const p of was.values()) if (p && typeof p.file === 'string' && !kept.has(p.file.toLowerCase()) && /^[^\\/]+\.zip$/i.test(p.file)) await fsp.rm(path.join(dir, p.file), { force: true }).catch(() => {});
    for (const n of await fsp.readdir(dir).catch(() => [])) if (/\.zip\.part$/i.test(n)) await fsp.rm(path.join(dir, n), { force: true }).catch(() => {});
    delete st.want[id]; st.checked[id] = Date.now(); await keep(); await look(root);
    return { fetched: todo.length, missed };
  } finally { now.delete(id); tell(); }
}
const plural = n => (n === 1 ? 'One of its games' : `${n} of its games`);
const why = e => (e.offline || /ENOTFOUND|EAI_AGAIN|INTERNET|fetch failed|ERR_|ECONNRE|ETIMEDOUT/i.test(e.message + (e.code || '')) ? 'No internet right now. It goes on by itself later' : ['EACCES', 'EPERM', 'EROFS'].includes(e.code) ? 'UnderGOG isn’t allowed to save files in your backup folder' : e.code === 'ENOSPC' ? 'There isn’t enough free space on the drive with your backup' : ['ENOENT', 'ENOTDIR', 'UNKNOWN', 'EIO'].includes(e.code) ? 'Your backup folder can’t be reached right now' : e.message);

// What is already in this backup folder.
async function look(root) {
  for (const id of Object.keys(ALL)) {
    const j = root ? await readJson(path.join(home(root, id), '!game.json'), null) : null, p = j && j.free === id && Array.isArray(j.packages) ? j.packages : null;
    if (p) have[id] = { version: (p.find(x => x.kind !== 'dlc') || p[0] || {}).version || null, size: p.reduce((n, x) => n + (Number(x.size) || 0), 0), parts: p.map(x => ({ name: x.name, version: x.version })), at: j.at || 0 }; else delete have[id];
  }
  tell();
}
// quiet: a check UnderGOG makes by itself. When that one can't get through, nobody needs to hear about it: what is in the library stays as it is.
async function start(id, root, say = () => {}, quiet = false) {
  if (!Object.hasOwn(ALL, id) || now.has(id)) return; const c = ALL[id];
  if (!root) throw new Error('Pick your GOG backup folder first. Free games are kept beside it.');
  await look(root); const fresh = !have[id];
  get(id, root).then(r => {
    if (r.missed && !(quiet && !fresh)) errs[id] = `${plural(r.missed)} couldn’t be fetched right now. UnderGOG tries again tomorrow`;
    if (r.fetched || fresh) { added(id); say(fresh ? `${c.title} is in your library now.` : `${c.title} has a new version. It’s ready to install.`, 'ok'); } tell();
  }, e => {
    if (e.quiet) return; const w = why(e); if (!/^No internet/.test(w)) { delete st.want[id]; keep(); }
    if (quiet && !fresh) return tell();
    errs[id] = w; if (!quiet) say(`${c.title}: ${w.replace(/([^.])$/, '$1.')}`, 'bad'); tell();
  });
}
// A download that was cut off by a restart or a dead connection goes on by itself.
const resume = say => { for (const [id, root] of Object.entries(st.want)) if (ALL[id] && !now.has(id)) start(id, root, say, true).catch(() => {}); };
// Once a day, each free game in the library is checked for a newer version. A new one is fetched and shows up as an update, like a GOG game after a backup run.
async function check(root, say, force) {
  if (!root) return; await look(root);
  for (const id of Object.keys(have)) { if (now.has(id) || (!force && Date.now() - (st.checked[id] || 0) < 20 * 3600e3)) continue; st.checked[id] = Date.now(); await keep(); await start(id, root, say, !force).catch(() => {}); }
}
const stop = async id => { const j = now.get(id); if (j) { j.stop = true; if (j.cut) j.cut(); } delete errs[id]; delete st.want[id]; await keep(); tell(); };
const view = () => Object.fromEntries(Object.entries(ALL).map(([id, c]) => [id, { title: c.title, blurb: c.blurb, by: c.by, site: c.site, size: have[id] ? have[id].size : c.mb * 1048576, added: !!have[id], version: have[id] ? have[id].version : null, parts: have[id] ? have[id].parts : c.packages.map(p => ({ name: p.name })), busy: now.has(id) ? { done: now.get(id).done, total: now.get(id).total, what: now.get(id).what } : null, error: errs[id] || null }]));

module.exports = { init, start, stop, resume, check, look, view, busy: () => now.size > 0, ALL, _: { get, SOURCE, newerThan } };
