# Puts the guide together into one file with every picture inside, and makes the pictures for the browser help and the GitHub page.
import base64,io,json,re,os
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__)); R=os.path.join(H,'..','..'); S=os.environ.get('PICS','/tmp/pics')
src=open(H+'/content.js',encoding='utf-8').read(); page=open(H+'/page.html',encoding='utf-8').read()
# left, top, right, bottom in window units
CROP={'welcome':(0,0,1180,420),'welcome-folder':(0,0,1180,420),'connect':(330,190,850,550),'game-install':(0,0,1180,420),'play':(0,0,1180,420),'server-code':(0,0,900,250),'server-backup':(0,0,900,320),'server-computers':(0,300,900,640),'install':(250,110,930,630),'verify':(220,110,960,630),'saves':(220,110,960,630),'artwork':(220,110,960,630),'extras':(760,200,1180,740),'guide-bar':(760,340,1180,570),'music':(0,440,1180,740),'keys':(250,220,1180,740),'own-games':(250,0,1180,460),'settings-install':(250,0,1180,460),'settings-app':(250,340,1180,740),'update':(0,0,1180,430),'web-login':(320,190,860,560),'web-phone':None,'offline':(0,0,1180,430),'menu':(0,400,800,740),'filter':(250,30,1180,560),'downloads':(0,0,1180,400)}
def load(n):
    if n=='logo': return Image.open(R+'/renderer/logo.png').convert('RGBA')
    if n=='warning': return Image.open(H+'/warning.png').convert('RGB')
    im=Image.open(f'{S}/{n}.png').convert('RGB')
    if n=='shot-saved': return im.crop((640,620,1900,1200))
    c=CROP.get(n); return im.crop([int(v*1.5) for v in c]) if c else im
def webp(im,w,q):
    if im.width>w: im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
    b=io.BytesIO(); im.save(b,'WEBP',quality=q,method=6); return b.getvalue()
names={'library','server','web-games','game'}|set(re.findall(r'data-p="([\w-]+)"',page))|set(re.findall(r"\bi: '([\w-]+)'",src))|set(re.findall(r"^  \['([\w-]+)', '",src.split('const FEATURES')[1].split('const PLACES')[0],re.M))|{t for t in re.findall(r"^  \['([\w-]+)'",src.split('const TOUR')[1].split('const FEATURES')[0],re.M)}
fx=src.split('const FIX')[1].split('const FAQ')[0]; names|={n for n in re.findall(r"', '([a-z][a-z-]+)'\]",fx) if os.path.exists(f'{S}/{n}.png')}
P={n:'data:image/webp;base64,'+base64.b64encode(webp(load(n),1320,78)).decode() for n in sorted(names)}
font=base64.b64encode(open(R+'/renderer/vendor/archivo.woff2','rb').read()).decode()
out=page.replace('%FONT%',font).replace('%PICS%',json.dumps(P)).replace('%CONTENT%',src)
os.makedirs(R+'/renderer/guide',exist_ok=True); open(R+'/renderer/guide/guide.html','w',encoding='utf-8').write(out); print(len(P),'pictures',round(len(out)/1e6,2),'MB')
os.makedirs(R+'/renderer/web/help',exist_ok=True)
for a,b,c in (('find','web-games',None),('get','web-game',(0,0,1180,740)),('parts','web-parts',(740,250,1180,600)),('extras','web-extras',(740,300,1180,640))):
    im=Image.open(f'{S}/{b}.png').convert('RGB'); im=im.crop([int(v*1.5) for v in c]) if c else im; open(f'{R}/renderer/web/help/{a}.webp','wb').write(webp(im,900,78))
