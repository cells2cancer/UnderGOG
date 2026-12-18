import os,sys,hashlib,pprint,random,zipfile,io,json,shutil,math,colorsys,subprocess,urllib.parse
from PIL import Image,ImageDraw,ImageFont,ImageFilter
random.seed(7)
import time; NOW=int(time.time()*1000)
R='/tmp/fx'; shutil.rmtree(R,ignore_errors=True); G=R+'/GOG-Backup/Games'; os.makedirs(G+'/!downloading/!provisional'); os.makedirs(G+'/!orphaned'); os.makedirs(R+'/GOG-Backup/Tool'); ART=R+'/data/art'
F='/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
titles='''Alqadim: The Genie's Curse|Ambition: A Minuet in Power|Arcade Paradise|ARMA: Cold War Assault|Ashworld|Baldur's Gate II: Enhanced Edition|Baldur's Gate: Enhanced Edition|Betrayer|Captain Blood|Cat Quest II|Conarium|Cursed to Golf|Deus Ex: Mankind Divided|Don't Starve|DOOM (2016)|Dragonstrike|Dying Light: The Following - Enhanced Edition|ELDERBORN|Fallout 2 Classic|Fallout 3: Game of the Year Edition|Fallout Classic|Final Doom|FRAMED Collection|Ghost Song|GreedFall|Gunslugs|Hacknet|Hard West 2|Harold Halibut|Hell Pie|Hitman: Codename 47|Icewind Dale: Enhanced Edition|INDUSTRIA|Lure of the Temptress|Medieval Dynasty|Metro Exodus|Moonlighter|Myst: Masterpiece Edition|Neverwinter Nights: Enhanced Edition|Northgard|Penumbra: Overture|Pharaoh + Cleopatra|Pillars of Eternity: Definitive Edition|RollerCoaster Tycoon® Deluxe|Saints Row IV: Game of the Century Edition|Silence|Stardew Valley|STASIS|Terraria|The 11th Hour|Thief™ Gold|Titanic: Adventure Out of Time|Torchlight|Total Annihilation: Commander Pack|Ultima™ 1|Weakless'''.split('|')
slug=lambda t:'_'.join(''.join(ch if ch.isalnum() else (' ' if ch in ' -' else '') for ch in t.lower() if ord(ch)<128).split())
DESC='''Deep under the old city, something has started ringing the bells again. <b>TITLE</b> sends you down to find out who, and why nobody who goes looking ever comes back the same.<br><br><b>A world that remembers you</b><br>Every choice is written down somewhere. Spare a thief in the first hour and he may open a door for you ten hours later. Burn a bridge and you will have to find another way across. The people you meet keep their own journals, trade rumors about you, and change their minds. There is no single right path, only the one you can live with.<br><br><img src="https://items.gog.com/x/NUM.png"><br><br><b>Fight smart or do not fight at all</b><br>Combat is quick and unforgiving, but it is never the only answer. Talk your way past a guard, poison the stew, or flood the lower halls and wait. Your tools are yours to combine, and the game never tells you that an idea is too strange to work. Companions bring their own skills and their own opinions about how you use them.<br><br><ul><li>Forty hours of story with dozens of side quests</li><li>Six companions with their own endings</li><li>A hand-drawn map that fills in as you explore</li><li>New Game+ with harder enemies and new scenes</li></ul><br>Return to an age of lanterns, locked doors and long shadows, with a full orchestral score and more than nine thousand lines of recorded dialogue.<script>alert(1)</script><video poster="https://items.gog.com/x/pNUM.jpg"><source src="a.mp4"></video>'''
def art(key,t,i):
    d=ART+'/'+urllib.parse.quote(key,safe="!'()*~"); os.makedirs(d,exist_ok=True); h=(i*0.381)%1
    def scene(w,hh,seed):
        rnd=random.Random(seed); a=[int(255*c) for c in colorsys.hsv_to_rgb(h,.55,.75)]; b=[int(255*c) for c in colorsys.hsv_to_rgb((h+.12)%1,.7,.18)]
        im=Image.new('RGB',(1,hh)); [im.putpixel((0,y),tuple(int(a[k]+(b[k]-a[k])*y/hh) for k in range(3))) for y in range(hh)]; im=im.resize((w,hh)); dr=ImageDraw.Draw(im)
        dr.ellipse([w*.6,hh*.12,w*.6+hh*.22,hh*.34],fill=(255,240,210))
        for L in range(4):
            c=tuple(int(x*(.75-L*.17)) for x in a); y0=hh*(.45+L*.13); ph=rnd.random()*9
            dr.polygon([(0,hh)]+[(x,y0+math.sin(x/w*(6+L*3)+ph)*hh*.05+math.sin(x/w*(17+L*5)+ph)*hh*.03) for x in range(0,w+1,8)]+[(w,hh)],fill=c)
        return im
    cv=scene(342,482,i); dr=ImageDraw.Draw(cv); f=ImageFont.truetype(F,30); words=t.replace('™','').replace('®','').split(); lines=[];cur=''
    for w in words:
        if dr.textlength(cur+' '+w,font=f)>310 and cur: lines.append(cur);cur=w
        else: cur=(cur+' '+w).strip()
    lines.append(cur); y=40
    for l in lines: dr.text((171-dr.textlength(l,font=f)/2,y),l,font=f,fill=(255,250,235),stroke_width=2,stroke_fill=(20,18,16)); y+=38
    cv.save(d+'/cover.jpg',quality=88); scene(1920,620,i+100).save(d+'/hero.jpg',quality=85); scene(64,64,i).save(d+'/icon.jpg')
    lg=Image.new('RGBA',(900,260),(0,0,0,0)); dl=ImageDraw.Draw(lg); s=110
    while dl.textlength(t,font=ImageFont.truetype(F,s))>860: s-=4
    dl.text((10,60),t,font=ImageFont.truetype(F,s),fill=(255,248,230,255),stroke_width=3,stroke_fill=(25,20,15,255)); lg.save(d+'/logo.png')
    pn=lambda u:d+'/p-'+hashlib.sha1(u.encode()).hexdigest()[:20]+'.img'
    if i%9!=8:
        for k in range(5):
            for q,w in (('ggvgm',510),('ggvgl_2x',1600)): scene(w,w*9//16,i*31+k).save(pn(f'https://images-1.gog-statics.com/{i}_{k}_{q}.jpg'),'JPEG',quality=82)
        scene(1200,300,i+900).save(pn(f'https://items.gog.com/x/{i}.png'),'JPEG'); scene(1200,420,i+901).save(pn(f'https://items.gog.com/x/p{i}.jpg'),'JPEG')
    m=dict(v=2,id='1',at=NOW,complete=True,art=dict(cover='cover.jpg',hero='hero.jpg',icon='icon.jpg',logo='logo.png'),summary='',description=DESC.replace('TITLE',t).replace('NUM',str(i)),features=['Single-player']+(['Co-op','Multi-player'] if i%4==0 else [])+(['Cloud saves'] if i%2 else [])+(['Controller support','Achievements'] if i%3==0 else []),tags=[['Adventure','Point-and-click','Fantasy'],['Role-playing','Turn-based','Fantasy'],['Simulation','Building','Sandbox'],['Action','FPS','Sci-fi'],['Action','Horror','Survival']][i%5],genres=[['Role-playing','Adventure','Shooter','Strategy'][i%4]],developers=['Example Studio'],publishers=['Example Publishing'],release=f'{1995+i%28}-0{1+i%9}-15T00:00:00+02:00',series=None,score=60+i%38,requirements=[dict(type='minimum',rows=[['System:','Windows 10'],['Memory:','4 GB RAM'],['Storage:','8 GB']])],links=dict(store='https://www.gog.com/en/game/x',forum='https://www.gog.com/forum/x',support='https://www.gog.com/support/x'),screens=[dict(t=f'https://images-1.gog-statics.com/{i}_{k}_ggvgm.jpg',f=f'https://images-1.gog-statics.com/{i}_{k}_ggvgl_2x.jpg') for k in range(5)],videos=[dict(id='abc',name='Trailer')],latest=[dict(name=t,lang='en',version='2.0')] if i==5 else [])
    if i in(8,33): m['art'].pop('cover'); os.remove(d+'/cover.jpg')
    if i==13: m['art'].pop('logo'); os.remove(d+'/logo.png')
    json.dump(m,open(d+'/meta.json','w'))
md5=lambda p:hashlib.md5(open(p,'rb').read()).hexdigest()
def row(p,desc,ver,typ,lang='English'):
    return dict(desc=desc,os_type=typ,lang='' if typ=='extra' else lang,version=ver,href='https://www.gog.com/downloads/x/1',md5=md5(p) if not p.endswith('.pdf') else None,name=os.path.basename(p),size=os.path.getsize(p),prev_verified=False,old_name=None,unreleased=False,md5_exempt=p.endswith('.zip'),gog_data={'size':'1 MB','headers':{'server':"it's \"x\""}},updated=None,old_updated=None,force_change=False,old_force_change=None,manualUrl='/downloads/x/1',type='game goodies' if typ=='extra' else 'installer',info=1)
def wav(p,f,s=6): subprocess.run(['ffmpeg','-y','-loglevel','error','-f','lavfi','-i',f'sine=f={f}:d={s}','-b:a','96k',p],check=True)
T=R+'/tmp'; os.makedirs(T)
for n,(nm,f) in enumerate([('01 - The Long Road',220),('02 - Lanterns',330),('03 - Below',440)]): wav(f'{T}/{nm}.mp3',f)
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','lavfi','-i','testsrc=d=4:s=640x360:r=15','-pix_fmt','yuv420p',T+'/making_of.mp4'],check=True)
Image.new('RGB',(900,1200),(240,235,220)).save(T+'/manual.pdf')
man=[]
for i,t in enumerate(titles):
    s=slug(t)+('_game' if i%7==3 and t!='Silence' else ''); d=f'{G}/{s}'; os.makedirs(d+'/!images/bg_urls/'+slug(t)+'/images-1.gog-statics.com'); art(s,t,i)
    Image.new('RGB',(400,200),(60,70,80)).save(d+'/!images/bg_urls/'+slug(t)+'/images-1.gog-statics.com/ab.jpg')
    dl=[];ex=[];dlcs=[]
    def blob(n,k): open(f'{d}/{n}','wb').write(random.randbytes(k)); return f'{d}/{n}'
    if t=='Silence':
        for f in sorted(os.listdir('/tmp/iss/out')): shutil.copy('/tmp/iss/out/'+f,d)
        b='setup_silence_1.2.2a_(12082)'; dl=[row(f'{d}/{b}.exe','Silence (Part 1 of 3)','1.2.2a','windows'),row(f'{d}/{b}-1.bin','Silence (Part 2 of 3)','1.2.2a','windows'),row(f'{d}/{b}-2.bin','Silence (Part 3 of 3)','1.2.2a','windows'),row(f'{d}/setup_silence_bonus_chapter_1.0_(12090).exe','Silence - Bonus Chapter','1.0','windows'),row(blob('patch_silence_2.1.0.3.exe',50000),'Silence (Patch 2.1.0.3)',None,'windows')]; dlcs=['Silence - Bonus Chapter']
    else:
        v=f'1.{i}'; b=f'setup_{slug(t)}_{v}_({10000+i})'; dl=[row(blob(b+'.exe',9000),t+' (Part 1 of 2)',v,'windows'),row(blob(b+'-1.bin',200000+i*20000),t+' (Part 2 of 2)',v,'windows')]
        if i==4: dl[1]['size']+=500
        if i==5: dlcs=[t+' - Soundset']; dl+=[row(blob('setup_bg2_soundset_1.0.exe',8000),dlcs[0],'1.0','windows')]; dl+=[row(blob('setup_baldurs_gate_2_classic_(99).exe',8000),"Baldur's Gate II: Complete (Original)",'2.5','windows')]
    if i%2==1 or t=='Silence':
        p=f'{d}/{slug(t)}_manual.zip'; z=zipfile.ZipFile(p,'w'); z.write(T+'/manual.pdf','Manual.pdf'); z.close(); ex.append(row(p,'manual',None,'extra'))
    if i%3==0 or t=='Silence':
        p=f'{d}/{slug(t)}_soundtrack.zip'; z=zipfile.ZipFile(p,'w'); [z.write(T+'/'+f,'Soundtrack/'+f) for f in sorted(os.listdir(T)) if f.endswith('.mp3')]; z.writestr('__MACOSX/._x','x'); z.writestr('../../evil.txt','x') if False else None; z.close(); ex.append(row(p,'soundtrack (MP3)',None,'extra'))
    if i%5==0 or t=='Silence':
        p=f'{d}/{slug(t)}_wallpapers.zip'; z=zipfile.ZipFile(p,'w')
        for n in range(4): bb=io.BytesIO(); Image.new('RGB',(1600,900),(40+n*50,70,120)).save(bb,'JPEG'); z.writestr(f'wall_{n+1}.jpg',bb.getvalue())
        z.writestr('readme.txt','Thanks for playing!\nCaf\u00e9'); z.close(); ex.append(row(p,'wallpapers',None,'extra'))
    if t in('Silence','Torchlight'): p=f'{d}/{slug(t)}_making_of.zip'; z=zipfile.ZipFile(p,'w'); z.write(T+'/making_of.mp4','making_of.mp4'); z.close(); ex.append(row(p,'making of video',None,'extra'))
    gid=1441105500 if t=='Silence' else 1207658000+i
    open(d+'/!info.txt','w').write(f"-- {t} --\n\ntitle.......... {s}\ngenre.......... Adventure\ngame id........ {gid}\nurl............ https://www.gog.com/game/{s}\n\ngame items.....:\n\n\n    standalone...:\n\n"+''.join(f"        [{r['name']}] -- {r['desc']}\n            version: {r['version']}\n" for r in dl)+"\nextras.........:\n\n"+''.join(f"    [{r['name']}] -- {r['desc']}\n" for r in ex)+"\nchangelog......:\n\nfixed stuff\n")
    if t=='STASIS': continue   # only !info.txt knows this one
    man.append(dict(id=gid,title=s,folder_name=s,long_title=t,genre='Role-playing',image_url='//images-1.gog-statics.com/ab',store_url='/game/'+s,media_type='1',rating=45,has_updates=False,bg_url='//images-1.gog-statics.com/ab',bg_urls={t:'//x/ab'},serial='',serials={t:'ABCD-1234-EFGH'} if i%11==1 else {},used_titles=[t]+dlcs,forum_url='https://www.gog.com/forum/x',changelog="<h4>1.1 (Don't panic)</h4><ul><li>Fixed {braces} and \"quotes\"</li></ul>" if i%2 else '',changelog_end=None,release_timestamp=900000000+i*1e7//1,gog_messages=[],downloads=dl,galaxyDownloads=[],sharedDownloads=[dl[0]],extras=ex))
for k in range(3): man.append(dict(id=99+k,title=f'not_yet_{k}',folder_name=f'not_yet_{k}',long_title=f'Not Yet Downloaded {k+1}',genre='',image_url=None,store_url='/x',rating=0,bg_url='',downloads=[],extras=[],used_titles=[]))
with open(R+'/GOG-Backup/Tool/gog-manifest.dat','w',encoding='utf-8') as w: print(f'# {len(man)} games',file=w); pprint.pprint(man,width=123,stream=w)
for p in('lib','pics','docs'): os.makedirs(f'{R}/{p}')
json.dump({k:dict(played=p,last=1797500000000-l*86400000) for k,p,l in((slug('Stardew Valley'),412000,0),(slug('Moonlighter'),38000,1),(slug('Terraria'),99000,4),(slug('Hacknet'),7200,20),(slug('Cat Quest II'),900,60))}|{'_collections':['Cozy games','Point and click'],slug('Stardew Valley'):dict(played=412000,last=1797500000000,fav=True,cols=['Cozy games']),slug('Silence'):dict(cols=['Point and click'])},open(R+'/data/state.json','w'))

json.dump([dict(k=slug(a),t=NOW-int(d*864e5)-7200000,s=s_) for a,d,s_ in(('Stardew Valley',0,7200),('Stardew Valley',1,10800),('Moonlighter',1,3600),('Terraria',4,5400),('Stardew Valley',6,14400),('Hacknet',9,1800))],open(R+'/data/sessions.json','w'))

def mem(*r): return [dict(title=t,year=y,slugs=[sl] if sl else [],steam=[],pc=pc,side=sd,img=im,store=st) for t,y,sl,pc,sd,im,st in r]
P=lambda n:f'https://images.gog.com/{n}_glx_vertical_cover.jpg'
ser=[dict(id='Q1',name='Fallout',members=mem(('Fallout',1997,'',True,False,None,None),('Fallout 2',1998,'fallout_2',True,False,None,None),('Fallout Tactics: Brotherhood of Steel',2001,'fallout_tactics',True,False,P('a'),'https://www.gog.com/en/game/fallout_tactics'),('Fallout: Brotherhood of Steel',2004,'',False,False,P('b'),None),('Fallout 3',2008,'',True,False,None,None),('Fallout 3: Mothership Zeta',2009,'',True,True,None,None),('Fallout: New Vegas',2010,'',True,False,P('c'),'https://www.gog.com/x'),('Fallout 76',2018,'',True,False,None,None),('Fallout 5',2031,'',True,False,None,None))),
 dict(id='Q2',name="Baldur's Gate",members=mem(("Baldur's Gate",1998,'',True,False,P('d'),None),("Baldur's Gate: Enhanced Edition",2012,'baldurs_gate_enhanced_edition',True,False,None,None),("Baldur's Gate II: Enhanced Edition",2013,'',True,False,None,None),("Baldur's Gate 3",2023,'baldurs_gate_iii',True,False,P('e'),'https://www.gog.com/bg3'))),
 dict(id='Q3',name='Ultima',members=mem(('Ultima I: The First Age of Darkness',1981,'',True,False,None,None),('Ultima II: The Revenge of the Enchantress',1982,'',True,False,None,None)))]
json.dump(dict(v=1,at=NOW,keys='x',list=ser),open(R+'/data/series.json','w'))
os.makedirs(ART+'/_series',exist_ok=True)
for n,i in zip('abcde',range(5)):
    src=os.listdir(ART)[0]; im=Image.new('RGB',(342,482),tuple(int(255*c) for c in colorsys.hsv_to_rgb(i/5,.6,.6))); ImageDraw.Draw(im).ellipse([90,160,250,320],fill=(250,240,220)); im.save(ART+'/_series/p-'+hashlib.sha1(P(n).encode()).hexdigest()[:20]+'.img','JPEG')
print(len(titles),'games')
