'use strict';
// Manuals, soundtracks, videos and artwork: opens them straight out of the backup's zip files.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const yauzl = require('yauzl');
const { exists, dirSize } = require('./util');

let cache;
function init(d) { cache = d; }

const KIND = [
  ['audio', /\.(mp3|flac|ogg|oga|opus|wav|m4a|aac)$/i], ['video', /\.(mp4|m4v|webm|mkv|mov|avi|wmv|mpg|mpeg|bik)$/i],
  ['image', /\.(jpe?g|png|gif|webp|bmp|svg|ico)$/i], ['pdf', /\.pdf$/i], ['text', /\.(txt|nfo|md|diz)$/i],
  ['doc', /\.(docx?|rtf|epub|mobi|azw3|cbr|cbz|html?|chm|hlp|djvu)$/i],
];
const kindOf = n => (KIND.find(k => k[1].test(n)) || ['other'])[0];
const PLAYS = /\.(mp4|m4v|webm|mov|mkv)$/i;
const junk = n => /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$|\._)/i.test(n);
const row = (name, size, extra) => ({ name, size, kind: kindOf(name), inApp: kindOf(name) !== 'video' || PLAYS.test(name), ...extra });

const openZip = file => new Promise((res, rej) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? rej(e) : res(z))));

const lists = new Map();
async function list(file) {
  const st = await fsp.stat(file), k = `${file}|${st.size}|${st.mtimeMs}`;
  if (lists.has(k)) return lists.get(k);
  let out;
  if (!/\.zip$/i.test(file)) out = [row(path.basename(file), st.size, { whole: true })];
  else {
    const z = await openZip(file);
    out = await new Promise((res, rej) => {
      const a = [];
      z.on('entry', e => { if (!/\/$/.test(e.fileName) && !junk(e.fileName)) a.push(row(e.fileName, e.uncompressedSize)); z.readEntry(); });
      z.on('end', () => res(a)); z.on('error', rej); z.readEntry();
    }).finally(() => z.close());
    out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  }
  lists.set(k, out);
  return out;
}

const spot = (file, size) => path.join(cache, path.basename(file).replace(/[^\w.()-]+/g, '_') + '-' + size);
function dest(root, name) {
  const rel = name.split(/[\\/]+/).filter(s => s && s !== '.' && s !== '..').map(s => s.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || '_').join(path.sep);
  return path.join(root, rel);
}

// Pulls chosen files (or everything) out of a zip to a folder. Already-extracted files are reused.
async function extract(file, names, toDir, onProgress) {
  const st = await fsp.stat(file);
  const root = toDir || spot(file, st.size);
  if (!/\.zip$/i.test(file)) {
    if (!toDir) return { root: path.dirname(file), files: { [path.basename(file)]: file } };
    const d = path.join(toDir, path.basename(file));
    await fsp.mkdir(toDir, { recursive: true });
    await fsp.copyFile(file, d);
    return { root: toDir, files: { [path.basename(file)]: d } };
  }
  const want = names ? new Set(names) : null, files = {};
  const z = await openZip(file);
  let total = 0, done = 0;
  for (const e of await list(file)) if (!want || want.has(e.name)) total += e.size;
  await new Promise((res, rej) => {
    let left = want ? want.size : Infinity;
    z.on('error', rej); z.on('end', res);
    z.on('entry', e => {
      if (/\/$/.test(e.fileName) || junk(e.fileName) || (want && !want.has(e.fileName))) return z.readEntry();
      const d = dest(root, e.fileName);
      files[e.fileName] = d;
      const next = () => (--left <= 0 ? res() : z.readEntry());
      (async () => {
        const s = await fsp.stat(d).catch(() => null);
        if (s && s.size === e.uncompressedSize) { done += s.size; return next(); }
        await fsp.mkdir(path.dirname(d), { recursive: true });
        z.openReadStream(e, (err, rs) => {
          if (err) return rej(err);
          const tmp = d + '.part', ws = fs.createWriteStream(tmp);
          rs.on('data', b => { done += b.length; onProgress && onProgress(done, total); });
          rs.on('error', rej); ws.on('error', rej);
          ws.on('close', () => fsp.rename(tmp, d).then(next, rej));
          rs.pipe(ws);
        });
      })().catch(rej);
    });
    z.readEntry();
  }).finally(() => z.close());
  return { root, files };
}

// One file out of a zip, as a stream.
async function open(file, name) {
  const z = await openZip(file);
  return new Promise((res, rej) => {
    z.on('error', rej); z.on('end', () => { z.close(); rej(new Error('Not in this zip')); });
    z.on('entry', e => { if (e.fileName !== name) return z.readEntry(); z.openReadStream(e, (err, rs) => { if (err) { z.close(); return rej(err); } rs.on('close', () => z.close()); rs.on('end', () => z.close()); res(rs); }); });
    z.readEntry();
  });
}

const cacheSize = () => dirSize(cache);
async function clearCache() { await fsp.rm(cache, { recursive: true, force: true }); await fsp.mkdir(cache, { recursive: true }); }

module.exports = { init, list, extract, open, dest, spot, cacheSize, clearCache, kindOf, exists };
