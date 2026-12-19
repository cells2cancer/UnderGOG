'use strict';
const { OSN } = require('./util');
// Pictures taken while playing, and the small message that says it worked.
const fsp = require('fs').promises;
const path = require('path');
const { BrowserWindow, desktopCapturer, screen } = require('electron');
const keys = require('./keys');

const PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>
html,body{margin:0;height:100%;overflow:hidden;background:transparent;font:13px/1.35 "Segoe UI",system-ui,sans-serif;color:#eef1f5;user-select:none}
#b{position:absolute;inset:8px;display:flex;align-items:center;gap:12px;padding:0 14px 0 10px;background:#1b1426;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.5);opacity:0;transform:translateY(10px);transition:opacity .15s,transform .15s}
#b.on{opacity:1;transform:none}#b img{width:96px;height:54px;object-fit:cover;border-radius:4px;background:#000}#b.bad img{display:none}#b b{display:block;font-size:14px}#b span{color:#b9b3c6}#b.bad b{color:#ff9d8a}
@media (prefers-reduced-motion:reduce){#b{transition:none}}</style><div id="b"><img id="i" alt=""><div><b id="t"></b><span id="s"></span></div></div>`;
// Runs inside the message window: fills it in and plays a short camera click (or a low tone when it failed).
const SHOW = (d, sound) => {
  const $ = x => document.getElementById(x), b = $('b'); $('t').textContent = d.title; $('s').textContent = d.text; if (d.pic) $('i').src = d.pic; b.className = (d.bad ? 'bad ' : '') + 'on';
  if (!sound) return;
  const a = window.__a || (window.__a = new AudioContext()), t = a.currentTime + 0.02, tone = (at, len, f) => {
    if (d.bad) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.12, at); g.gain.exponentialRampToValueAtTime(0.001, at + len); o.connect(g).connect(a.destination); o.start(at); o.stop(at + len); return; }
    const n = Math.floor(a.sampleRate * len), u = a.createBuffer(1, n, a.sampleRate), c = u.getChannelData(0); for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const s = a.createBufferSource(), g = a.createGain(), q = a.createBiquadFilter(); s.buffer = u; q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 0.8; g.gain.value = 0.55; s.connect(q).connect(g).connect(a.destination); s.start(at);
  };
  a.resume(); if (d.bad) { tone(t, 0.18, 300); tone(t + 0.2, 0.25, 220); } else { tone(t, 0.07, 3200); tone(t + 0.09, 0.1, 1900); }
};

let w = null, ready = null, timer = null;
function makeWindow() {
  if (w && !w.isDestroyed()) return ready;
  w = new BrowserWindow({ width: 320, height: 90, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, webPreferences: { sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  w.setIgnoreMouseEvents(true); w.setAlwaysOnTop(true, 'screen-saver'); w.setContentProtection(true);
  ready = w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE));
  return ready;
}
async function tell(d, display) {
  await makeWindow(); clearTimeout(timer);
  // A game that owns the whole screen can't have a window on top of it, so there it's only the sound.
  if (!keys.exclusive()) { const a = (display || screen.getPrimaryDisplay()).bounds; w.setBounds({ x: a.x + a.width - 336, y: a.y + a.height - 106, width: 320, height: 90 }); w.showInactive(); w.moveTop(); }
  await w.webContents.executeJavaScript(`(${SHOW})(${JSON.stringify(d)}, true)`, true);
  timer = setTimeout(() => { if (w && !w.isDestroyed()) w.webContents.executeJavaScript("document.getElementById('b').className=''").catch(() => {}).then(() => { timer = setTimeout(() => w && !w.isDestroyed() && w.hide(), 250); }); }, d.bad ? 6000 : 2600);
}
const close = () => { clearTimeout(timer); if (w && !w.isDestroyed()) w.destroy(); w = null; };

// All one colour means the game's full-screen mode kept the picture from being taken.
function blank(img) {
  const b = img.resize({ width: 64, height: 36 }).toBitmap(); for (let i = 0; i < b.length; i += 4) if (b[i] > 6 || b[i + 1] > 6 || b[i + 2] > 6) return false; return true;
}
async function grab() {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()), z = d.scaleFactor;
  const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * z), height: Math.round(d.size.height * z) } });
  const s = src.find(x => x.display_id === String(d.id)) || src[0];
  if (!s || s.thumbnail.isEmpty()) throw new Error(OSN + ' didn’t hand over a picture of the screen.');
  return { img: s.thumbnail, display: d };
}
async function save(dir, title) {
  let at;
  try {
    const { img, display } = await grab(); at = display;
    if (blank(img)) throw new Error('This game’s full-screen mode blocks it. Set the game to borderless or windowed.');
    await fsp.mkdir(dir, { recursive: true });
    const t = new Date(), p = (n, l = 2) => String(n).padStart(l, '0'), base = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}-${p(t.getHours())}-${p(t.getMinutes())}-${p(t.getSeconds())}`;
    let f = path.join(dir, base + '.png'); for (let i = 2; i < 100; i++) { try { await fsp.writeFile(f, img.toPNG(), { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; f = path.join(dir, `${base}-${i}.png`); } }
    await tell({ title: 'Screenshot saved', text: title, pic: img.resize({ width: 192 }).toDataURL() }, at).catch(() => {});
    return { file: f };
  } catch (e) {
    const text = /^(This game|Windows didn|Linux didn)/.test(e.message) ? e.message : ['EACCES', 'EPERM', 'EROFS'].includes(e.code) ? OSN + ' blocked saving to that folder. Pick another one in Settings.' : e.code === 'ENOSPC' ? 'The drive is full.' : e.code === 'ENOENT' ? 'The screenshots folder can’t be opened. Pick another one in Settings.' : e.message;
    await tell({ title: 'Screenshot didn’t work', text, bad: true }, at).catch(() => {});
    return { error: text };
  }
}
module.exports = { save, tell, close, makeWindow };
