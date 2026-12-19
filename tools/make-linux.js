// Builds the two Linux installers: one file each, like GOG's own Linux games. node tools/make-linux.js [app|server]
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync, execSync } = require('child_process');
const root = path.join(__dirname, '..'), pkg = require('../package.json'), run = (c, o) => execSync(c, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], ...o });
const L = {
  app: { NAME: 'UnderGOG', BIN: 'undergog', DATA: 'UnderGOG', SERVER: '0', FILE: 'UnderGOG-Linux.run', COMMENT: 'A library for your own GOG backup', icon: 'icon.png', conf: pkg.build, files: ['main/**', 'renderer/**', 'assets/icon.*', 'package.json', '!node_modules/koffi/**', '!node_modules/@koromix/**'] },
  server: { NAME: 'UnderGOG Server', BIN: 'undergog-server', DATA: 'UnderGOG Server', SERVER: '1', FILE: 'UnderGOG-Server-Linux.run', COMMENT: 'Shares your GOG backup at home', icon: 'server.png', conf: require('../server-build.json') },
};
for (const k of process.argv[2] ? [process.argv[2]] : ['app', 'server']) {
  const o = L[k], out = path.join(root, 'dist-linux', k), conf = JSON.parse(JSON.stringify(o.conf)); for (const x of ['win', 'nsis']) delete conf[x];
  Object.assign(conf, { directories: { output: out, buildResources: 'assets' }, files: o.files || conf.files, extraResources: [{ from: 'tools/innoextract-linux', to: 'innoextract' }], linux: { target: ['dir'], executableName: o.BIN, icon: 'assets/' + o.icon } }); conf.extraMetadata = { ...conf.extraMetadata, desktopName: o.BIN + '.desktop' };
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(out + '/conf.json', JSON.stringify(conf)); run(`npx electron-builder --linux --x64 --dir --config "${out}/conf.json"`);
  const d = out + '/linux-unpacked', fill = t => t.replace(/@(\w+)@/g, (a, n) => (n in o ? o[n] : a)); fs.rmSync(d + '/chrome-sandbox', { force: true });
  fs.writeFileSync(d + '/start', fill(fs.readFileSync(__dirname + '/linux/start', 'utf8')), { mode: 0o755 }); fs.copyFileSync(`${root}/assets/${o.icon}`, d + '/icon.png'); fs.chmodSync(d + '/resources/innoextract/innoextract', 0o755);
  const pack = out + '/p.xz'; run(`tar c --owner=0 --group=0 --sort=name -C "${d}" . | xz ${process.env.FAST ? '-1' : '--x86 --lzma2=preset=9e,dict=128MiB'} > "${pack}"`, { shell: '/bin/bash' });
  const body = fs.readFileSync(pack); o.SUM = crypto.createHash('sha256').update(body).digest('hex'); let h = fs.readFileSync(__dirname + '/linux/head.sh', 'utf8'); o.LINE = String(h.split('\n').length);
  const f = path.join(root, 'dist-linux', o.FILE); fs.writeFileSync(f, Buffer.concat([Buffer.from(fill(h)), body]), { mode: 0o755 }); console.log(o.FILE, (fs.statSync(f).size / 1048576).toFixed(1), 'MB'); if (!process.env.FAST && fs.statSync(f).size > 100 * 1048576) throw new Error('Too big for GitHub');
}
