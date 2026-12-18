'use strict';
// Extra parts for Don't Starve. The facts come with the app. The pictures are read from the game itself, on this computer, when it's installed.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const { esc } = require('../htmltree');

// ---- the game's picture files: a small header, then DXT-compressed squares ----
function dxt(b, at, w, h, kind) {
  const out = Buffer.alloc(w * h * 4), step = kind === 0 ? 8 : 16;
  const c565 = v => [((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63, (v & 31) * 255 / 31];
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, at += step) {
    const al = new Array(16).fill(255);
    if (kind === 2) {
      const a0 = b[at], a1 = b[at + 1], t = [a0, a1]; for (let i = 1; i < 7; i++) t.push(a0 > a1 ? ((7 - i) * a0 + i * a1) / 7 : i < 5 ? ((5 - i) * a0 + i * a1) / 5 : i === 5 ? 0 : 255);
      let bits = 0n; for (let i = 5; i >= 0; i--) bits = (bits << 8n) | BigInt(b[at + 2 + i]); for (let i = 0; i < 16; i++) al[i] = t[Number((bits >> BigInt(3 * i)) & 7n)];
    } else if (kind === 1) for (let i = 0; i < 16; i++) al[i] = ((b[at + (i >> 1)] >> (i & 1 ? 4 : 0)) & 15) * 17;
    const c = at + step - 8, v0 = b.readUInt16LE(c), v1 = b.readUInt16LE(c + 2), p = [c565(v0), c565(v1)], four = kind !== 0 || v0 > v1;
    p.push([0, 1, 2].map(i => (four ? (2 * p[0][i] + p[1][i]) / 3 : (p[0][i] + p[1][i]) / 2)), [0, 1, 2].map(i => (four ? (p[0][i] + 2 * p[1][i]) / 3 : 0)));
    const ix = b.readUInt32LE(c + 4);
    for (let i = 0; i < 16; i++) { const px = x + (i & 3), py = y + (i >> 2); if (px >= w || py >= h) continue; const n = (ix >>> (2 * i)) & 3, o = (py * w + px) * 4; out[o] = p[n][0]; out[o + 1] = p[n][1]; out[o + 2] = p[n][2]; out[o + 3] = !four && n === 3 ? 0 : al[i]; }
  }
  return out;
}
function tex(b) {
  if (b.slice(0, 4).toString() !== 'KTEX') return null; const h = b.readUInt32LE(4), kind = (h >> 4) & 31, mips = (h >> 13) & 31; if (kind > 2) return null;
  const w = b.readUInt16LE(8), ht = b.readUInt16LE(10); return { w, h: ht, px: dxt(b, 8 + mips * 10, w, ht, kind) };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(px, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const b = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// Cuts one picture out of a sheet. Sheets are stored upside down. Empty edges are trimmed, and big pictures are halved.
function cut(t, e, max = 64) {
  let x0 = Math.round(e.u1 * t.w), x1 = Math.round(e.u2 * t.w), y0 = Math.round((1 - e.v2) * t.h), y1 = Math.round((1 - e.v1) * t.h); const at = (x, y) => ((t.h - 1 - y) * t.w + x) * 4, a = (x, y) => t.px[at(x, y) + 3];
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(t.w, x1); y1 = Math.min(t.h, y1);
  const row = y => { for (let x = x0; x < x1; x++) if (a(x, y) > 12) return true; return false; }, col = x => { for (let y = y0; y < y1; y++) if (a(x, y) > 12) return true; return false; };
  while (y0 < y1 && !row(y0)) y0++; while (y1 > y0 && !row(y1 - 1)) y1--; while (x0 < x1 && !col(x0)) x0++; while (x1 > x0 && !col(x1 - 1)) x1--;
  const s = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) / max)), w = Math.floor((x1 - x0) / s), h = Math.floor((y1 - y0) / s); if (w < 2 || h < 2) return null;
  const o = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, al = 0; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const p = at(x0 + x * s + i, y0 + y * s + j), q = t.px[p + 3]; r += t.px[p]; g += t.px[p + 1]; b += t.px[p + 2]; al += q; } const n = s * s, d = (y * w + x) * 4; const k = al ? Math.min(255 / Math.max(1, al / n), 1.0 * 255 / Math.max(1, al / n)) : 1; o[d] = Math.min(255, (r / n) * k); o[d + 1] = Math.min(255, (g / n) * k); o[d + 2] = Math.min(255, (b / n) * k); o[d + 3] = al / n; }
  return 'data:image/png;base64,' + png(o, w, h).toString('base64');
}
const elements = xml => [...xml.matchAll(/<Element name="([^"]+?)(?:\.tex)?" u1="([\d.e-]+)" u2="([\d.e-]+)" v1="([\d.e-]+)" v2="([\d.e-]+)"/g)].map(m => ({ n: m[1], u1: +m[2], u2: +m[3], v1: +m[4], v2: +m[5] }));
async function pictures(dir, want) {
  const out = new Map(), data = path.join(dir, 'data'), left = new Set(want);
  for (const d of ['DLC0003', 'DLC0002', 'DLC0001', '']) for (const n of ['inventoryimages', 'inventoryimages_2']) {
    if (!left.size) break; const f = path.join(data, d, 'images', n);
    try { const l = elements(await fsp.readFile(f + '.xml', 'latin1')).filter(e => left.has(e.n)); if (!l.length) continue; const t = tex(await fsp.readFile(f + '.tex')); if (!t) continue; for (const e of l) { const p = cut(t, e); if (p) { out.set(e.n, p); left.delete(e.n); } } } catch {}
    await new Promise(r => setImmediate(r));
  }
  return out;
}
async function faces(dir, names) {
  const out = new Map(), data = path.join(dir, 'data');
  for (const n of names) for (const d of ['', 'DLC0001', 'DLC0002', 'DLC0003']) { if (out.has(n)) break; try { const f = path.join(data, d, 'bigportraits', n), e = elements(await fsp.readFile(f + '.xml', 'latin1'))[0], t = tex(await fsp.readFile(f + '.tex')); const p = t && e && cut(t, e, 260); if (p) out.set(n, p); } catch {} await new Promise(r => setImmediate(r)); }
  return out;
}

