import cairocffi as C, math, random, colorsys
from PIL import Image, ImageFilter
# sky top, sky low, light, far, near, kind, font, weight
STY=[('#1b1f4b','#e8875a','#ffd9a0','#5a3f6b','#120f22','forest','Cinzel,Cardo,FreeSerif',1),('#0f3a4a','#9fd8cf','#fff6dc','#3f8f94','#08222b','sea','Bitter',1),('#7a3b2a','#f3c98b','#fff0cf','#a8623f','#2a1410','peaks','Cardo',1),('#160b33','#e0468f','#7ef0ff','#4b1f78','#0a0518','city','Archivo Black',1),('#23405e','#cfe3ee','#ffffff','#7fa2bb','#13222f','castle','Crimson Text',1),('#2f6f5a','#f6dd8d','#fffbe0','#5c9a5f','#173a2b','hills','Comic Relief',1),('#134b6b','#f2b36b','#fff1cf','#2d7c93','#08222f','sea','DM Sans',1),('#3b2153','#d790b8','#fbe6ff','#7a4b8b','#190b26','forest','Crimson Text',1),('#05060f','#25407a','#bfe2ff','#1b2a56','#03040a','space','Archivo Black',1),('#3a2415','#d99a4e','#ffe9bd','#80522d','#170d07','city','Cardo',1),('#8a3c1f','#f9c66e','#fff5d6','#c9763a','#3a160c','dunes','Archivo Black',1),('#5b2230','#e9b08f','#fff0e0','#93504f','#220b12','castle','Bitter',1),('#0d2b2e','#6fb09a','#eafff0','#2f6a60','#061413','forest','Fira Sans',1),('#1a1c2c','#7a86b8','#f0f2ff','#3c4470','#0a0b13','castle','FreeSerif',1),('#3d0d14','#ff7a3c','#ffe08a','#8f2a22','#170407','peaks','Archivo Black',1),('#2a5a80','#ffd9c2','#ffffff','#6f95b0','#122a3d','light','DM Sans',1),('#182a44','#8fb2d9','#fff3c9','#48678f','#0a121f','cabin','Bitter',1),('#1d1147','#8a6cff','#ffe2ff','#3f2a95','#0c0620','space','DM Sans',1),('#334a2b','#dfe29c','#fffde0','#6f8a4c','#16230f','castle','Cardo',1),('#1b0f2e','#ff9b54','#fff2b0','#5b2f63','#0c0616','city','Bitter',1),('#20303b','#a9bcc2','#f4fbff','#566f7a','#0c151a','sea','Archivo Black',1),('#060b1c','#39507f','#ffffff','#1e2d55','#03050d','space','Fira Sans',1),('#20594f','#f3e0a0','#fffdf0','#4a8d72','#0e2a25','hills','Comic Relief',1),('#262032','#a58fb0','#f7e9ff','#574a69','#0f0c16','castle','FreeSerif',1),('#4a1410','#ff9a3d','#fff0b5','#a3371f','#1c0605','dunes','Archivo Black',1),('#2c3d5c','#e6b9a4','#fff5ec','#66789a','#121b2c','forest','Crimson Text',1),('#081a2c','#3f9fb0','#d8ffff','#1c5468','#030b14','space','DM Sans',1),('#4c4a2e','#efcf8f','#fffbe6','#8c8352','#1f1d10','hills','Cardo',1)]
hx=lambda h:tuple(int(h[i:i+2],16)/255 for i in(1,3,5)); mix=lambda a,b,t:tuple(x+(y-x)*t for x,y in zip(a,b))
def ridge(r,w,y,amp,rough,step=6):
    ph=[(r.random()*9,r.uniform(.6,1.4)) for _ in range(6)]
    return [(x,y+sum(math.sin(x/w*(3+k*rough*2.3)*q+p)*amp/(k+1) for k,(p,q) in enumerate(ph))) for x in range(0,w+step,step)]
