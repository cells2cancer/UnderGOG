'use strict';
// Updates come from this project's page on GitHub: a short note saying what the newest version is, and the new app files.
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); } // the plain file system: here an .asar is just a file
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const HOME = 'https://raw.githubusercontent.com/cells2cancer/UnderGOG/main/updates/';
const PAGE = 'https://github.com/cells2cancer/UnderGOG';
const nums = v => String(v).split('.').map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const sha = f => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('error', no).on('end', () => ok(h.digest('hex'))); });
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

// Run before anything else, so it has to be quick and must never throw.
function pick(data, own) {
  try {
    const root = path.join(data, 'updates'), l = fs.readdirSync(root).map(f => (/^(\d+\.\d+\.\d+)\.asar$/.exec(f) || [])[1]).filter(Boolean).sort((a, b) => (newer(a, b) ? -1 : 1));
    for (const v of l) {
      const dir = path.join(root, v + '.asar'), mark = path.join(root, v + '.starting'), bad = path.join(root, v + '.bad');
      if (!newer(v, own)) { fs.rmSync(dir, { force: true }); continue; }
      if (fs.existsSync(bad)) continue;
      if (fs.existsSync(mark)) { fs.rmSync(mark, { force: true }); fs.writeFileSync(bad, '1'); continue; }
      let info; try { info = JSON.parse(fs.readFileSync(path.join(root, v + '.json'), 'utf8')); } catch { continue; }
      const b = fs.readFileSync(dir); if (crypto.createHash('sha256').update(b).digest('hex') !== info.sha256) { fs.rmSync(dir, { force: true }); continue; }
      return { version: v, dir, mark };
    }
  } catch {}
  return null;
}

// This version works, so it never counts as broken. A second start while it is already running leaves its own mark behind, and that says nothing about the update.
function settled(data) { const v = (global.__undergog || {}).version; if (v) for (const x of ['.starting', '.bad']) try { fs.rmSync(path.join(data, 'updates', v + x), { force: true }); } catch {} }

class Updates {
  // get(url) answers like fetch. onChange is told whenever there is something new to show.
  constructor({ data, version, base, get, onChange, home }) { Object.assign(this, { root: path.join(data, 'updates'), version, base, get, onChange, home: home || HOME }); this.state = { at: 'none' }; }
  view() { return this.state; }
  put(s) { this.state = s; this.onChange(s); }
  async check() {
    if (['loading', 'ready'].includes(this.state.at)) return this.state;
    const r = await this.get(this.home + 'latest.json?t=' + Date.now()); if (!r.ok) throw new Error(r.status === 404 ? 'No updates have been published yet.' : 'GitHub didn’t answer. Try again later.');
    const j = await r.json();
    if (!VERSION.test(j.version) || !/^[\w.-]+\.asar$/.test(j.file) || !/^[0-9a-f]{64}$/.test(j.sha256)) throw new Error('The update information on GitHub can’t be read.');
    this.info = j; const bad = await fsp.stat(path.join(this.root, j.version + '.bad')).catch(() => null);
    if (!newer(j.version, this.version) || bad) this.put({ at: 'none', checked: Date.now() });
    else this.put({ at: newer(j.needs || '0', this.base) ? 'setup' : 'found', version: j.version, notes: (j.notes || []).slice(0, 12).map(String), size: j.size, page: PAGE, checked: Date.now() });
    return this.state;
  }
  async fetch() {
    if (this.state.at !== 'found') return this.state;
    // What was found hours ago may have been replaced since, so ask again right before downloading.
    await this.check().catch(() => {}); if (this.state.at !== 'found') return this.state;
    const j = this.info, was = this.state, f = path.join(this.root, j.version + '.asar'), t = f + '.part';
    this.put({ ...was, at: 'loading', p: 0 });
    try {
      await fsp.mkdir(this.root, { recursive: true });
      const r = await this.get(this.home + j.file); if (!r.ok || !r.body) throw new Error('The update couldn’t be downloaded.');
      const out = await fsp.open(t, 'w'); let n = 0, told = 0;
      try { for await (const b of r.body) { n += b.length; if (n > 200e6) throw new Error('The update is too big.'); await out.write(b); if (j.size && n - told > j.size / 50) { told = n; this.put({ ...was, at: 'loading', p: Math.min(1, n / j.size) }); } } } finally { await out.close(); }
      if ((await sha(t)) !== j.sha256) throw new Error('The update didn’t arrive in one piece. Try again.');
      await fsp.writeFile(path.join(this.root, j.version + '.json'), JSON.stringify({ sha256: j.sha256 })); await fsp.rm(f, { force: true }); await fsp.rename(t, f);
      this.put({ ...was, at: 'ready' });
    } catch (e) { await fsp.rm(t, { force: true }).catch(() => {}); this.put({ ...was, at: 'found', error: e.message }); throw e; }
    return this.state;
  }
}
module.exports = { Updates, settled, pick, newer, PAGE, HOME };
