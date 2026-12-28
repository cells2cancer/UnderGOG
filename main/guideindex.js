'use strict';
// One page that lists every game's guide, so they can be read with no UnderGOG at all: no app, no server, no internet.
// Each guide is already a file of its own that any web browser opens. This page is only the way in.
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// rows: [{ title, href, walk }], href from where this page is saved to that game's guide. Only a game that has a walkthrough gets that button.
function make(rows) {
  const l = [...rows].sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game guides and walkthroughs</title>
<style>body{margin:0;background:#14181d;color:#dfe5ec;font:15px/1.5 "Segoe UI",system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:26px 18px 60px}h1{font-size:24px;margin:0 0 4px}p{color:#9aa7b4;margin:0 0 16px}
input{width:100%;box-sizing:border-box;padding:9px 12px;border-radius:8px;border:1px solid #2b3440;background:#0e1216;color:inherit;font:inherit;margin-bottom:12px}input:focus{outline:2px solid #8f6bf0}
ul{list-style:none;margin:0;padding:0}li{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:8px}li:nth-child(odd){background:#191f26}li b{flex:1;font-weight:600}
a{color:#fff;text-decoration:none;padding:4px 12px;border-radius:999px;font-size:13.5px;white-space:nowrap}a.g{background:#6b47d6}a.g:hover{background:#7d5ae6}a.w{background:#1f7f6c}a.w:hover{background:#259481}.no{display:none}</style></head>
<body><main><h1>Game guides and walkthroughs</h1><p>${l.length} ${l.length === 1 ? 'game' : 'games'}. These open in any web browser. They don’t need UnderGOG, a server or the internet.</p>
<input id="q" type="search" placeholder="Type a game’s name" autofocus>
<ul>${l.map(r => `<li><b>${esc(r.title)}</b><a class="g" href="${esc(r.href)}">Guide</a>${r.walk ? `<a class="w" href="${esc(r.href)}#wiki">Walkthrough</a>` : ''}</li>`).join('\n')}</ul></main>
<script>document.getElementById('q').addEventListener('input',function(){var v=this.value.trim().toLowerCase();document.querySelectorAll('li').forEach(function(x){x.className=x.firstChild.textContent.toLowerCase().indexOf(v)<0?'no':''})})</script></body></html>`;
}
module.exports = { make, NAME: 'Game guides.html' };
