// Blocking a game from the internet: which programs are covered, and what Windows is asked to do. The firewall itself is not touched here.
const fs = require('fs'), path = require('path'), assert = require('assert'), nonet = require('../main/nonet'); const D = '/tmp/nonet/Game’s Folder';
(async () => {
  fs.rmSync('/tmp/nonet', { recursive: true, force: true }); for (const f of ['Game.exe', 'bin/Tool.exe', 'unins000.exe', '__redist/ISI/scriptinterpreter.exe', 'vcredist_x64.exe', 'data.bin']) { fs.mkdirSync(path.dirname(path.join(D, f)), { recursive: true }); fs.writeFileSync(path.join(D, f), ''); }
  const inst = { path: D, exe: D + '/Game.exe' }; assert.deepEqual((await nonet.programs(inst)).map(p => path.relative(D, p)), ['Game.exe', 'bin/Tool.exe']);
  let seen; const ask = code => async (_f, a) => { seen = Buffer.from(/-EncodedCommand (\S+)$/.exec(a)[1], 'base64').toString('utf16le'); assert(a.length < 30000); return code; }, data = () => JSON.parse(Buffer.from(/FromBase64String\('([^']+)'\)/.exec(seen)[1], 'base64').toString('utf8'));
  const r = await nonet.apply('game', "Bob's \"Game\"; $x™", inst, true, ask(0)); assert.equal(r.files.length, 2); assert.equal(data().files[0], D + '/Game.exe'); assert.equal(data().group, 'UnderGOG game'); assert(!/["$;]/.test(data().name)); assert(/-Action Block/.test(seen));
  assert((await nonet.apply('game', 'x', inst, true, ask(21))).off); await assert.rejects(nonet.apply('game', 'x', inst, true, ask(1223)), /permission/); await assert.rejects(nonet.apply('game', 'x', inst, true, ask(20)), /Firewall/); await nonet.apply('game', 'x', inst, false, ask(0)); assert.equal(data().on, false); console.log('NONET OK');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