def paint(i,n,W,H,title=None):
    r=random.Random(i*97+n*13); top,low,light,far,near,kind,font,_=STY[i%len(STY)]; top,low,light,far,near=map(hx,(top,low,light,far,near))
    if n>1: t=(n%4)*.12; top,low=mix(top,near,t),mix(low,far,t*.8)
    s=C.ImageSurface(C.FORMAT_RGB24,W,H); c=C.Context(s); U=H/482 if H>=W else H/420
    g=C.LinearGradient(0,0,0,H*.75); g.add_color_stop_rgb(0,*top); g.add_color_stop_rgb(.55,*mix(top,low,.55)); g.add_color_stop_rgb(1,*low); c.set_source(g); c.paint()
    cx,cy=W*r.uniform(.28,.72),H*r.uniform(.3,.46); R=H*r.uniform(.07,.12)
    for _ in range(160 if kind in('space','city','castle') else 45):
        c.set_source_rgba(*light,r.uniform(.15,.85)); c.arc(r.random()*W,r.random()*H*.55,r.uniform(.4,1.4)*U,0,7); c.fill()
    g=C.RadialGradient(cx,cy,R*.6,cx,cy,H*.6); g.add_color_stop_rgba(0,*light,.65); g.add_color_stop_rgba(.35,*light,.18); g.add_color_stop_rgba(1,*light,0); c.set_source(g); c.paint()
    if kind=='space':
        R*=2.3; g=C.RadialGradient(cx-R*.4,cy-R*.4,R*.1,cx,cy,R); g.add_color_stop_rgb(0,*light); g.add_color_stop_rgb(.5,*low); g.add_color_stop_rgb(1,*mix(top,near,.4)); c.set_source(g); c.arc(cx,cy,R,0,7); c.fill()
        c.save(); c.translate(cx,cy); c.rotate(-.35); c.scale(1,.24); c.set_source_rgba(*light,.75); c.set_line_width(R*.1); c.arc(0,0,R*1.65,-.35,3.5); c.stroke(); c.set_source_rgba(*light,.3); c.set_line_width(R*.16); c.arc(0,0,R*1.95,-.3,3.45); c.stroke(); c.restore()
    else: c.set_source_rgb(*light); c.arc(cx,cy,R,0,7); c.fill()
    def land(y,col,amp,rough):
        p=ridge(r,W,y,amp,rough); c.move_to(0,H)
        for a,b in p: c.line_to(a,b)
        c.line_to(W,H); c.close_path(); g=C.LinearGradient(0,y-amp*2,0,min(H,y+H*.22)); g.add_color_stop_rgb(0,*col); g.add_color_stop_rgb(1,*mix(col,low,.28)); c.set_source(g); c.fill(); return p
    at=lambda p,x:min(p,key=lambda q:abs(q[0]-x))[1]
    L=3 if kind in('sea','light') else 4
    for k in range(L):
        t=k/(L); col=mix(mix(far,low,.45),near,t**.8); y=H*(.5+.12*k); p=land(y,col,H*(.05 if kind in('peaks',) else .028)*(1.5-t*.6),3 if kind=='peaks' else 1.2)
        if kind in('forest','cabin','hills') and k:
            for _ in range(int(W/(13*U)*(1.1-.2*k)*(.35 if kind=='hills' else 1))):
                x=r.random()*W; h=U*r.uniform(22,44)*(.6+k*.38); b=at(p,x)+3; c.set_source_rgb(*mix(col,near,.25))
                if kind=='hills': c.arc(x,b-h*.5,h*.34,0,7); c.fill(); c.rectangle(x-h*.04,b-h*.3,h*.08,h*.35); c.fill()
                else:
                    for q in range(4): c.move_to(x,b-h+h*.2*q); c.line_to(x-h*(.1+.06*q),b-h+h*(.36+.215*q)); c.line_to(x+h*(.1+.06*q),b-h+h*(.36+.215*q)); c.close_path(); c.fill()
        if kind=='city':
            x=0
            while x<W:
                w=U*r.uniform(14,34)*(.7+k*.25); h=U*r.uniform(30,120)*(1-.16*k); b=at(p,x); c.set_source_rgb(*mix(col,near,.2)); c.rectangle(x,b-h,w,h+H); c.fill()
                if k>0:
                    for yy in range(int(h/(8*U))):
                        for xx in range(int(w/(7*U))):
                            if r.random()<.34: c.set_source_rgba(*light,r.uniform(.35,.95)); c.rectangle(x+(xx*7+2.5)*U,b-h+(yy*8+4)*U,2.8*U,3.6*U); c.fill()
                x+=w+U*r.uniform(0,7)
        if kind=='castle' and k==1:
            x0=W*r.uniform(.3,.62); b=at(p,x0)+6*U; c.set_source_rgb(*mix(col,near,.65))
            for dx,w,h in((-46,16,66),(-30,60,34),(-12,20,104),(18,15,78),(36,12,56)):
                c.rectangle(x0+dx*U,b-h*U,w*U,h*U+30*U); c.fill()
                if w<25: c.move_to(x0+(dx-3)*U,b-h*U); c.line_to(x0+(dx+w/2)*U,b-(h+w*1.5)*U); c.line_to(x0+(dx+w+3)*U,b-h*U); c.close_path(); c.fill()
            c.set_source_rgb(*light)
            for dx,h in((-39,50),(-3,82),(-3,60),(24,62),(-16,18),(10,18)): c.rectangle(x0+dx*U,b-h*U,3*U,6*U); c.fill()
        if kind=='cabin' and k==2:
            x=W*r.uniform(.35,.6); b=at(p,x)+2*U; c.set_source_rgb(*mix(near,far,.15)); c.rectangle(x-24*U,b-26*U,48*U,30*U); c.fill(); c.set_source_rgb(*mix(light,low,.35)); c.move_to(x-32*U,b-24*U); c.line_to(x,b-50*U); c.line_to(x+32*U,b-24*U); c.close_path(); c.fill(); c.set_source_rgb(1,.85,.45); c.rectangle(x-14*U,b-18*U,10*U,10*U); c.rectangle(x+5*U,b-18*U,10*U,10*U); c.fill()
    if kind in('sea','light'):
        y=H*.66; g=C.LinearGradient(0,y,0,H); g.add_color_stop_rgb(0,*mix(low,far,.3)); g.add_color_stop_rgb(1,*near); c.set_source(g); c.rectangle(0,y,W,H); c.fill()
        for _ in range(int(150)):
            q=r.random()**1.6; yy=y+(H-y)*q; sp=(R*.5+q*R*1.6); c.set_source_rgba(*light,r.uniform(.12,.6)*(1-q*.6)); c.rectangle(cx+r.uniform(-sp,sp),yy,U*r.uniform(6,34)*(.5+q),U*1.3); c.fill()
        if kind=='sea':
            x,b=W*(.3 if cx>W/2 else .68),y+26*U; c.set_source_rgb(*near); c.move_to(x-34*U,b-8*U); c.line_to(x+36*U,b-8*U); c.line_to(x+24*U,b+7*U); c.line_to(x-24*U,b+7*U); c.close_path(); c.fill(); c.rectangle(x-1*U,b-74*U,2.4*U,68*U); c.fill(); c.set_source_rgb(*mix(light,low,.25)); c.move_to(x+4*U,b-70*U); c.curve_to(x+34*U,b-50*U,x+34*U,b-28*U,x+4*U,b-14*U); c.close_path(); c.fill(); c.move_to(x-4*U,b-60*U); c.line_to(x-26*U,b-14*U); c.line_to(x-4*U,b-14*U); c.close_path(); c.fill()
        else:
            x,b=W*(.28 if cx>W/2 else .7),y+10*U; c.set_source_rgb(*near); c.arc(x,b+26*U,48*U,0,7); c.fill(); c.set_source_rgb(*light); c.move_to(x-11*U,b-12*U); c.line_to(x-7*U,b-100*U); c.line_to(x+7*U,b-100*U); c.line_to(x+11*U,b-12*U); c.close_path(); c.fill(); c.set_source_rgb(.8,.25,.2); c.rectangle(x-9.2*U,b-58*U,18.4*U,16*U); c.fill(); c.rectangle(x-8*U,b-112*U,16*U,12*U); c.fill()
            g=C.LinearGradient(x,0,x-W*.6,0); g.add_color_stop_rgba(0,1,.95,.7,.6); g.add_color_stop_rgba(1,1,.95,.7,0); c.set_source(g); c.move_to(x,b-106*U); c.line_to(x-W*.6,b-170*U); c.line_to(x-W*.6,b-70*U); c.close_path(); c.fill()
    if kind=='dunes' and n!=1 or kind=='hills':
        x,b=W*r.uniform(.35,.65),H*.86; c.set_source_rgb(*near); c.arc(x,b-25*U,4.5*U,0,7); c.fill(); c.move_to(x-5*U,b-20*U); c.line_to(x+5*U,b-20*U); c.line_to(x+8*U,b+5*U); c.line_to(x-8*U,b+5*U); c.close_path(); c.fill()
    g=C.LinearGradient(0,H*.7,0,H); g.add_color_stop_rgba(0,*near,0); g.add_color_stop_rgba(1,*near,.75); c.set_source(g); c.paint()
    if title:
        g=C.LinearGradient(0,0,0,H*.5); g.add_color_stop_rgba(0,*mix(top,near,.6),.75); g.add_color_stop_rgba(1,*top,0); c.set_source(g); c.paint(); words(c,title,font,W*.5,H*.075,W*.86,light,H*.3,None)
    s.flush(); im=Image.frombuffer('RGBA',(W,H),bytes(s.get_data()),'raw','BGRA',s.get_stride(),1).convert('RGB')
    nz=Image.effect_noise((W,H),9).convert('L'); return Image.blend(im,Image.merge('RGB',[nz]*3),.035)
