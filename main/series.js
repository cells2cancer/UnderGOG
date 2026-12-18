'use strict';
// Which games belong together. Lists come from Wikidata (the database behind Wikipedia);
// covers and "is it sold on GOG" come from GOG. Everything found is kept on disk for offline use.
const path = require('path');
const meta = require('./meta');
const { readJson, writeJson, norm, pool } = require('./util');

let file, data = null, busy = null;
async function init(dir) { file = path.join(dir, 'series.json'); data = await readJson(file, null); if (data) for (const s of data.list) for (const m of s.members) if (m.img) meta.picLink('_series', m.img); }

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const EDITION = /\b(game of the (year|century)|goty|enhanced|definitive|complete|ultimate|special|deluxe|diamond|masterpiece|legendary|anniversary|one ?click|the original saga|redux|remastered|hd remaster|hd|editions?|collection|classic|chapter)\b/g;
// "DOOM II (Classic)" and "Doom 2" should count as the same name.
const loose = t => norm(String(t || '').replace(/['’]/g, '').replace(/\((classic|\d{4})\)/gi, '')).replace(/^sid meiers /, '').replace(EDITION, ' ').replace(/\bthe\b/g, ' ').split(/\s+/).filter(Boolean).map(w => ROMAN[w] || w).join(' ');
const yearOf = r => { if (!r) return 0; const d = new Date(typeof r === 'number' && r < 1e12 ? r * 1000 : r); return isNaN(d) ? 0 : d.getUTCFullYear(); };
const slugsOf = g => [...new Set([g.slug, g.slug && g.slug.replace(/_game$/, ''), (/\/game\/(\w+)/.exec(g.store || '') || [])[1]].filter(s => s && /^\w+$/.test(s)))];
const q = s => '"' + s.replace(/["\\\n]/g, ' ') + '"';
// "FINAL FANTASY X/X-2 HD Remaster" holds two games: Final Fantasy X and Final Fantasy X-2.
function parts(t) {
  const p = plain(t).split(/\s*\/\s*|\s\+\s/).filter(Boolean); if (p.length < 2) return [];
  const head = p[0].split(' ').slice(0, -1).join(' ');
  return p.map((x, i) => (i && t.includes('/') && x.split(' ').length < 2 && head ? `${head} ${x}` : x));
}
const calm = t => t.replace(/\b[A-Z]{3,}\b/g, w => (ROMAN[w.toLowerCase()] ? w : w[0] + w.slice(1).toLowerCase()));   // DOOM -> Doom
const plain = t => String(t).replace(/[™®©]/g, '').replace(/\((classic|\d{4})\)/gi, '').replace(/\s*[-:]?\s*\b(game of the (year|century)|goty|enhanced|definitive|complete|ultimate|special|deluxe|diamond|masterpiece|legendary|anniversary|redux|remastered|hd)( remaster(ed)?)?( edition)?\b.*$/i, '').replace(/\s+classic$/i, '').trim();

async function sparql(query) {
  const j = await meta.getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query), { 'Api-User-Agent': 'UnderGOG/1.1 (personal game library)' });
  return ((j && j.results && j.results.bindings) || []).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.value])));
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function build(games) {
  const steam = g => ((meta.peek(g.key) || {}).steam || []).filter(x => /^\d+$/.test(x)).slice(0, 3);
  const ids = new Map();
  for (const c of chunk(games, 30)) {
    const a = [...new Set(c.flatMap(slugsOf))].map(s => q('game/' + s)).join(' '), b = [...new Set(c.flatMap(steam))].map(q).join(' ');
    const part = [a && `{ VALUES ?x { ${a} } ?g wdt:P2725 ?x }`, b && `{ VALUES ?x { ${b} } ?g wdt:P1733 ?x }`].filter(Boolean).join(' UNION ');
    if (!part) continue;
    for (const r of await sparql(`SELECT DISTINCT ?s ?n WHERE { ${part} ?g wdt:P179 ?s . ?s rdfs:label ?n FILTER(lang(?n) IN ("en","mul")) }`)) ids.set(r.s.split('/').pop(), r.n);
  }
  // Second and third way in, for games whose store address Wikidata doesn't know: the game's name, then GOG's name for the series.
  const add = async query => { try { for (const r of await sparql(query)) if (!ids.has(r.s.split('/').pop())) ids.set(r.s.split('/').pop(), r.n); } catch {} };
  const titles = [...new Set(games.flatMap(g => [plain(g.title), g.title.replace(/[™®©]/g, '').trim(), ...parts(g.title)]).flatMap(t => [t, calm(t)]))].filter(x => x.length > 3);
  for (const c of chunk(titles, 20)) await add(`SELECT DISTINCT ?s ?n WHERE { VALUES ?x { ${c.map(x => q(x) + '@en').join(' ')} } ?g rdfs:label ?x . ?g wdt:P179 ?s ; wdt:P31 wd:Q7889 . ?s rdfs:label ?n FILTER(lang(?n) IN ("en","mul")) }`);
  const named = [...new Set(games.map(g => (meta.peek(g.key) || {}).series).filter(Boolean).flatMap(n => [n, 'The ' + n.replace(/^the /i, '')]))];
  for (const c of chunk(named, 40)) await add(`SELECT DISTINCT ?s ?n WHERE { VALUES ?n { ${c.map(x => q(x) + '@en').join(' ')} } ?s rdfs:label ?n ; wdt:P31 ?t . VALUES ?t { wd:Q7058673 wd:Q196600 } }`);
  const list = [];
  for (const c of chunk([...ids.keys()], 6)) {
    const rows = await sparql(`SELECT ?s ?g (SAMPLE(?l) AS ?n) (MIN(YEAR(?d)) AS ?y) (GROUP_CONCAT(DISTINCT ?gog;separator="|") AS ?gogs) (GROUP_CONCAT(DISTINCT ?st;separator="|") AS ?steams) (GROUP_CONCAT(DISTINCT ?tl;separator="|") AS ?types) (GROUP_CONCAT(DISTINCT ?pl;separator="|") AS ?plats) WHERE { VALUES ?s { ${c.map(i => 'wd:' + i).join(' ')} } ?g wdt:P179 ?s ; wdt:P31 ?t ; rdfs:label ?l FILTER(lang(?l) IN ("en","mul")) OPTIONAL{?t rdfs:label ?tl FILTER(lang(?tl)="en")} OPTIONAL{?g wdt:P577 ?d} OPTIONAL{?g wdt:P2725 ?gog} OPTIONAL{?g wdt:P1733 ?st} OPTIONAL{?g wdt:P400 ?p . ?p rdfs:label ?pl FILTER(lang(?pl)="en")} } GROUP BY ?s ?g`);
    for (const id of c) {
      const members = rows.filter(r => r.s.endsWith('/' + id)).map(r => ({
        title: r.n, year: Number(r.y) || 0, slugs: (r.gogs || '').split('|').filter(Boolean).map(x => x.replace(/^game\//, '')), steam: (r.steams || '').split('|').filter(Boolean), types: r.types || '',
        pc: /windows|dos|mac|linux|amiga|commodore|apple ii/i.test(r.plats || ''),
      })).filter(m => /video game/i.test(m.types));
      // Add-ons, mods, cancelled projects and the like aren't games of their own. They still count if you have them.
      for (const m of members) { m.side = /expansion|downloadable|\bmod\b|cancelled|project|non-existent|edition|compilation|literary|comic/i.test(m.types); delete m.types; }
      const one = new Map();                         // the same title and year listed twice (one entry per console, say) becomes one
      for (const m of members) { const k = loose(m.title) + m.year, o = one.get(k); if (!o) one.set(k, m); else { o.slugs.push(...m.slugs); o.steam.push(...m.steam); o.pc = o.pc || m.pc; o.side = o.side && m.side; } }
      const uniq = [...one.values()];
      if (uniq.filter(m => !m.side).length > 1) list.push({ id, name: ids.get(id), members: uniq });
    }
  }
  return list;
}

// Pairs a series entry with a game in the library: exact store address, then Steam number, then name.
function pair(s, games) {
  const used = new Map(), got = new Map(); got.off = new Map();   // off: how many years apart a name-only match is
  const take = (m, g, off = 0) => { got.set(m, g); got.off.set(m, off); used.set(g.key, (used.get(g.key) || 0) + 1); };
  const info = games.map(g => ({ g, slugs: slugsOf(g), steam: (meta.peek(g.key) || {}).steam || [], names: [loose(g.title), ...parts(g.title).map(loose)], y: yearOf((meta.peek(g.key) || {}).release || g.release) }));
  for (const m of s.members) { const i = info.find(i => m.slugs.some(x => i.slugs.includes(x))); if (i) take(m, i.g); }
  for (const m of s.members) if (!got.has(m)) { const i = info.find(i => !used.has(i.g.key) && m.steam.some(x => i.steam.includes(x))); if (i) take(m, i.g); }
  for (const i of info) {
    const multi = i.names.length > 1; if (used.has(i.g.key) && !multi) continue;
    for (const n of new Set(i.names)) { const c = s.members.filter(m => !got.has(m) && n && loose(m.title) === n).sort((a, b) => Math.abs(a.year - i.y) - Math.abs(b.year - i.y))[0]; if (c && (multi || !i.y || !c.year || Math.abs(c.year - i.y) <= 25)) take(c, i.g, i.y && c.year ? Math.abs(c.year - i.y) : 3); }
  }
  // "Ultima 1" is "Ultima I: The First Age of Darkness" when only one entry starts that way.
  for (const i of info) { const n = i.names[0]; if (used.has(i.g.key) || n.length < 4) continue; const c = s.members.filter(m => !got.has(m) && !m.side && loose(m.title).startsWith(n + ' ')); if (c.length === 1 && n !== loose(s.name)) take(c[0], i.g, i.y && c[0].year ? Math.abs(c[0].year - i.y) : 3); }
  return got;
}

async function extras(s, games) {                 // covers and store links for the ones not owned
  const got = pair(s, games);
  await pool(s.members.filter(m => !got.has(m) && !m.side && m.img === undefined), 3, async m => {
    const c = await meta.getJson('https://catalog.gog.com/v1/catalog?limit=10&locale=en-US&countryCode=US&currencyCode=USD&productType=in:game,pack&query=like:' + encodeURIComponent(m.title));
    const L = loose(m.title), hit = ((c && c.products) || []).find(p => m.slugs.includes(p.slug)) || ((c && c.products) || []).find(p => loose(p.title) === L && (!m.year || !p.releaseDate || Math.abs(parseInt(p.releaseDate) - m.year) <= 3));
    m.store = hit ? hit.storeLink || null : null;
    let img = null;
    for (const [pl, id] of [...(hit ? [['gog', hit.id]] : []), ...m.steam.slice(0, 2).map(x => ['steam', x])]) {
      const g = await meta.getJson(`https://gamesdb.gog.com/platforms/${pl}/external_releases/${id}`), u = g && g.game && g.game.vertical_cover && g.game.vertical_cover.url_format;
      if (u) { img = u.replace('{formatter}', '_glx_vertical_cover').replace('{ext}', 'jpg'); break; }
    }
    m.img = img || (hit && hit.coverVertical) || null;
    if (m.img) { meta.picLink('_series', m.img); await meta.savePicture('_series', m.img).catch(() => {}); }
  });
}

async function update(games, onChange) {
  if (busy) return busy;
  busy = (async () => {
    const real = games.filter(g => g.title && !g.regId && g.backedUp), keys = real.map(g => g.key).sort().join('|');
    const stale = !data || data.v !== 1 || data.keys !== keys || Date.now() - data.at > 30 * 864e5;
    if (stale) {
      const list = await build(real), old = new Map(((data && data.list) || []).flatMap(s => s.members.filter(m => m.img !== undefined).map(m => [s.id + m.title + m.year, m])));
      for (const s of list) for (const m of s.members) { const o = old.get(s.id + m.title + m.year); if (o) { m.img = o.img; m.store = o.store; } }
      if (!list.length && data && data.list.length) { data.keys = keys; data.at = Date.now(); await writeJson(file, data); return; }
      data = { v: 1, at: Date.now(), keys, list }; await writeJson(file, data); onChange();
    }
    let n = 0;
    for (const s of data.list) { const b = s.members.filter(m => m.img === undefined).length; if (b) { await extras(s, real); if (++n % 4 === 0) { await writeJson(file, data); onChange(); } } }
    for (const s of data.list) for (const m of s.members) if (m.img) await meta.savePicture('_series', m.img).catch(() => {});
    if (n) { await writeJson(file, data); onChange(); }
  })().catch(() => {}).finally(() => { busy = null; });
  return busy;
}

// Worked out fresh from the library each time, so a game you buy flips from missing to yours by itself.
let memo = null;
function index(games) {
  if (memo && memo.games === games && Date.now() - memo.t < 400) return memo;
  const sig = games.map(g => g.key + (g.backedUp ? 1 : 0)).join('|') + (data ? data.at : 0) + (data ? data.list.reduce((n, s) => n + s.members.filter(m => m.img !== undefined).length, 0) : 0) + games.filter(g => (meta.peek(g.key) || {}).series).length;
  if (memo && memo.sig === sig) { memo.t = Date.now(); memo.games = games; return memo; }
  const own = games.filter(g => g.backedUp || g.regId), by = new Map(), all = [];
  const join = (g, s) => { const l = by.get(g.key) || []; if (!l.includes(s)) l.push(s); by.set(g.key, l); };
  const pairs = ((data && data.list) || []).map(s => [s, pair(s, own)]), best = new Map();
  for (const [, got] of pairs) for (const [m, g] of got) best.set(g.key, Math.min(best.get(g.key) ?? 99, got.off.get(m)));
  for (const [s, got] of pairs) {
    for (const [m, g] of [...got]) if (got.off.get(m) > best.get(g.key) + 4) got.delete(m);   // same name, different game
    const rows = [], seen = new Set();
    for (const m of s.members) { const g = got.get(m); if (g) { if (!seen.has(g.key)) { seen.add(g.key); rows.push({ key: g.key, year: m.year || yearOf(g.release) }); } } else if (!m.side && m.year) rows.push({ title: m.title, year: m.year, pc: m.pc, store: m.store || null, img: m.img || null }); }
    const n = loose(s.name);
    for (const g of own) if (!seen.has(g.key) && n && (loose((meta.peek(g.key) || {}).series) === n || (n.length > 3 && loose(g.title).startsWith(n + ' ')))) { seen.add(g.key); rows.push({ key: g.key, year: yearOf((meta.peek(g.key) || {}).release || g.release) }); }
    if (!seen.size || rows.length < 2) continue;
    const o = { name: s.name, rows: rows.sort((a, b) => a.year - b.year) }; all.push(o); own.filter(g => seen.has(g.key)).forEach(g => join(g, o));
  }
  // GOG's own grouping fills in for series Wikidata doesn't know.
  const left = {}; for (const g of own) { const n = (meta.peek(g.key) || {}).series; if (n && !by.has(g.key)) (left[n] = left[n] || []).push(g); }
  for (const [name, l] of Object.entries(left)) if (l.length > 1) { const o = { name, rows: l.map(g => ({ key: g.key, year: yearOf((meta.peek(g.key) || {}).release || g.release) })).sort((a, b) => a.year - b.year) }; all.push(o); l.forEach(g => join(g, o)); }
  return (memo = { sig, by, all, games, t: Date.now() });
}
const of = (g, games) => (index(games).by.get(g.key) || []).slice().sort((a, b) => b.rows.length - a.rows.length).slice(0, 2);

const raw = () => data, stamp = () => (data ? [data.at, data.list.reduce((n, s) => n + s.members.filter(m => m.img !== undefined).length, 0)] : null);
async function adopt(d) { if (!d || !Array.isArray(d.list)) return; data = d; memo = null; for (const s of d.list) for (const m of s.members) if (m.img) meta.picLink('_series', m.img); await writeJson(file, d); }
module.exports = { raw, stamp, adopt, init, update, of, loose, plain, pair };
