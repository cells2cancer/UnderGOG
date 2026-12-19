'use strict';
// A guide for every game, kept on this computer as one .html file per game that works with no internet.
// Our own writing comes with the app. The rest is gathered once from wikis that allow it, with credit, and then kept.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const H = require('./htmltree'), meta = require('./meta'), page = require('./guidepage');
const { readJson, writeJson, exists, sleep, pool, norm } = require('./util');

const V = 1, UA = 'UnderGOG/2 (personal offline game library; https://github.com/cells2cancer/UnderGOG)';
const OWN = path.join(__dirname, 'guides');
const SITES = {
  pc: { api: 'https://www.pcgamingwiki.com/w/api.php', page: 'https://www.pcgamingwiki.com/wiki/', name: 'PCGamingWiki', lic: 'CC BY-NC-SA 3.0', licUrl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/', gap: 1200 },
  wp: { api: 'https://en.wikipedia.org/w/api.php', page: 'https://en.wikipedia.org/wiki/', name: 'Wikipedia', lic: 'CC BY-SA 4.0', licUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', gap: 700 },
  sw: { api: 'https://strategywiki.org/w/api.php', page: 'https://strategywiki.org/wiki/', name: 'StrategyWiki', lic: 'CC BY-SA 4.0', licUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', gap: 900 },
};
const PIC_HOST = /^(cdn\.wikimg\.net|(upload|thumb)\.wikimedia\.org|(images|thumbnails)\.pcgamingwiki\.com)$/;
const MAX_PIC = 8e6, MAX_ALL = 90e6;

let dir, net, tell = () => {}, whereIs = () => null, log = {}, map = null, busy = false, again = false, now = null, stop = false, trouble = {};
const work = key => path.join(dir, 'guides', encodeURIComponent(key).replace(/\*/g, '_') + '.json');
const file = key => path.join(meta.slot(key), 'guide.html');

async function init(d, fetcher, onChange, installed) {
  dir = d; net = fetcher; tell = onChange || tell; whereIs = installed || whereIs; log = await readJson(path.join(dir, 'guides.json'), {});
}
const saveLog = () => writeJson(path.join(dir, 'guides.json'), log).catch(() => {});

function lookup() {
  if (map) return map; map = new Map();
  for (const l of fs.readFileSync(path.join(OWN, 'map.txt'), 'utf8').split(/\r?\n/)) { if (!l || l[0] === '#') continue; const [k, wp, pc, sw, zim] = l.split('|').map(x => x.trim()); map.set(k, { wp: list(wp), pc: list(pc), sw: list(sw), zim: zim || null }); }
  return map;
}
const list = s => (s ? s.split(',').map(x => x.trim()).filter(Boolean) : []);
// Our own writing: one file for a long guide, or a part of one of the shared files, where "# name" starts each game's part.
let packs = null;
function own(key) {
  if (!packs) { packs = new Map(); for (const f of fs.readdirSync(path.join(OWN, 'own')).sort()) { const t = fs.readFileSync(path.join(OWN, 'own', f), 'utf8'); if (!/^# /.test(t)) { packs.set(f.replace(/\.md$/, ''), t); continue; } for (const p of t.split(/^# /m).slice(1)) { const i = p.indexOf('\n'); for (const k of p.slice(0, i).split(',')) packs.set(k.trim(), (packs.get(k.trim()) || '') + p.slice(i + 1)); } } }
  return packs.get(key) || '';
}
const shared = n => fs.readFileSync(path.join(OWN, n + '.md'), 'utf8');

// ---- asking the wikis, politely: one question at a time for each, with a pause between ----
const line = {};
const last = {};
function ask(site, params) {
  const s = SITES[site];
  const run = async () => {
    for (let i = 0; ; i++) {
      if (stop) throw Object.assign(new Error('stopped'), { quiet: true });
      const wait = s.gap - (Date.now() - (last[site] || 0)); if (wait > 0) await sleep(wait);
      const c = new AbortController(), t = setTimeout(() => c.abort(), 90000); let r = null, j = null;
      try {
        r = await net(`${s.api}?${new URLSearchParams({ format: 'json', formatversion: 2, ...params })}`, { signal: c.signal, headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } });
        if (r.ok) j = await r.json();
      } catch (e) { if (i >= 2) throw e; } finally { clearTimeout(t); last[site] = Date.now(); }
      const slow = j && j.error && /ratelimit|maxlag|readonly/.test(j.error.code || ''); if (j && !slow) return j;
      if (r && r.status !== 429 && r.status < 500) throw Object.assign(new Error(`${s.name} said no (${r.status}).`), { status: r.status });
      if (i >= 3) throw new Error(`${s.name} isn’t answering.`);
      await sleep(Math.min(120, Number(r && r.headers.get('retry-after')) || 5 * 2 ** i) * 1000);
    }
  };
  const p = (line[site] || Promise.resolve()).then(run, run); line[site] = p.catch(() => {}); return p;
}
const getPage = async (site, title) => { const j = await ask(site, { action: 'parse', redirects: 1, disableeditsection: 1, disabletoc: 1, prop: 'text', page: title }); return j.parse ? { title: j.parse.title, text: j.parse.text } : null; };

// For games that aren't in our own list, such as ones bought later.
async function resolve(g) {
  const t = g.title.replace(/[™®©]/g, '').replace(/\s*[-:–]?\s*\b(game of the year|goty|complete|ultimate|deluxe|definitive|gold|special)\b( edition)?.*$/i, '').trim(), out = { wp: [], pc: [], sw: [], zim: null };
  if (g.id) try { const r = await net('https://www.pcgamingwiki.com/api/gog.php?page=' + encodeURIComponent(g.id), { headers: { 'User-Agent': UA } }); const m = /\/wiki\/([^?#]+)/.exec(r.url || ''); if (r.ok && m) out.pc = [decodeURIComponent(m[1]).replace(/_/g, ' ')]; } catch {}
  const j = await ask('wp', { action: 'query', redirects: 1, prop: 'pageprops', ppprop: 'wikibase-shortdesc', titles: [t, `${t} (video game)`].join('|') }).catch(() => null);
  const hit = ((j && j.query && j.query.pages) || []).filter(p => !p.missing && /video game/i.test((p.pageprops || {})['wikibase-shortdesc'] || ''))[0]; if (hit) out.wp = [hit.title];
  const s = await ask('sw', { action: 'query', redirects: 1, titles: t }).catch(() => null), sp = s && s.query && s.query.pages[0]; if (sp && !sp.missing && !sp.ns && norm(sp.title) === norm(t)) out.sw = [sp.title];
  return out;
}

// ---- turning wiki pages into guide sections ----
const slug = t => String(t).replace(/ /g, '_').replace(/[^\w/().-]/g, '');
const pid = u => crypto.createHash('sha1').update(u).digest('hex').slice(0, 16);
function pic(pics) {
  return (src, w, h, alt) => {
    if (!src) return ''; let u; try { u = new URL(src.startsWith('//') ? 'https:' + src : src); } catch { return ''; }
    if (u.protocol !== 'https:' || !PIC_HOST.test(u.hostname)) return '';
    for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k);
    const id = pid(u.href); pics[id] = u.href;
    return `<img data-p="${id}"${w ? ` width="${w}"` : ''}${alt ? ` alt="${H.esc(alt)}"` : ' alt=""'}>`;
  };
}
// Addresses of other sites stay, as plain links that open in the browser. Links within a wiki only stay when that page is in the guide.
const linker = inside => href => { if (href[0] === '#') return null; if (/^(https?:)?\/\//.test(href)) { const u = href.startsWith('//') ? 'https:' + href : href; return /action=edit|pcgamingwiki\.com\/wiki|strategywiki\.org/.test(u) ? null : u; } return inside ? inside(href) : null; };

async function fromPc(title) {
  const p = await getPage('pc', title); if (!p) return null;
  const pics = {}, secs = [];
  for (const s of H.sections(H.parse(p.text))) {
    if (!s.title || /^(availability|monetization|notes|references|localizations)$/i.test(s.title)) continue;
    const html = H.clean({ c: s.nodes }, { pre: 'pc-', shift: 1, img: pic(pics), link: linker() }).trim();
    if (html.replace(/<[^>]+>/g, '').trim().length > 12) secs.push({ t: s.title, html });
  }
  return { title: p.title, secs, pics };
}
async function fromWp(title) {
  const p = await getPage('wp', title); if (!p) return null;
  const pics = {}, secs = [];
  for (const s of H.sections(H.parse(p.text))) {
    if (/^(references|external links|see also|notes|further reading|footnotes|bibliography|citations|sources|notes and references)$/i.test(s.title)) continue;
    const html = H.clean({ c: s.nodes }, { pre: 'wp-', shift: 1, img: pic(pics), link: linker(() => null) }).trim();
    if (html.replace(/<[^>]+>/g, '').trim().length > 40) secs.push({ t: s.title, html });
  }
  return { title: p.title, secs, pics };
}
// Every page of a StrategyWiki guide, in the order its own contents page gives.
async function fromSw(root, have, keep) {
  const rq = await ask('sw', { action: 'query', redirects: 1, titles: root }), rp = rq.query && rq.query.pages && rq.query.pages[0]; if (!rp || rp.missing || rp.ns) return { title: root, pages: [], done: true };   // a category is a list of games, not a guide
  root = rp.title;
  const names = []; let more = {};
  for (let i = 0; i < 6; i++) { const j = await ask('sw', { action: 'query', list: 'allpages', apprefix: root + '/', aplimit: 500, apfilterredir: 'nonredirects', ...more }); if (!j.query) throw new Error('StrategyWiki isn’t answering.'); names.push(...j.query.allpages.map(p => p.title)); if (!j.continue) break; more = { apcontinue: j.continue.apcontinue }; }
  const toc = names.find(n => /\/Table of Contents$/i.test(n)), all = names.filter(n => n !== toc && !/\/(Table of Contents|Gallery\/.*|Header.*|Footer.*|Translations?)$/i.test(n)), label = {};
  let order = [];
  if (toc) {
    const t = await getPage('sw', toc);
    if (t) for (const a of H.find(H.parse(t.text), n => n.t === 'a' && /^\/wiki\//.test(n.a.href || ''))) { const n = decodeURIComponent(a.a.href.slice(6).split('#')[0]).replace(/_/g, ' '), x = H.textOf(a).trim(); if (all.includes(n) && !order.includes(n)) { order.push(n); if (x) label[n] = x; } }
  }
  order = [root, ...order, ...all.filter(n => !order.includes(n))].slice(0, 600);
  const in_ = new Set(order), pages = [], out = { title: root, pages };
  const link = linker(h => { if (!h.startsWith('/wiki/')) return null; let [n] = h.slice(6).split('#'); try { n = decodeURIComponent(n).replace(/_/g, ' '); } catch { return null; } return in_.has(n) ? '#sw-' + slug(n) : null; });
  for (const [i, n] of order.entries()) {
    const was = have && have.pages && have.pages.find(p => p.n === n);
    if (was) { pages.push(was); continue; }
    now && (now.step = `page ${i + 1} of ${order.length}`); tell();
    const p = await getPage('sw', n).catch(e => { if (e.quiet || !e.status) throw e; return null; }); if (!p) continue;
    const pics = {}, html = H.clean(H.parse(p.text), { pre: `sw-${slug(n)}-`, shift: 1, img: pic(pics), link }).trim();
    if (html.replace(/<(?!img)[^>]+>/g, '').trim().length > 20) pages.push({ n, t: label[n] || (n === root ? 'Overview' : n.slice(root.length + 1)), html, pics });
    if (pages.length % 10 === 0) await keep(out);
  }
  out.done = true; return out;
}

// ---- pictures ----
const KIND = b => (b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b.length > 8 && b.readUInt32BE(0) === 0x89504e47 ? 'png' : b.slice(0, 3).toString() === 'GIF' ? 'gif' : b.slice(8, 12).toString() === 'WEBP' ? 'webp' : /^\s*(<\?xml|<svg|<!--)/.test(b.slice(0, 200).toString()) && /<svg/.test(b.slice(0, 4000).toString()) ? 'svg+xml' : null);
async function savedPics(key) {
  const out = new Map(); let t; try { t = await fsp.readFile(file(key), 'utf8'); } catch { return out; }
  for (const m of t.matchAll(/data-p="([0-9a-f]{16})" src="(data:image\/[^"]+)"/g)) out.set(m[1], m[2]);
  return out;
}
async function getPics(want, got) {
  const todo = Object.entries(want).filter(([id]) => !got.has(id)); let bytes = [...got.values()].reduce((n, s) => n + s.length * 0.75, 0), miss = 0, bad = 0;
  await pool(todo, 4, async ([id, url]) => {
    if (bytes > MAX_ALL || bad > 12 || stop) { miss++; return; }
    const c = new AbortController(), t = setTimeout(() => c.abort(), 60000);
    try {
      const r = await net(url, { signal: c.signal, headers: { 'User-Agent': UA } });
      if (r.status === 429 || r.status >= 500) { miss++; bad++; await sleep(4000); return; } if (!r.ok) return;
      const b = Buffer.from(await r.arrayBuffer()), k = KIND(b); if (!k || b.length > MAX_PIC) return;
      bytes += b.length; bad = 0; got.set(id, `data:image/${k};base64,${b.toString('base64')}`);
    } catch { miss++; bad++; } finally { clearTimeout(t); }
  });
  return miss;
}
async function localPic(f) { try { const b = await fsp.readFile(f), k = KIND(b); return k ? `data:image/${k};base64,${b.toString('base64')}` : null; } catch { return null; } }

// ---- writing the file ----
const isDs = g => String(g.id) === '1207659210' || g.key === 'dont_starve';
async function write(g, data, pics) {
  const m = meta.peek(g.key) || {}, art = m.art || {}, at = n => (art[n] ? localPic(path.join(meta.slot(g.key), path.basename(art[n]))) : null), shots = [];
  for (let i = 0; i < Math.min(30, (m.screens || []).length); i++) { const f = await meta.screenshot(g.key, i, true).catch(() => null), u = f && (await localPic(f)); if (u) shots.push(u); }
  const at0 = isDs(g) ? whereIs(g) : null, special = isDs(g) ? await require('./guides/dont-starve')(at0, path.join(dir, 'guides', 'dont_starve-pictures.json')).catch(() => null) : null;
  const html = page.make({ g, m, data, pics, shots, special, own: own(g.key), fixes: shared('fixes'), install: shared('install'), hero: await at('hero'), cover: await at('cover'), zim: (lookup().get(g.key) || {}).zim, sites: SITES, slug });
  const f = file(g.key), tmp = f + '.tmp'; await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(tmp, html); await fsp.rename(tmp, f);
  return Buffer.byteLength(html);
}

// stage 0: what's already on this computer. 1: fixes, settings and an overview. 2: the full walkthrough.
async function make(g, stage) {
  const key = g.key, was = log[key] || {}, f = work(key), data = (await readJson(f, null)) || { v: V, src: {} };
  const keep = () => writeJson(f, data); let err = null; now = { key, title: g.title, stage }; tell();
  try {
    const src = data.map || (data.map = stage ? lookup().get(key) || (await resolve(g)) : null) || { wp: [], pc: [], sw: [] }; if (!stage) delete data.map;
    if (stage >= 1) {
      for (const s of ['pc', 'wp']) if (!data[s]) try { const l = []; for (const t of src[s]) { const p = await (s === 'pc' ? fromPc : fromWp)(t); if (p) l.push(p); } data[s] = l; } catch (e) { err = e; }
      await keep();
    }
    if (stage >= 2 && !(data.sw && data.sw.done)) try {
      const l = (data.sw && data.sw.l) || [];
      for (const [i, t] of src.sw.entries()) { if (l[i] && l[i].done) continue; l[i] = await fromSw(t, l[i], async part => { l[i] = part; data.sw = { l }; await keep(); }); data.sw = { l }; await keep(); }
      data.sw = { l, done: true }; await keep();
    } catch (e) { err = e; }
    const want = {}; for (const p of [...(data.pc || []), ...(data.wp || []), ...((data.sw && data.sw.l) || []).flatMap(x => (x ? x.pages : []))]) Object.assign(want, p.pics);
    const pics = await savedPics(key); now.step = 'pictures'; tell();
    const miss = stage ? await getPics(want, pics) : 0;
    const size = await write(g, data, pics);
    log[key] = { v: V, app: own(key).length, at: Date.now(), size, local: isDs(g) && !!whereIs(g) ? 1 : 0, stage: err ? Math.max(was.stage || 0, 0) : stage, miss, pages: ((data.sw && data.sw.l) || []).reduce((n, x) => n + (x ? x.pages.length : 0), 0) };
    if (err) log[key].tried = Date.now();
    await saveLog();
  } finally { now = null; tell(); }
  if (err && !err.quiet) throw err;
}

// Our own text changed, or the game was installed since: put the file together again from what's already saved. No internet needed.
async function rewrite(g, stage) { const data = await readJson(work(g.key), null); if (!data) return make(g, 0); const size = await write(g, data, await savedPics(g.key)); log[g.key] = { ...log[g.key], v: V, app: own(g.key).length, at: Date.now(), size, stage, local: isDs(g) && !!whereIs(g) ? 1 : 0 }; await saveLog(); tell(); }
const row = key => log[key] || null;
async function ensure(g) { if (!(await exists(file(g.key)))) await make(g, 0); return file(g.key); }

// Goes through the whole library. Everyone gets the basics first, then fixes, then walkthroughs. Picks up where it left off.
async function run(games) {
  if (busy) { again = games; return; } busy = true; stop = false;
  try {
    const list = games.filter(g => !g.regId);
    for (const stage of [0, 1, 2]) {
      let fails = 0;
      for (const g of list) {
        if (stop || fails >= 5) break;
        const r = log[g.key], old = r && (r.v !== V || r.app !== own(g.key).length || (isDs(g) && !r.local && !!whereIs(g))), there = await exists(file(g.key));
        if (there && r && !old && (r.stage >= stage) && !(stage === 2 && r.miss && Date.now() - r.at > 864e5)) continue;
        if (stage && r && r.tried && Date.now() - r.tried < 3600e3) continue;
        try { if (old && there && r.stage > stage) { await rewrite(g, r.stage); continue; } await make(g, stage); fails = 0; delete trouble[g.key]; } catch (e) { if (e.quiet) break; trouble[g.key] = e.message; fails++; }
      }
    }
  } finally { busy = false; now = null; tell(); }
  if (again) { const l = again; again = false; return run(l); }
}
async function refresh(g) {
  const f = work(g.key), was = await readJson(f, null), then = log[g.key]; await fsp.rm(f, { force: true }); stop = false;
  try { await make(g, 1); await make(g, 2); } catch (e) { if (was) { await writeJson(f, was); log[g.key] = then; await saveLog(); await rewrite(g, (then && then.stage) || 1).catch(() => {}); } throw e; }   // no internet after all: keep the one we had
}
const again_ = () => { for (const r of Object.values(log)) delete r.tried; };
const halt = () => { stop = true; };
const status = games => { const l = games.filter(g => !g.regId && g.backedUp !== false); return { total: l.length, ready: l.filter(g => (log[g.key] || {}).stage >= 2).length, busy, left: l.filter(g => !((log[g.key] || {}).stage >= 2)).slice(0, 6).map(g => ({ title: g.title, why: trouble[g.key] || null })), now: now && { title: now.title, step: now.step || '' }, size: l.reduce((n, g) => n + ((log[g.key] || {}).size || 0), 0) }; };
const stamp = () => Object.values(log).reduce((n, r) => Math.max(n, r.at), 0);
const special = g => isDs(g) && !!whereIs(g);
module.exports = { special, init, retry: again_, rewrite, run, make, ensure, refresh, halt, status, row, file, stamp, lookup, SITES, _: { fromPc, fromWp, fromSw } };
