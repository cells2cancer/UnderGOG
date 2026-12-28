'use strict';
// A guide for every game, kept on this computer as one .html file per game that works with no internet.
// Our own writing comes with the app. The rest is gathered once from wikis that allow it, with credit, and then kept.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const H = require('./htmltree'), meta = require('./meta'), page = require('./guidepage'), walk = require('./walk');
const { readJson, writeJson, exists, sleep, pool, norm } = require('./util');

const V = 2, UA = 'UnderGOG/2 (personal offline game library; https://github.com/cells2cancer/UnderGOG)';
const OWN = path.join(__dirname, 'guides');
const SITES = {
  pc: { api: 'https://www.pcgamingwiki.com/w/api.php', page: 'https://www.pcgamingwiki.com/wiki/', name: 'PCGamingWiki', lic: 'CC BY-NC-SA 3.0', licUrl: 'https://creativecommons.org/licenses/by-nc-sa/3.0/', gap: 1200 },
  wp: { api: 'https://en.wikipedia.org/w/api.php', page: 'https://en.wikipedia.org/wiki/', name: 'Wikipedia', lic: 'CC BY-SA 4.0', licUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', gap: 700 },
  sw: { api: 'https://strategywiki.org/w/api.php', page: 'https://strategywiki.org/wiki/', name: 'StrategyWiki', lic: 'CC BY-SA 4.0', licUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', gap: 900 },
};
const PIC_HOST = /^(cdn\.wikimg\.net|(upload|thumb)\.wikimedia\.org|(images|thumbnails)\.pcgamingwiki\.com|(static|vignette)\.wikia\.nocookie\.net|images\.uesp\.net|doomwiki\.org|[a-z0-9-]+\.wiki\.gg)$/;
const siteOf = id => SITES[id] || walk.site(id);
const MAX_PIC = 8e6, MAX_ALL = 90e6;

let dir, net, tell = () => {}, whereIs = () => null, log = {}, far = {}, map = null, busy = false, again = false, now = null, stop = false, trouble = {};
const work = key => path.join(dir, 'guides', encodeURIComponent(key).replace(/\*/g, '_') + '.json');
const file = key => path.join(meta.slot(key), 'guide.html');

async function init(d, fetcher, onChange, installed) {
  dir = d; net = fetcher; tell = onChange || tell; whereIs = installed || whereIs; log = await readJson(path.join(dir, 'guides.json'), {}); far = await readJson(path.join(dir, 'guides-server.json'), {});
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
// once: a wiki we are only guessing at gets one try, since most guesses don't exist.
function ask(site, params, once) {
  const s = siteOf(site), lane = s.lane || site;
  const run = async () => {
    for (let i = 0; ; i++) {
      if (stop) throw Object.assign(new Error('stopped'), { quiet: true });
      const wait = s.gap - (Date.now() - (last[lane] || 0)); if (wait > 0) await sleep(wait);
      const c = new AbortController(), t = setTimeout(() => c.abort(), once ? 15000 : 90000); let r = null, j = null;
      try {
        r = await net(`${s.api}?${new URLSearchParams({ format: 'json', formatversion: 2, ...params })}`, { signal: c.signal, headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } });
        if (r.ok) j = await r.json();
      } catch (e) { if (once) throw Object.assign(new Error(`${s.name} isn’t there.`), { status: 404 }); if (i >= 2) throw e; } finally { clearTimeout(t); last[lane] = Date.now(); }
      const slow = j && j.error && /ratelimit|maxlag|readonly/.test(j.error.code || ''); if (j && !slow) return j;
      if (r && r.status !== 429 && r.status < 500) throw Object.assign(new Error(`${s.name} said no (${r.status}).`), { status: r.status || 400 });
      if (i >= 3 || once) throw new Error(`${s.name} isn’t answering.`);
      await sleep(Math.min(120, Number(r && r.headers.get('retry-after')) || 5 * 2 ** i) * 1000);
    }
  };
  const p = (line[lane] || Promise.resolve()).then(run, run); line[lane] = p.catch(() => {}); return p;
}
const getPage = async (site, title) => { const j = await ask(site, { action: 'parse', redirects: 1, disableeditsection: 1, disabletoc: 1, prop: 'text', page: title }); return j.parse ? { title: j.parse.title, text: j.parse.text } : null; };

// Looking a game up with no internet would find nothing, and that nothing would be kept. So check first: this throws when there's no way out.
const online = () => ask('wp', { action: 'query', meta: 'siteinfo', siprop: 'general' });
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
function pic(pics, from) {
  return (src, w, h, alt) => {
    if (!src) return ''; let u; try { u = new URL(src.startsWith('//') ? 'https:' + src : src, from); } catch { return ''; }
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
// ---- walkthroughs ----
// One "book": the pages of a walkthrough on one wiki, in order. b: { site, kind, at, title }, see walk.js.
// What was fetched before is kept, so a guide cut short by a lost connection carries on where it stopped.
const io = { ask, getPage };
async function fromBook(b, have, keep) {
  const s = siteOf(b.site), pre = walk.pre(b), sw = b.site === 'sw';
  const out = { site: b.site, kind: b.kind, at: b.at, title: b.title || '', pre, name: s.name, lic: s.lic, licUrl: s.licUrl, page: s.page, pages: [], order: (!sw && have && have.order) || null };      // StrategyWiki's list is asked for afresh: it also says which pages are steps
  if (!sw && !(have && have.order)) {            // what the wiki calls itself, and whether it lets its pages be copied
    const j = await ask(b.site, { action: 'query', meta: 'siteinfo', siprop: 'general|rightsinfo' }).catch(e => { if (e.status !== 404 && e.status !== 410) throw e; return {}; }), q = j.query || {}, r = q.rightsinfo || {};      // gone is gone; any other "no" may pass, so it's asked again later
    if (!q.general) return { ...out, done: true, no: 'missing' };           // the wiki has moved or closed
    if (!walk.KNOWN[b.site] && !walk.free(r)) return { ...out, done: true, no: 'licence' };
    if (q.general && q.general.sitename && !walk.KNOWN[b.site]) out.name = q.general.sitename + (s.lane === 'fandom' ? ' on Fandom' : '');
    const m = /creativecommons\.org\/licenses\/([a-z-]+)\/(\d\.\d)/i.exec(r.url || ''); if (m) { out.lic = `CC ${m[1].toUpperCase()} ${m[2]}`; out.licUrl = `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/`; }
  } else if (have) { out.name = have.name || out.name; out.lic = have.lic || out.lic; out.licUrl = have.licUrl || out.licUrl; }
  if (!out.order) { const l = await walk.pagesOf(b, io); if (!l) return { ...out, done: true, no: 'missing' }; out.order = l.slice(0, 1500); await keep(out); }
  const order = out.order, in_ = new Set(order.map(x => x.n.toLowerCase())), root = sw ? order[0] && order[0].n : '', seen = new Set();
  if (sw) out.root = root;
  const link = linker(h => { if (!h.startsWith('/wiki/')) return null; let [n] = h.slice(6).split('#'); try { n = decodeURIComponent(n).replace(/_/g, ' '); } catch { return null; } const hit = in_.has(n.toLowerCase()) && order.find(x => x.n.toLowerCase() === n.toLowerCase()); return hit ? '#' + pre + slug(hit.n) : null; });
  for (const [i, x] of order.entries()) {
    const was = have && have.pages && have.pages.find(p => p.n === x.n);
    if (was) { if (x.g != null) { was.g = x.g; was.h = x.h || ''; } out.pages.push(was); seen.add(was.as || was.n); continue; }
    now && (now.step = `walkthrough page ${i + 1} of ${order.length}`); tell();
    const p = await getPage(b.site, x.n).catch(e => { if (e.quiet || !e.status) throw e; return null; }); if (!p || seen.has(p.title)) continue;   // two names for one page: keep it once
    seen.add(p.title);
    const pics = {}, take = pic(pics, s.page); let shown = 0;
    // A walkthrough has hundreds of pages. Each keeps its maps and screenshots, up to a dozen, but not the little icons beside every name.
    const img = sw ? take : (src, w, h, alt) => ((w && w < 44 && (!h || h < 44)) || shown >= 12 ? ' ' : (shown++, take(src, w, h, alt)));
    const html = H.clean(sw ? H.parse(p.text) : walk.body(H.parse(p.text)), { pre: `${pre}${slug(x.n)}-`, shift: 1, img, link }).trim();
    if (html.replace(/<(?!img)[^>]+>/g, '').trim().length > 20) out.pages.push({ n: x.n, as: p.title, t: x.t, html, pics, ...(x.g != null ? { g: x.g, h: x.h || '' } : {}) });
    if (out.pages.length % 10 === 0) await keep(out);
  }
  out.done = true; out.sorted = 1; return out;
}
// A StrategyWiki guide saved by an older version doesn't know which of its pages are the walkthrough and which the manual.
// Its contents page says. That is three small questions per guide, and nothing is downloaded again.
async function sort(b, old) {
  const l = await walk.pagesOf(b, io).catch(e => { if (e.quiet || !e.status) throw e; return null; });
  if (l) { const m = new Map(l.map(x => [x.n, x])); for (const p of old.pages) { const x = m.get(p.n); if (x && x.g != null) { p.g = x.g; p.h = x.h || ''; } } }
  old.sorted = 1;
}
// Older saves kept StrategyWiki's pages under "sw". They become books, so nothing is fetched a second time.
function saved(data, src) {
  if (!data.walk && data.sw) data.walk = { l: (data.sw.l || []).map((x, i) => x && ({ site: 'sw', kind: 'tree', at: (src.sw || [])[i] || x.title, title: '', pre: 'sw-', name: SITES.sw.name, lic: SITES.sw.lic, licUrl: SITES.sw.licUrl, page: SITES.sw.page, root: x.title, pages: x.pages || [], order: x.done ? (x.pages || []).map(p => ({ n: p.n, t: p.t })) : null, done: !!x.done })).filter(Boolean) };
  delete data.sw; return (data.walk && data.walk.l) || [];
}
// Which books a game should have: the ones on our list, then StrategyWiki's. A game on neither gets looked up, now and then.
const listed = (key, src) => [...walk.wanted(key), ...((src && src.sw) || []).map(t => ({ site: 'sw', kind: 'tree', at: t, title: '' }))];
const sig = key => { const l = listed(key, lookup().get(key)); return l.length ? 'sorted\n' + l.map(walk.id).join('\n') : walk.skip(key) ? 'none' : 'auto' + walk.AUTO; };
async function wantBooks(g, src, data) {
  const l = listed(g.key, src); if (l.length || walk.skip(g.key)) return l;
  const a = data.auto; if (a && a.v === walk.AUTO && Date.now() - a.at < 30 * 864e5) return a.l;
  now && (now.step = 'looking for a walkthrough'); tell();
  await online();
  const found = await walk.discover(g, src, io); data.auto = { v: walk.AUTO, at: Date.now(), l: found }; return found;
}
// How much of what's saved is a walkthrough. A StrategyWiki guide with only an overview and a key list isn't one.
const REF = /^(overview|gameplay|controls?|characters?|weapons?|items?|enem(y|ies)|monsters?|achievements?.*|troph.*|cheats?|multiplayer|upgrades?|skills?|perks?|units?|buildings?|getting started|basics|interface|walkthrough)$/i;
function count(l) {
  let p = 0;
  for (const b of l) { if (b.site !== 'sw') { p += b.pages.length; continue; } const real = b.pages.filter((x, i) => walk.step(b, x, i)).length, big = b.pages.some(x => /walkthrough/i.test(x.t) && x.html.length > 6000); if (real >= 4 || big) p += Math.max(real, 1); }
  return p;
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
    if (bytes > MAX_ALL) return;                          // the guide is full: more pictures wouldn't fit tomorrow either, so they aren't asked for again
    if (bad > 12 || stop) { miss++; return; }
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
  const html = page.make({ g, m, data, pics, shots, special, own: own(g.key), fixes: shared('fixes'), install: shared('install'), hero: await at('hero'), cover: await at('cover'), zim: (lookup().get(g.key) || {}).zim, sites: SITES, slug, hints: walk.hints(g) });
  const f = file(g.key), tmp = f + '.tmp'; await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(tmp, html); await fsp.rename(tmp, f);
  return Buffer.byteLength(html);
}

// stage 0: what's already on this computer. 1: fixes, settings and an overview. 2: the full walkthrough.
async function make(g, stage) {
  const key = g.key, was = log[key] || {}, f = work(key), data = (await readJson(f, null)) || { v: V, src: {} };
  const keep = () => writeJson(f, data); let err = null; now = { key, title: g.title, stage }; tell();
  try {
    const src = data.map || (data.map = stage ? lookup().get(key) || (await online(), await resolve(g)) : null) || { wp: [], pc: [], sw: [] }; if (!stage) delete data.map;
    if (stage >= 1) {
      for (const s of ['pc', 'wp']) if (!data[s]) try { const l = []; for (const t of src[s]) { const p = await (s === 'pc' ? fromPc : fromWp)(t); if (p) l.push(p); } data[s] = l; } catch (e) { err = e; }
      await keep();
    }
    const have = saved(data, src);
    if (stage >= 2) try {
      const want = await wantBooks(g, src, data), l = [], rest = b => have.filter(x => !l.includes(x) && walk.id(x) !== walk.id(b));
      for (const b of want) {
        const old = have.find(x => walk.id(x) === walk.id(b)); if (old && old.done) { if (b.site === 'sw' && !old.sorted) { now && (now.step = 'sorting the walkthrough'); await sort(b, old); } l.push(old); continue; }
        const got = await fromBook(b, old, async part => { data.walk = { l: [...l, part, ...rest(b)] }; await keep(); });
        l.push(got); data.walk = { l: [...l, ...rest(b)] }; await keep();
      }
      data.walk = { l, done: true }; await keep();
    } catch (e) { err = e; }
    const books = (data.walk && data.walk.l) || [], want = {}; for (const p of [...(data.pc || []), ...(data.wp || []), ...books.flatMap(x => x.pages)]) Object.assign(want, p.pics);
    const pics = await savedPics(key); now.step = 'pictures'; tell();
    const miss = stage ? await getPics(want, pics) : 0;
    const size = await write(g, data, pics);
    log[key] = { v: V, app: own(key).length, at: Date.now(), size, local: isDs(g) && !!whereIs(g) ? 1 : 0, stage: err ? Math.max(was.stage || 0, 0) : stage, miss, pages: books.reduce((n, x) => n + x.pages.length, 0), walk: count(books), hints: walk.hints(g).length, mine: (data.own || []).length, w: stage >= 2 && !err ? sig(key) : was.w || '' };
    if (err) log[key].tried = Date.now();
    await saveLog();
  } finally { now = null; tell(); }
  if (err && !err.quiet) throw err;
}

// Our own text changed, or the game was installed since: put the file together again from what's already saved. No internet needed.
async function rewrite(g, stage) { const data = await readJson(work(g.key), null); if (!data) return make(g, 0); const books = saved(data, data.map || lookup().get(g.key) || {}), size = await write(g, data, await savedPics(g.key)); log[g.key] = { ...log[g.key], v: V, app: own(g.key).length, at: Date.now(), size, stage, local: isDs(g) && !!whereIs(g) ? 1 : 0, walk: count(books), hints: walk.hints(g).length, mine: (data.own || []).length }; await saveLog(); tell(); }
// A walkthrough the owner picked themselves. It is kept with the game's guide, so it is saved, shared and read like the rest.
async function addOwn(g, name, buf) {
  if (now && now.key === g.key) throw new Error('This game’s guide is being put together right now. Try again in a minute.');
  const html = walk.ownHtml(name, buf), f = work(g.key), data = (await readJson(f, null)) || { v: V, src: {} };
  const title = String(name).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/[<>]/g, '').trim().slice(0, 80) || 'My walkthrough';
  data.own = [...(data.own || []).filter(o => o.t !== title), { t: title, html, at: Date.now() }].slice(-8); await writeJson(f, data);
  await rewrite(g, (log[g.key] || {}).stage || 0); return data.own.length;
}
async function removeOwn(g) { const f = work(g.key), data = await readJson(f, null); if (!data || !data.own) return; delete data.own; await writeJson(f, data); await rewrite(g, (log[g.key] || {}).stage || 0); }
const row = key => { const a = log[key], b = far[key]; return a && b ? (b.at > a.at ? b : a) : a || b || null; };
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
        const more = stage === 2 && r && r.stage >= 2 && (r.w !== sig(g.key) || (!r.walk && /^auto/.test(r.w || '') && Date.now() - r.at > 30 * 864e5));   // our list of walkthroughs grew, or it's time to look again
        if (there && r && !old && !more && (r.stage >= stage) && !(stage === 2 && r.miss && Date.now() - r.at > 864e5)) continue;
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
const has = g => { const r = row(g.key) || {}; return !!(r.walk || r.mine || r.hints || walk.hints(g).length); };
const status = games => { const l = games.filter(g => !g.regId && g.backedUp !== false); return { total: l.length, ready: l.filter(g => (row(g.key) || {}).stage >= 2).length, walk: l.filter(has).length, nowalk: l.filter(g => !has(g) && (row(g.key) || {}).stage >= 2).map(g => g.title).sort(), busy, left: l.filter(g => !((row(g.key) || {}).stage >= 2)).slice(0, 6).map(g => ({ title: g.title, why: trouble[g.key] || null })), now: now && { title: now.title, step: now.step || '' }, size: l.reduce((n, g) => n + ((row(g.key) || {}).size || 0), 0) }; };
const stamp = () => Object.values(log).reduce((n, r) => Math.max(n, r.at), 0);
const special = g => isDs(g) && !!whereIs(g);
// What the server knows about the guides it made: this computer copies the files, so it has no notes of its own on them.
async function adopt(rows, more) { const next = more ? { ...far } : {}; for (const [k, r] of Object.entries(rows || {})) if (r) next[k] = { stage: r.stage, size: r.size, pages: r.pages, walk: r.walk, hints: r.hints, mine: r.mine, at: r.at }; if (JSON.stringify(next) === JSON.stringify(far)) return; far = next; await writeJson(path.join(dir, 'guides-server.json'), far).catch(() => {}); tell(); }
module.exports = { special, init, retry: again_, rewrite, run, make, ensure, refresh, halt, status, row, adopt, addOwn, removeOwn, own: key => log[key] || null, file, stamp, lookup, SITES, _: { fromPc, fromWp, fromBook, count } };
