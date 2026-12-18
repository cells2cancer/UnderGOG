// Engine test without a window: scan, install, verify, damage, repair, uninstall, all through the real Windows installers under Wine.
process.env.UC_WINE = '/tmp/wp2'; process.env.DISPLAY = ':77';
const path = require('path'), fs = require('fs'), assert = require('assert'); const M = '../main/';
const { Library } = require(M + 'library'), { Jobs } = require(M + 'jobs'), inno = require(M + 'inno'), meta = require(M + 'meta'), extras = require(M + 'extras'), win = require(M + 'win'), launcher = require(M + 'launcher'), saves = require(M + 'saves');
const R = '/tmp/fx', D = R + '/data-engine'; fs.rmSync(D, { recursive: true, force: true }); fs.cpSync(R + '/data', D, { recursive: true });
(async () => {
  meta.init(D + '/art', async () => { throw new Error('offline'); }); inno.init('innoextract', D + '/cache'); extras.init(D + '/extras');
  const log = []; const lib = new Library(D, (c, d) => c === 'scan' && log.push(d.text));
  await lib.open({ roots: [R + '/GOG-Backup'], libraries: [R + '/lib'], saveStore: R + '/saves' });
  let t = Date.now(); await lib.scan(); console.log('scan ms', Date.now() - t, 'games', lib.games.length, 'warnings', lib.warnings);
  const v = lib.view(); assert.equal(v.games.filter(g => g.backedUp).length, 56); assert.equal(v.games.filter(g => !g.backedUp).length, 3);
  const g = lib.get('silence'); console.log(g.installers.map(u => [u.kind, u.desc, u.version, u.files.length, inno.cachedId(u)]), g.extras.map(e => [e.type, e.title]));
  const bg = lib.games.find(x => /II: Enh/.test(x.title)); console.log(bg.installers.map(u => [u.kind, u.desc])); assert(v.games.find(x => x.title === 'Ashworld').incomplete); assert.equal(lib.get('stasis').title, 'STASIS'); assert(lib.get('stasis').installers.length === 1 && lib.get('stasis').id);
  const wait = (jobs, type) => new Promise(r => { const f = () => { const j = jobs.list.find(x => x.type === type); if (j && ['done', 'error'].includes(j.state)) return r(j); setTimeout(f, 100); }; f(); });
  const jobs = new Jobs(lib, D + '/jobs.json', () => {}, { runSetups: async s => { const c = []; for (const x of s) c.push(await win.runAsAdmin(x.file, x.args)); return c; }, done() {}, failed(j) { console.log('FAILED', j.error); } });
  const units = g.installers.filter(u => u.kind !== 'patch').map(u => u.name);
  const id = jobs.add({ type: 'install', key: 'silence', title: 'Silence', units, lib: R + '/lib', dir: R + '/lib/Silence', silent: true });
  await new Promise(r => setTimeout(r, 5)); jobs.pause(id); await new Promise(r => setTimeout(r, 300)); console.log('paused state', jobs.find(id).state, jobs.find(id).done); jobs.resume(id);
  let j = await wait(jobs, 'install'); assert.equal(j.state, 'done', j.error); console.log('installed', lib.installOf(g)); assert(lib.row(g).installed); assert(g.installers.filter(u => u.kind === 'dlc').every(u => lib.unitInstalled(g, u))); assert(!fs.existsSync(R + '/lib/.undergog-temp'));
  console.log((await launcher.tasks(lib.installOf(g))).map(x => [x.name, x.kind, x.primary]));
  jobs.add({ type: 'verify', key: 'silence', title: 'x' }); j = await wait(jobs, 'verify'); console.log('verify', j.state, j.error, j.result); assert.equal(j.result.missing.length + j.result.changed.length, 0);
  const b = R + '/lib/Silence/data/b.pak', buf = fs.readFileSync(b); buf[12345] ^= 1; fs.writeFileSync(b, buf); fs.rmSync(R + '/lib/Silence/extra.pak'); fs.writeFileSync(R + '/lib/Silence/settings.ini', 'changed=1');
  jobs.add({ type: 'verify', key: 'silence', title: 'x' }); j = await wait(jobs, 'verify'); console.log('after damage', j.result); assert.deepEqual([j.result.missing, j.result.changed, j.result.settings], [['extra.pak'], ['data/b.pak'], ['settings.ini']]);
  jobs.list = []; jobs.add({ type: 'install', key: 'silence', title: 'Silence', units: j.result.units, lib: R + '/lib', dir: R + '/lib/Silence', silent: true, label: 'Repair' }); j = await wait(jobs, 'install'); assert.equal(j.state, 'done', j.error);
  jobs.add({ type: 'verify', key: 'silence', title: 'x' }); j = await wait(jobs, 'verify'); console.log('after repair', j.result.missing, j.result.changed);  assert.equal(j.result.missing.length + j.result.changed.length, 0);
  jobs.add({ type: 'checkbackup', key: '*', title: 'x' }); j = await wait(jobs, 'checkbackup'); console.log('backup check', j.state, j.result);
  // damaged backup must not install
  const bin = path.join(g.dir, g.installers[0].files[1].rel), keep = fs.readFileSync(bin), dm = Buffer.from(keep); dm[999] ^= 1; fs.writeFileSync(bin, dm); jobs.list = [];
  jobs.add({ type: 'install', key: 'silence', title: 'Silence', units: [g.installers[0].name], lib: R + '/lib', dir: R + '/lib/Silence', silent: true }); j = await wait(jobs, 'install'); console.log('damaged:', j.state, j.error); assert.equal(j.state, 'error'); fs.writeFileSync(bin, keep); await jobs.cancel(j.id);
  // update detection
  const s = lib.st('silence'); s.installedFrom[0].name = 'setup_silence_1.0_(1).exe'; s.installedFrom[0].version = '1.0'; console.log('update', lib.updateFor(g));
  process.env.UC_DOCUMENTS = R + '/docs'; fs.mkdirSync(R + '/docs/My Games/Silence', { recursive: true }); fs.writeFileSync(R + '/docs/My Games/Silence/slot1.sav', 'x'); fs.mkdirSync(R + '/docs/Silence of Others', { recursive: true }); fs.writeFileSync(R + '/docs/Silence of Others/a', 'x'); const fd = await saves.detect(lib.installOf(g), 'Silence', []); console.log('saves found', fd); assert.deepEqual(fd.map(x => x.dir), [R + '/docs/My Games/Silence']);
  fs.writeFileSync(R + '/lib/Silence/my_save.sav', 'hi'); const sb = await saves.backup(R + '/saves', 'Silence', [R + '/lib/Silence/data']); console.log(sb, await saves.list(R + '/saves', 'Silence'));
  fs.writeFileSync(R + '/lib/Silence/data/a.pak', 'bad'); await saves.restore(R + '/saves', 'Silence', sb.name); assert(fs.statSync(R + '/lib/Silence/data/a.pak').size === 3000000);
  jobs.add({ type: 'uninstall', key: 'silence', title: 'x' }); j = await wait(jobs, 'uninstall'); console.log('uninstall', j.state, j.error, j.result); assert.equal(j.state, 'done'); assert(!lib.row(g).installed);
  for (const e of g.extras) { const f = path.join(g.dir, e.rel), l = await extras.list(f); const r = await extras.extract(f, [l[0].name]); console.log(e.title, l.map(x => x.name + ':' + x.kind), Object.values(r.files).every(fs.existsSync)); }
  // server off
  fs.renameSync(R + '/GOG-Backup', R + '/off'); await lib.scan(); console.log('offline', lib.offline, lib.games.length); assert.equal(lib.games.length, 59); fs.renameSync(R + '/off', R + '/GOG-Backup');
  console.log('ALL OK'); process.exit(0);
})().catch(e => { console.error('TEST FAILED', e); process.exit(1); });
