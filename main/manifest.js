'use strict';
// Reads gogrepoc's gog-manifest.dat. It is a Python data literal, so this is a
// small parser for exactly that. Nothing in the file is ever executed.

function parsePy(s) {
  let i = s.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = m => { throw new Error(`manifest: ${m} at ${i}`); };
  function ws() {
    for (;;) {
      const c = s[i];
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\\') i++;
      else if (c === '#') { while (i < s.length && s[i] !== '\n') i++; } else return;
    }
  }
  const strStart = () => { const m = /^[rRbBuU]{0,2}['"]/.exec(s.substr(i, 3)); return m && m[0]; };
  function str1(prefix) {
    const raw = /r/i.test(prefix);
    i += prefix.length - 1;
    const q = s[i];
    const triple = s.substr(i, 3) === q + q + q;
    i += triple ? 3 : 1;
    let out = '', from = i;
    for (;;) {
      if (i >= s.length) fail('unterminated string');
      const c = s[i];
      if (c === q && (!triple || s.substr(i, 3) === q + q + q)) { out += s.slice(from, i); i += triple ? 3 : 1; return out; }
      if (c === '\\' && !raw) {
        out += s.slice(from, i);
        const e = s[i + 1]; i += 2;
        const hex = n => { const v = parseInt(s.substr(i, n), 16); i += n; return String.fromCodePoint(v); };
        if (e === 'n') out += '\n'; else if (e === 't') out += '\t'; else if (e === 'r') out += '\r';
        else if (e === 'x') out += hex(2); else if (e === 'u') out += hex(4); else if (e === 'U') out += hex(8);
        else if (e === '\n') { /* line continuation */ }
        else if (e >= '0' && e <= '7') { i--; const m = /^[0-7]{1,3}/.exec(s.substr(i, 3))[0]; i += m.length; out += String.fromCharCode(parseInt(m, 8)); }
        else if (e === 'a') out += '\x07'; else if (e === 'b') out += '\b'; else if (e === 'f') out += '\f'; else if (e === 'v') out += '\v';
        else if (e === '\\' || e === "'" || e === '"') out += e;
        else out += '\\' + e;
        from = i;
      } else i++;
    }
  }
  function string() {
    let out = '', p;
    while ((p = strStart())) { out += str1(p); ws(); }   // adjacent strings join, as in Python
    return out;
  }
  function seq(close) {
    const a = [];
    let commas = 0;
    for (;;) {
      ws();
      if (s[i] === close) { i++; return { a, commas }; }
      a.push(val()); ws();
      if (s[i] === ',') { i++; commas++; } else if (s[i] !== close) fail(`expected , or ${close}`);
    }
  }
  function val() {
    ws();
    const c = s[i];
    if (strStart()) return string();
    if (c === '[') { i++; return seq(']').a; }
    if (c === '(') { i++; const r = seq(')'); return r.a.length === 1 && !r.commas ? r.a[0] : r.a; }
    if (c === '{') {
      i++;
      const o = {};
      for (;;) {
        ws();
        if (s[i] === '}') { i++; return o; }
        const k = val(); ws();
        if (s[i] === ':') { i++; const v = val(); Object.defineProperty(o, String(k), { value: v, enumerable: true, writable: true, configurable: true }); } else o[String(k)] = true;
        ws();
        if (s[i] === ',') i++; else if (s[i] !== '}') fail('expected , or }');
      }
    }
    let m = /^[-+]?(?:\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)L?/.exec(s.substr(i, 40));
    if (m) { i += m[0].length; return Number(m[0].replace('L', '')); }
    m = /^[A-Za-z_][\w.]*/.exec(s.substr(i, 80));
    if (!m) fail(`unexpected ${JSON.stringify(c)}`);
    i += m[0].length;
    if (m[0] === 'True') return true;
    if (m[0] === 'False') return false;
    if (m[0] === 'None') return null;
    ws();
    if (s[i] === '(') {                     // AttrDict(**{...}) from older versions
      i++; ws();
      while (s[i] === '*') i++;
      const r = seq(')');
      return r.a[0] ?? null;
    }
    return m[0];
  }
  return val();
}

const lower = s => String(s || '').toLowerCase();

function fileRow(d) {
  return {
    file: d.name || d.provisional_name || null, desc: d.desc || '', size: d.size || null, md5: d.md5 || null,
    version: d.version || null, lang: d.lang || '', os: d.os_type || '', type: d.type || (d.gog_data && d.gog_data.type) || null,
  };
}

function loadManifest(text) {
  const list = parsePy(text);
  const games = [];
  for (const g of Array.isArray(list) ? list : []) {
    if (!g || !g.id || !(g.folder_name || g.title)) continue;
    const seen = new Set(), files = [], others = [];
    for (const part of ['downloads', 'sharedDownloads', 'galaxyDownloads']) {
      for (const d of g[part] || []) {
        const r = fileRow(d);
        const win = !r.os || r.os === 'windows', k = lower(r.file || r.desc);
        if (seen.has(k)) continue;
        seen.add(k); (win ? files : others).push(r);
      }
    }
    const title = g.long_title || g._long_title_mirror || g.title;
    games.push({
      id: String(g.id), folder: g.folder_name || g.title, slug: g.title, title,
      genre: g.genre || (typeof g.category === 'string' ? g.category : ''), image: g.image_url || null, bg: g.bg_url || null,
      store: g.store_url || null, forum: g.forum_url || null, rating: g.rating || 0, release: g.release_timestamp || null,
      changelog: g.changelog || '', messages: g.gog_messages || [],
      serials: g.serials && Object.keys(g.serials).length ? g.serials : (g.serial ? { [title]: g.serial } : {}),
      dlcTitles: (g.used_titles || []).slice(1),
      files, others, extras: (g.extras || []).map(fileRow),
    });
  }
  return games;
}

// Fallback: the !info.txt gogrepoc leaves in every game folder.
function parseInfo(text) {
  const t = text.replace(/\r\n?/g, '\n');
  const get = k => { const m = new RegExp('^' + k + '\\.*\\s+(.+)$', 'm').exec(t); return m ? m[1].trim() : null; };
  const title = (/^-- (.+) --$/m.exec(t) || [])[1];
  if (!title) return null;
  const items = [];
  const re = /^\s+\[([^\]\n]+)\] -- (.*)$(?:\n\s+version: (.*)$)?/gm;
  const extrasAt = t.search(/^extras\.+:/m), logAt = t.search(/^changelog\.+:/m);
  const body = logAt >= 0 ? t.slice(0, logAt) : t;
  for (let m; (m = re.exec(body));) items.push({ file: m[1], desc: m[2], version: m[3] || null, extra: extrasAt >= 0 && m.index > extrasAt, size: null, md5: null, lang: '', os: '', type: null });
  return {
    id: get('game id'), title, slug: get('title'), genre: get('genre') || '', store: (get('url') || '').replace(/^https?:\/\/www\.gog\.com/, '') || null,
    files: items.filter(x => !x.extra), extras: items.filter(x => x.extra), changelogText: logAt >= 0 ? t.slice(logAt).replace(/^.*\n/, '').trim() : '',
    serials: {}, dlcTitles: [], rating: 0, messages: [],
  };
}

module.exports = { parsePy, loadManifest, parseInfo };
