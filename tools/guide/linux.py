# Turns docs/linux.md into one page that works without internet: renderer/guide/linux.html. Needs: pip install markdown
import re,os,base64,markdown,html
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
rd=lambda f:open(f'{R}/{f}',encoding='utf-8').read()
t=re.sub(r'<!--.*?-->','',rd('docs/linux.md'),flags=re.S); title,rest=re.match(r'\s*# (.+?)\n(.*)',t,re.S).groups()
slug=lambda s:re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
def body(m):
    h=markdown.markdown(m,extensions=['tables','fenced_code','sane_lists'])
    h=re.sub(r'<h([23])>(.*?)</h\1>',lambda x:f'<h{x[1]} id="{slug(html.unescape(re.sub("<[^>]+>","",x[2])))}">{x[2]}</h{x[1]}>',h)
    h=h.replace('<table>','<div class="tw"><table>').replace('</table>','</table></div>')
    h=re.sub(r'<pre><code>(.*?)\n?</code></pre>',r'<div class="cmd"><pre><code>\1</code></pre><button type="button">Copy</button></div>',h,flags=re.S)
    return re.sub(r'<a href="http',r'<a class="web" target="_blank" rel="noopener" href="http',h)
secs,nav=[],[]
for p in re.split(r'^## ',rest,flags=re.M)[1:]:
    n,b=p.split('\n',1); i=slug(n); sub=re.findall(r'^### (.+)$',b,re.M); h=f'<h2>{n}</h2>'+body(b); secs.append(f'<section id="{i}" data-t="{html.escape(n)}">{h}</section>')
    nav.append(f'<li><a href="#{i}">{n}</a>'+('<ul>'+''.join(f'<li><a href="#{slug(s)}">{s}</a></li>' for s in sub)+'</ul>' if sub else '')+'</li>')
font=base64.b64encode(open(f'{R}/renderer/vendor/archivo.woff2','rb').read()).decode()
css=f"@font-face{{font-family:Archivo;src:url(data:font/woff2;base64,{font}) format('woff2');font-weight:100 900;font-stretch:62% 125%}}"+rd('main/guides/page.css')+"header{height:104px}.cmd{position:relative}.cmd pre{padding-right:78px;white-space:pre-wrap;overflow-wrap:anywhere}.cmd pre code{background:none;border:0;padding:0}.cmd button{position:absolute;top:7px;right:7px;background:#2c3540;color:var(--text);border:0;border-radius:5px;font:600 12.5px Archivo,sans-serif;padding:4px 10px;cursor:pointer}.cmd button:hover{background:#394552}td:first-child{min-width:130px}"
js=rd('main/guides/page.js')+"\ndocument.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.cmd button');if(!b)return;var c=b.parentNode.querySelector('code'),r=document.createRange(),s=getSelection();r.selectNodeContents(c);s.removeAllRanges();s.addRange(r);var ok=document.execCommand('copy');b.textContent=ok?'Copied':'Press Ctrl+C';setTimeout(function(){b.textContent='Copy'},1800);});"
out=f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><style>{css}</style></head><body><header><div><p>UnderGOG</p><h1>{title}</h1></div></header><div class="wrap"><nav aria-label="Contents"><input id="q" type="search" placeholder="Search this guide" aria-label="Search this guide"><div id="hits" hidden></div><ul id="menu">{"".join(nav)}</ul></nav><main>{"".join(secs)}</main></div><script>{js}</script></body></html>'
ids=set(re.findall(r'id="([^"]+)"',out)); bad=[a for a in re.findall(r'href="#([^"]+)"',out) if a not in ids]; assert not bad,bad
open(f'{R}/renderer/guide/linux.html','w',encoding='utf-8').write(out); print(len(secs),'parts',round(len(out)/1e3),'KB')
