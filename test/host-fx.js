// A backup folder that holds a real Luanti, the way UnderGOG's free games leave it. Shared by the hosting tests.
const fs = require('fs'), path = require('path');
const { zip } = require('./free-net');
const tree = (dir, at) => { const out = []; const go = (d, a) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) go(path.join(d, e.name), `${a}/${e.name}`); else if (e.isFile()) out.push([`${a}/${e.name}`, fs.readFileSync(path.join(d, e.name))]); } }; go(dir, at); return out; };
// The backup folder as UnderGOG's free games leave it: Luanti's zip, one game's zip, and the note that lists them.
function makeBackup(ROOT, SRC, gameVersion, extra = []) {
  const G = ROOT + '/Other games/luanti'; fs.mkdirSync(G, { recursive: true });
  const E = 'luanti-9.9.1-win64', engine = zip([[`${E}/bin/luanti.exe`, fs.readFileSync(path.join(SRC, 'bin', 'luanti')), 0o755], ...['builtin', 'textures', 'fonts', 'client'].flatMap(d => tree(path.join(SRC, d), `${E}/${d}`))]);
  const game = zip([...tree(path.join(SRC, 'games', 'devtest'), 'voxelibre'), ...extra.map(([n, b]) => [`voxelibre/${n}`, Buffer.from(b)])]);
  const ef = `${E}.zip`, gf = `mineclone2-${gameVersion}.zip`; if (!fs.existsSync(`${G}/${ef}`)) fs.writeFileSync(`${G}/${ef}`, engine); fs.writeFileSync(`${G}/${gf}`, game);
  fs.writeFileSync(`${G}/!game.json`, JSON.stringify({ undergog: 1, key: 'luanti', free: 'luanti', title: 'Luanti', at: Date.now(), packages: [
    { id: 'engine', file: ef, name: 'Luanti', version: '9.9.1', kind: 'base', into: '', anchor: 'bin/luanti.exe', start: 'bin/luanti.exe', size: fs.statSync(`${G}/${ef}`).size },
    { id: 'voxelibre', file: gf, name: 'VoxeLibre', version: gameVersion, kind: 'dlc', into: 'games/mineclone2', anchor: 'game.conf', size: game.length }] }));
  return { engine: `${G}/${ef}` };
}
module.exports = { makeBackup };