const WHO = [
  ['wilson', 'Wilson', 150, 150, 200, 'Start with him. He grows a beard that keeps him warm in winter. Shave it to make a Meat Effigy, which is a spare life.', ''],
  ['willow', 'Willow', 150, 150, 120, 'Carries a lighter that never runs out and takes no damage from fire. When her sanity is low she starts fires without meaning to, so keep it up near your base.', ''],
  ['wolfgang', 'Wolfgang', 200, 300, 200, 'Strong when he is full and weak when he is hungry. Feed him until he grows, then fight. He is afraid of the dark and of monsters.', ''],
  ['wendy', 'Wendy', 150, 150, 200, 'Her ghost sister Abigail fights for her. Wendy hits 25% weaker by herself, and the dark bothers her less.', ''],
  ['wx78', 'WX-78', 100, 100, 100, 'Eats spoiled food without harm. Eating gears makes its health, hunger and sanity bigger, up to 400, 200 and 300. Rain hurts it.', ''],
  ['wickerbottom', 'Wickerbottom', 150, 150, 250, 'Knows Science Machine recipes from the start and writes books with strong effects. She can’t sleep, and stale food does very little for her.', ''],
  ['woodie', 'Woodie', 150, 150, 200, 'Comes with Lucy, an axe that chops fast and never breaks. If he cuts down too many trees he turns into a beaver.', ''],
  ['wes', 'Wes', 113, 113, 150, 'The hard one. Lower everything, and he hits 25% weaker. He makes balloons.', ''],
  ['waxwell', 'Maxwell', 75, 150, 200, 'Very little health, but his sanity fills back up quickly by itself. He can make shadow copies of himself to work and fight.', ''],
  ['wathgrithr', 'Wigfrid', 200, 120, 120, 'The best fighter. She starts with a spear and helmet, takes 25% less damage, hits 25% harder and heals when she kills things. She only eats meat.', 'r'],
  ['webber', 'Webber', 175, 175, 100, 'Half spider. Spiders are friendly to him, and pigs are not. He can eat monster meat safely.', 'r'],
  ['walani', 'Walani', 120, 200, 200, 'A surfer. She starts with a surfboard and dries off quickly. She gets hungry 20% faster.', 's'],
  ['warly', 'Warly', 150, 250, 200, 'A cook with a Crock Pot he can carry. Cooked meals give him more and raw food gives him less. He gets bored if he eats the same thing again.', 's'],
  ['wilbur', 'Wilbur', 125, 175, 150, 'A monkey. Slow when he walks, fast once he starts running on all fours.', 's'],
  ['woodlegs', 'Woodlegs', 150, 150, 120, 'A pirate with his own ship and a hat that finds buried treasure. He loses sanity on land.', 's'],
  ['wilba', 'Wilba', 150, 200, 100, 'A pig princess. The town pigs treat her well. She turns into a werepig under the full moon.', 'h'],
  ['wormwood', 'Wormwood', 150, 150, 200, 'A plant. He can plant seeds straight into the ground. Food fills him up but doesn’t heal him.', 'h'],
  ['wheeler', 'Wheeler', 100, 150, 200, 'An explorer with extra pockets and an air gun that fires almost anything. She can dodge out of the way.', 'h'],
  ['wagstaff', 'Wagstaff', 150, 225, 150, 'An inventor who builds his own machines. He is nearsighted without his goggles and has a weak stomach.', 'h'],
];
const VER = { b: 'Base game', r: 'Reign of Giants', s: 'Shipwrecked', h: 'Hamlet' };
const ver = v => (v ? ` <span class="tag">${[...v].map(c => VER[c]).join(', ')} only</span>` : '');

