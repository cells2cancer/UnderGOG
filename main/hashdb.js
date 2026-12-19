'use strict';
// The file list GOG leaves in an installed game: goggame-<id>.hashdb. A zip with one entry: three numbers (header size, 1, how many files),
// then 1056 bytes per file: the path in 1024 of them, then its MD5 as text. It lets Verify work when an installer can't be read, and without the backup.
const fsp = require('fs').promises, path = require('path'), yauzl = require('yauzl');
const bytes = file => new Promise((ok, no) => yauzl.open(file, { lazyEntries: true }, (e, z) => {
  if (e) return no(e); z.on('error', no); z.on('end', () => ok(null)); z.readEntry();
  z.on('entry', en => { if (en.uncompressedSize > 3e8) return no(new Error('too big')); z.openReadStream(en, (e2, s) => { if (e2) return no(e2); const l = []; s.on('data', d => l.push(d)); s.on('error', no); s.on('end', () => { z.close(); ok(Buffer.concat(l)); }); }); });
}));
function parse(b) {
  if (!b || b.length < 12) return []; const head = b.readUInt32LE(0), n = b.readUInt32LE(8), out = []; if (!n || head + n * 1056 !== b.length) return [];
  for (let i = 0; i < n; i++) {
    const o = head + i * 1056, end = b.indexOf(0, o), p = b.toString('utf8', o, end < 0 || end > o + 1024 ? o + 1024 : end).replace(/\\/g, '/'), h = b.toString('latin1', o + 1024, o + 1056).toLowerCase();
    if (p && /^[0-9a-f]{32}$/.test(h) && !p.split('/').includes('..')) out.push({ p, t: 'md5', h });
  }
  return out;
}
// Every list in the folder, or only the ones for these ids. Sizes come from the disk, since the list has none.
async function read(dir, ids) {
  const out = []; for (const n of await fsp.readdir(dir).catch(() => [])) { const m = /^goggame-(\d+)\.hashdb$/i.exec(n); if (m && (!ids || ids.includes(m[1]))) out.push(...parse(await bytes(path.join(dir, n)).catch(() => null))); } return out;
}
module.exports = { read, parse };