def words(c,t,font,cx,y,w,col,mh,left):
    fam=font.split(',')[0]; up=fam in('Archivo Black','DM Sans','Fira Sans'); t=t.upper() if up else t; ws=t.split(); c.select_font_face(fam,C.FONT_SLANT_NORMAL,C.FONT_WEIGHT_BOLD); best=None
    for k in range(1,len(ws)+1):
        import itertools
        for cut in itertools.combinations(range(1,len(ws)),k-1):
            b=[0,*cut,len(ws)]; ls=[' '.join(ws[b[q]:b[q+1]]) for q in range(k)]; c.set_font_size(100); m=max(c.text_extents(l)[2] for l in ls); z=min(100*w/m,mh/(k*1.02),w*.24)
            if not best or z>best[0]*1.02: best=(z,ls)
    z,ls=best; c.set_font_size(z); y+=z*.8
    for l in ls:
        e=c.text_extents(l); x=left if left is not None else cx-e[2]/2-e[0]
        c.move_to(x+z*.03,y+z*.04); c.set_source_rgba(0,0,0,.4); c.show_text(l); c.move_to(x,y); c.set_source_rgb(*col); c.show_text(l); y+=z*1.02
def logo(i,t):
    W,H=900,260; s=C.ImageSurface(C.FORMAT_ARGB32,W,H); c=C.Context(s); st=STY[i%len(STY)]; words(c,t,st[6],0,6,W-30,mix(hx(st[2]),(1,1,1),.4),H-30,8); s.flush()
    im=Image.frombuffer('RGBa',(W,H),bytes(s.get_data()),'raw','BGRa',s.get_stride(),1).convert('RGBA'); return im
if __name__=='__main__':
    names=['Lantern Hollow','Harbor of Glass','The Last Cartographer','Neon Ferry','Frostwick Keep','Orchard Keepers','Saltwind','Moths and Monarchs','Hollow Star',"The Clockmaker's Debt",'Duneborn','Little Tin Army','Pinewatch','Below the Bell Tower','Emberline','Paper Lighthouse','Cabin Forty','Gravity Garden','Crown of Thistles','Night Market','Iron Tide','A Quiet Orbit','Riverfolk','The Seventh Lock','Cinder Rally','Wren & Raven','Starling Station','Old Roads']
    o=Image.new('RGB',(8*210,4*300+320)); 
    for i,n in enumerate(names): o.paste(paint(i,0,342,482,n).resize((206,290)),((i%8)*210,(i//8)*300))
    o.paste(paint(0,1,1920,620).resize((990,320)),(0,1200)); o.paste(paint(3,3,1600,900).resize((569,320)),(1000,1200)); o.save('/tmp/demoart.png')
