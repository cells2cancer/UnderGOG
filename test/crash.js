// GOG installers that crash: at the very end (the game is fine), or because they run without a window. And Verify with GOG's own list when the installer can't be read.
process.env.UC_WINE = '/tmp/wp2'; process.env.DISPLAY = ':77';
const path = require('path'), fs = require('fs'), assert = require('assert'), crypto = require('crypto'), zlib = require('zlib'); const M = '../main/', R = '/tmp/fx', D = R + '/data-crash', L = R + '/lib-crash', CODE = 3221226525;
const { Library } = require(M + 'library'), { Jobs } = require(M + 'jobs'), inno = require(M + 'inno'), meta = require(M + 'meta'), win = require(M + 'win'), hashdb = require(M + 'hashdb');
fs.rmSync(D, { recursive: true, force: true }); fs.rmSync(L, { recursive: true, force: true }); fs.mkdirSync(L); fs.cpSync(R + '/data', D, { recursive: true });
const walk = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d, path.join(r, e.name)) : [path.join(r, e.name)]);
function db(dir, id) {                                // the same layout as GOG's file
  const l = walk(dir).filter(n => !/^unins|^goggame/i.test(path.basename(n))), b = Buffer.alloc(12 + l.length * 1056); b.writeUInt32LE(12, 0); b.writeUInt32LE(1, 4); b.writeUInt32LE(l.length, 8);
  l.forEach((n, i) => { b.write(n.replace(/\//g, '\\'), 12 + i * 1056); b.write(crypto.createHash('md5').update(fs.readFileSync(path.join(dir, n))).digest('hex'), 12 + i * 1056 + 1024); });
  fs.writeFileSync('/tmp/goggame-x.bin', b); require('child_process').execFileSync('python3', ['-c', `import zipfile;z=zipfile.ZipFile('${dir}/goggame-${id}.hashdb','w',zipfile.ZIP_DEFLATED);z.write('/tmp/goggame-x.bin','goggame-${id}.hashdb');z.close()`]); return l.length;
}
(async () => {
  meta.init(D + '/art', async () => { throw new Error('offline'); }); inno.init('innoextract', D + '/cache'); const lib = new Library(D, () => {}); await lib.open({ roots: [R + '/GOG-Backup'], libraries: [L], saveStore: R + '/saves' }); await lib.scan(); const g = lib.get('silence'); let mode, calls = [];
  const real = x => win.runAsAdmin(x.file, x.args);
  const jobs = new Jobs(lib, D + '/jobs.json', () => {}, { done() {}, failed() {}, runSetups: async steps => {
    calls.push(steps.map(s => /VERYSILENT/.test(s.args) ? 'quiet' : 'window'));
    if (mode === 'end') { const c = await real(steps[0]); return [c || CODE]; }                                           // does everything, then crashes
    if (mode === 'quiet' && /VERYSILENT/.test(steps[0].args)) return [CODE];                                                // can't run without a window
    if (mode === 'never') return [CODE];
    const out = []; for (const s of steps) out.push(await real({ ...s, args: /VERYSILENT/.test(s.args) ? s.args : '/VERYSILENT ' + s.args })); return out;
  } });
  const wait = type => new Promise(r => { const f = () => { const j = jobs.list.find(x => x.type === type); if (j && ['done', 'error'].includes(j.state)) return r(j); setTimeout(f, 100); }; f(); });
  const run = async (m, units) => { mode = m; calls = []; jobs.list = []; jobs.add({ type: 'install', key: 'silence', title: 'Silence', units, lib: L, dir: L + '/Silence', silent: true }); return wait('install'); }, gone = async () => { jobs.list = []; mode = ''; jobs.add({ type: 'uninstall', key: 'silence', title: 'x' }); const j = await wait('uninstall'); assert.equal(j.state, 'done', j.error); };
  const units = g.installers.filter(u => ['base', 'dlc'].includes(u.kind)).map(u => u.name);
  let j = await run('never', units); assert.equal(j.state, 'error'); assert.equal(j.hint, 'manual'); assert.deepEqual(calls.map(c => c[0]), ['quiet', 'window']); console.log('ok   gives up with:', j.error);
  j = await run('end', units); assert.equal(j.state, 'done', j.error); assert.equal(calls.length, units.length, JSON.stringify(calls)); assert(calls.flat().every(c => c === 'quiet')); assert(lib.row(g).installed); assert.equal(lib.st('silence').installedFrom.length, units.length); console.log('ok   a crash at the very end counts as installed,', calls.length, 'installers'); await gone();
  j = await run('quiet', units); assert.equal(j.state, 'done', j.error); assert.equal(j.note, null); assert.equal(calls.length, 2); assert(calls[1].every(c => c === 'window')); console.log('ok   opens the window when quiet mode crashes');
  // a list that shows next to nothing is not believed
  const u = g.installers.find(x => x.kind === 'base'); assert(!inno.real({ size: 933593904 }, { files: [{}, {}], size: 388147 })); assert(inno.real({ size: 9e8 }, { files: [{}], size: 1.7e9 }));
  const inst = lib.installOf(g), n = db(inst.path, inst.id); assert.equal((await hashdb.read(inst.path)).length, n); lib.contents = async () => null;
  const verify = async () => { jobs.list = []; jobs.add({ type: 'verify', key: 'silence', title: 'x' }); return wait('verify'); };
  lib.st('silence').installedFrom = undefined; lib.st('silence').absent = null; j = await verify(); assert.equal(j.state, 'done', j.error); assert.equal(j.result.files, n); assert.equal(j.result.missing.length + j.result.changed.length, 0); const b = path.join(inst.path, 'data/b.pak'), x = fs.readFileSync(b); x[99] ^= 1; fs.writeFileSync(b, x); fs.rmSync(path.join(inst.path, 'extra.pak')); j = await verify(); assert.deepEqual([j.result.missing, j.result.changed], [['extra.pak'], ['data/b.pak']]); console.log('ok   checks', n, 'files with GOG’s own list, and finds damage');
  await gone(); console.log('CRASH OK'); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack.slice(0, 900)); process.exit(1); });
