import re,math,random,os,json,urllib.parse,hashlib,colorsys
src=open('/home/claude/undercroft/test/fixtures.py').read()
names=['Lantern Hollow','Harbor of Glass','The Last Cartographer','Neon Ferry','Frostwick Keep','Orchard Keepers','Saltwind','Moths and Monarchs','Hollow Star','The Clockmaker\'s Debt','Duneborn','Little Tin Army','Pinewatch','Below the Bell Tower','Emberline','Paper Lighthouse','Cabin Forty','Gravity Garden','Crown of Thistles','Night Market','Iron Tide','A Quiet Orbit','Riverfolk','The Seventh Lock','Cinder Rally','Wren & Raven','Starling Station','Old Roads']
m=re.search(r"titles='''(.*?)'''",src,re.S); old=m.group(1).split('|')
src=src.replace(m.group(0),"titles='''"+'|'.join(names)+"'''")
for a,b in [('Silence','Lantern Hollow'),('Stardew Valley','Orchard Keepers'),('Moonlighter','Night Market'),('Terraria','Pinewatch'),('Hacknet','A Quiet Orbit'),('Cat Quest II','Saltwind'),('Torchlight','Hollow Star'),("'STASIS'","'-'"),("Baldur's Gate II: Complete (Original)","-")]: src=src.replace(a,b)
src=src.replace("R='/tmp/fx'","R='/tmp/demo'").replace("setup_silence","setup_lantern_hollow").replace("patch_silence","patch_lantern_hollow").replace("shutil.copy('/tmp/iss/out/'+f,d)","shutil.copy('/tmp/iss/out/'+f,d+'/'+f.replace('silence','lantern_hollow'))")
src=src.replace("'Cozy games','Point and click'","'Cozy evenings','Play with Sam'").replace("cols=['Cozy games']","cols=['Cozy evenings']").replace("cols=['Point and click']","cols=['Play with Sam']").replace("if i==4:","if i==-4:").replace("if i==5:","if i==-5:").replace("if i in(8,33):","if i==-1:").replace("if i==13:","if i==-1:").replace("if i%9!=8:","if 1:").replace("_game' if i%7==3 and","_game' if 0 and")
genres=[('Adventure',['Adventure','Puzzle','Fantasy']),('Role-playing',['Role-playing','Fantasy','Open World']),('Strategy',['Strategy','Turn-based','Historical']),('Simulation',['Simulation','Relaxing','Managerial']),('Action',['Action','Sci-fi','Shooter']),('Racing',['Racing','Arcade','Sports'])]
art=r'''
import cairocffi as C
import sys; sys.path.insert(0,'/home/claude/undercroft/tools/demo')
from demoart import paint, logo, STY
def art(key,t,i):
    d=ART+'/'+urllib.parse.quote(key,safe="!'()*~"); os.makedirs(d,exist_ok=True)
    def sv(im,p,q=88): im.save(p,'JPEG',quality=q)
    sv(paint(i,0,342,482,t),d+'/cover.jpg',90); sv(paint(i,1,1920,620),d+'/hero.jpg'); sv(paint(i,0,342,342).resize((64,64)),d+'/icon.jpg'); logo(i,t).save(d+'/logo.png')
    pn=lambda u:d+'/p-'+hashlib.sha1(u.encode()).hexdigest()[:20]+'.img'
    for k in range(5):
        im=paint(i,2+k,1600,900)
        for q,w in (('ggvgm',510),('ggvgl_2x',1600)): sv(im.resize((w,w*9//16)),pn(f'https://images-1.gog-statics.com/{i}_{k}_{q}.jpg'),84)
    sv(paint(i,8,1200,300),pn(f'https://items.gog.com/x/{i}.png')); sv(paint(i,9,1200,420),pn(f'https://items.gog.com/x/p{i}.jpg'))
    g=GEN[i%len(GEN)]
    m=META(t,i,g)
    json.dump(m,open(d+'/meta.json','w'))
'''
a=src.index('def art(key,t,i):'); b=src.index("md5=lambda p")
body=src[a:b]; dm=re.search(r"    m=dict\(v=2.*?\n(?=    if i==-1)",body,re.S).group(0).strip()[2:]
src=src[:a]+"GEN="+repr(genres)+"\ndef META(t,i,g):\n    k=None\n    m="+dm+"\n    m['genres']=[g[0]]; m['tags']=g[1]; m['release']=f'{2009+i%15}-0{1+i%9}-12T00:00:00+02:00'; m['developers']=['Example Studio']; m['score']=68+(i*7)%27\n    return m\n"+art+src[b:]
src=src.replace("genre='Role-playing'","genre=GEN[i%len(GEN)][0]").replace("genre.......... Adventure","genre.......... {GEN[i%len(GEN)][0]}")
s0=src.index("ser=[dict("); s1=src.index("json.dump(dict(v=1"); src=src[:s0]+"ser=[dict(id='Q1',name='Lantern',members=mem(('Lantern Hollow',2009,'lantern_hollow',True,False,None,None),('Pinewatch',2021,'pinewatch',True,False,None,None),('Lantern Hollow II',2024,'',True,False,P('a'),'https://www.gog.com/x')))]\n"+src[s1:]
exec(compile(src,'demo','exec'))
