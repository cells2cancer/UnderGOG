// Packs the app files into one small update and writes the note the Update button reads.
//   node tools/make-update.js "First change" "Second change"
const asar = require('@electron/asar'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const root = path.join(__dirname, '..'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))), out = process.env.OUT || path.join(root, 'updates'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ug-')), file = `undergog-${pkg.version}.asar`;
(async () => {
  for (const d of ['main', 'renderer', 'assets']) fs.cpSync(path.join(root, d), path.join(dir, d), { recursive: true });
  const need = ['yauzl', ...Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'node_modules/yauzl/package.json'))).dependencies || {})];
  for (const d of need) fs.cpSync(path.join(root, 'node_modules', d), path.join(dir, 'node_modules', d), { recursive: true });
  // Screenshots and keys on Windows need koffi. Only the parts that run: its scripts and the Windows library.
  for (const f of ['koffi/package.json', 'koffi/LICENSE.txt', 'koffi/index.cjs', 'koffi/index.js', 'koffi/src/koffi/index.cjs', 'koffi/src/koffi/index.js', 'koffi/src/koffi/src/static.cjs', 'koffi/src/koffi/src/static.js', '@koromix/koffi-win32-x64/package.json', '@koromix/koffi-win32-x64/index.js', '@koromix/koffi-win32-x64/win32_x64/koffi.node']) fs.cpSync(path.join(root, 'node_modules', f), path.join(dir, 'node_modules', f), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'undergog', version: pkg.version, main: 'main/boot.js' }));
  fs.mkdirSync(out, { recursive: true }); // The last five stay: a computer may have looked just before this one came out.
  const nums = f => f.match(/\d+/g).slice(0, 3).map(Number), old = fs.readdirSync(out).filter(f => f.endsWith('.asar') && f !== file).sort((a, b) => { const x = nums(a), y = nums(b); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; }); for (const f of old.slice(4)) fs.rmSync(path.join(out, f));
  await asar.createPackage(dir, path.join(out, file)); fs.rmSync(dir, { recursive: true });
  const b = fs.readFileSync(path.join(out, file));
  // The reinstall folder fetches these. Build the setups first, so they hold this version too.
  const D = path.join(root, 'downloads'), setups = process.env.OUT ? [] : fs.readdirSync(D).filter(f => /\.(exe|run)$/.test(f)).map(f => { const x = fs.readFileSync(path.join(D, f)); return { file: f, size: x.length, sha256: crypto.createHash('sha256').update(x).digest('hex') }; });
  // "needs" is the oldest installed setup this can run on. Raise it when Electron or a native part changes.
  fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify({ version: pkg.version, file, size: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex'), needs: pkg.updateNeeds || '2.1.0', setups, notes: process.argv.slice(2) }, null, 2) + '\n');
  console.log(file, (b.length / 1e6).toFixed(2) + ' MB');
})();