module.exports = async (dir, keep) => {
  const D = JSON.parse(await fsp.readFile(path.join(__dirname, 'dont-starve.json'), 'utf8')), want = new Set();
  for (const r of D.recipes) { want.add(r[0]); r[5].forEach(i => want.add(i[0])); } for (const c of D.crock) want.add(c[0]); for (const f of D.food) want.add(f[0]); for (const c of D.creatures) c[7].forEach(i => want.add(i[0]));
  let P = dir ? await pictures(dir, want) : new Map(), F = dir ? await faces(dir, WHO.map(w => w[0])) : new Map();
  // Once read, the pictures are kept, so the guide still has them after the game is uninstalled.
  if (P.size && keep) await fsp.mkdir(path.dirname(keep), { recursive: true }).then(() => fsp.writeFile(keep, JSON.stringify([[...P], [...F]]))).catch(() => {});
  else if (!P.size && keep) try { const [a, b] = JSON.parse(await fsp.readFile(keep, 'utf8')); P = new Map(a); F = new Map(b); } catch {}
  const any = P.size > 0;
  // Each picture is written once as a style, so an item used in fifty recipes doesn't make the file fifty times bigger.
  const used = new Map(), ic = n => { const u = P.get(n); if (!u) return any ? '<i class="pi"></i>' : ''; if (!used.has(n)) used.set(n, 'p' + used.size); return `<i class="pi ${used.get(n)}"></i>`; };
  const big = n => (any ? ic(n).replace('class="pi', 'class="pi big') : ''), need = l => `<div class="mk">${l.map(([id, t, a]) => `<span>${ic(id)}${a !== '' && a != null ? `${a} × ` : ''}${esc(t)}</span>`).join('')}</div>`;
  const parts = [], craft = Object.entries(D.tabs).filter(([t]) => D.recipes.some(r => r[2] === t));
  parts.push({ id: 'craft', t: 'Crafting', html: `<p>Every recipe in the game, in the same groups as the tabs on the left side of your screen. <b>${D.recipes.length} recipes</b>, read from the game’s own files.</p><p>The line under each name tells you where to stand to learn it. After you make something once, you can make it anywhere. Recipes with no machine can be made from the first minute.</p><ul class="go">${craft.map(([t, n]) => `<li><a href="#craft-${t.toLowerCase()}">${esc(n)} (${D.recipes.filter(r => r[2] === t).length})</a></li>`).join('')}<li><a href="#craft-home-decor">Decorating your house</a></li></ul>` });
  for (const [t, n] of craft) parts.push({ id: 'craft-' + t.toLowerCase(), t: n, under: 'craft', html: `<div class="items wide">${D.recipes.filter(r => r[2] === t).map(r => `<div class="it">${big(r[0])}<div><b>${esc(r[1])}${r[6] > 1 ? ` × ${r[6]}` : ''}${ver(r[4])}</b><span class="tag">${!r[3] ? 'No machine needed' : /^(Needs|Inside)/.test(r[3]) ? esc(r[3]) : `Learn it at: ${esc(r[3])}`}</span>${need(r[5])}${r[7].length ? `<p>${r[7].map(esc).join('. ')}.</p>` : ''}${r[8] ? `<p>${esc(r[8])}</p>` : ''}</div></div>`).join('')}</div>` });
  parts.push({ id: 'craft-home-decor', t: 'Decorating your house', under: 'craft', html: `<p>These are for the inside of your own house in Hamlet. Stand inside the house to make them.</p>${Object.entries(D.reno).map(([k, l]) => `<h3>${esc(k)}</h3><div class="tw"><table><tbody>${l.map(([n, i]) => `<tr><td>${esc(n)}</td><td>${i.map(([a, q]) => `${q} ${esc(a)}`).join(', ')}</td></tr>`).join('')}</tbody></table></div>`).join('')}` });
  const sign = x => (x > 0 ? `<span class="t-yes">+${x}</span>` : x < 0 ? `<span class="t-no">−${Math.abs(x)}</span>` : '0');
  const rows = (l, rule) => `<div class="tw wide"><table><thead><tr><th>Food</th>${rule ? '<th>What to put in (always 4 things)</th>' : ''}<th>Health</th><th>Hunger</th><th>Sanity</th><th>Spoils</th></tr></thead><tbody>${l.map(x => { const [id, n, ...y] = x, r = rule ? y.shift() : null; return `<tr><td>${ic(id)} ${esc(n)}</td>${rule ? `<td>${esc(r)}</td>` : ''}<td>${sign(y[0])}</td><td>${sign(y[1])}</td><td>${sign(y[2])}</td><td>${esc(y[3])}</td></tr>`; }).join('')}</tbody></table></div>`;
  parts.push({ id: 'food', t: 'Food and cooking', html: `<p>A full day costs you <b>75 hunger</b>. If hunger reaches zero you lose health until you eat.</p><h3>How the Crock Pot works</h3><ol><li>Build a <a href="#craft-farm">Crock Pot</a> and stand next to it.</li><li>Put in exactly four things. It won’t cook with three.</li><li>Press Cook and wait. Meatballs take about 15 seconds, most others about 40.</li><li>Take it out within a few days. It spoils in the pot too.</li></ol><p><b>The two to remember:</b> Meatballs (1 meat of any kind + 3 berries, mushrooms or ice) give 62.5 hunger. Pierogi (1 meat + 1 egg + 1 vegetable + 1 of anything except twigs) give 40 health.</p><p>Meat and vegetables count as 1. Morsels, frog legs, drumsticks, berries and mushrooms count as half. “Fish” always counts as half a meat too. Never use more than one monster meat unless the recipe says so.</p><h3>Crock Pot recipes</h3>${rows(D.crock, true)}<h3>Everything else you can eat</h3><p>Food goes stale, then spoils. Stale food gives you less, and spoiled food hurts. An <a href="#craft-farm">Ice Box</a> makes it last twice as long.</p>${rows(D.food)}` });
  const beast = l => `<div class="items wide">${l.map(c => `<div class="it"><div><b>${esc(c[1])}${ver(c[9])}</b><p>${c[2]} health. ${c[3] ? `Hits for ${c[3]}` : c[8] ? 'Fights in its own way' : 'Doesn’t hit you'}${c[4] ? `. ${c[4] > 6 ? 'Faster than you' : c[4] >= 5.5 ? 'As fast as you' : 'Slower than you'}` : ''}.${c[5] && c[5] < -1 ? ' Being near it costs sanity.' : c[5] > 1 ? ' Being near it brings sanity back.' : ''}</p>${c[7].length ? `<span class="tag">Drops</span>${need(c[7].map(([i, n, a]) => [i, n + (/chance|sometimes/.test(a) ? ` (${a})` : ''), /^\d+$/.test(a) ? a : '']))}` : ''}</div></div>`).join('')}</div>`;
  parts.push({ id: 'creatures', t: 'Animals and monsters', html: `<p>You run at speed 6 and an axe hits for 27. Damage here is before armor. A Log Suit takes away 80% of it.</p><h3>Giants and bosses</h3>${beast(D.creatures.filter(c => c[8]))}<h3>They attack you on sight</h3>${beast(D.creatures.filter(c => !c[8] && c[6]))}<h3>They leave you alone, at first</h3>${beast(D.creatures.filter(c => !c[8] && !c[6]))}` });
  parts.push({ id: 'people', t: 'Characters', html: `<p>You unlock more characters as you play. You get experience when you die or finish, depending on how many days you lived.</p><div class="items wide">${WHO.map(w => `<div class="it">${F.has(w[0]) ? `<img src="${F.get(w[0])}" alt="" style="width:92px;height:112px">` : ''}<div><b>${esc(w[1])}${ver(w[6])}</b><span class="tag">${w[2]} health, ${w[3]} hunger, ${w[4]} sanity</span><p>${esc(w[5])}</p></div></div>`).join('')}</div>` });
  const codes = [...D.recipes.map(r => [r[0], r[1], r[9]]), ...D.food.map(f => [f[0], f[1], f[0]]), ...D.crock.map(f => [f[0], f[1], f[0]])], mats = new Map(); for (const r of D.recipes) for (const i of r[5]) mats.set(i[0], i[1]);
  for (const [id, n] of mats) codes.push([id, n, id]); const seen = new Set(), list = codes.filter(c => !seen.has(c[2]) && seen.add(c[2])).sort((a, b) => a[1].localeCompare(b[1]));
  const cheats = `<h3>Item names for c_give</h3><p>Put one of these between the quotes, like <code>c_give("log", 10)</code>. Most things you build, such as a Crock Pot, use <code>c_spawn</code> instead.</p><div class="codes">${list.map(c => `<div>${ic(c[0])}<span>${esc(c[1])}</span><code>${esc(c[2])}</code></div>`).join('')}</div><h3>Creature names for c_spawn</h3><div class="codes">${D.creatures.map(c => `<div><span>${esc(c[1])}</span><code>${esc(c[0])}</code></div>`).join('')}</div>`;
  const css = any ? `<style>.pi{display:inline-block;width:24px;height:24px;vertical-align:middle;background:center/contain no-repeat;flex:none}.pi.big{width:50px;height:50px}${[...used].map(([n, c]) => `.${c}{background-image:url(${P.get(n)})}`).join('')}</style>` : '';
  parts[0].html = css + parts[0].html;
  return { parts, cheats, credit: any ? '<p>Item pictures were read from your own copy of Don’t Starve. They belong to Klei Entertainment.</p>' : '' };
};
module.exports.pictures = pictures;
