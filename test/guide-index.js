// The guides can be read with no UnderGOG at all: the offline folder gets one page that lists them, with links that work from that folder.
const fs=require('fs'),path=require('path'),assert=require('assert'),D='/tmp/ug-idx';fs.rmSync(D,{recursive:true,force:true});
const data=D+'/data',out=D+'/drive/UnderGOG Offline Install';fs.mkdirSync(data+'/art/riven',{recursive:true});fs.mkdirSync(data+'/art/myst_3',{recursive:true});fs.mkdirSync(data+'/art/no_guide',{recursive:true});fs.mkdirSync(D+'/drive',{recursive:true});
fs.writeFileSync(data+'/art/riven/guide.html','<html>RIVEN GUIDE<section id="wiki">steps</section></html>');fs.writeFileSync(data+'/art/myst_3/guide.html','<html>MYST</html>');fs.writeFileSync(data+'/art/no_guide/cover.jpg','x');
fs.writeFileSync(data+'/guides.json',JSON.stringify({riven:{walk:3,stage:2},myst_3:{walk:0,stage:2}}));fs.writeFileSync(data+'/library.json',JSON.stringify([{key:'riven',title:'Riven <1997> & "more"'},{key:'myst_3',title:'Myst III: Exile'},{key:'no_guide',title:'No Guide Yet'}]));
const keep=require('../main/keep'),index=require('../main/guideindex');
(async()=>{await keep.init({data,who:'server',pc:'a',tell:()=>{}});await keep.put({dir:out});await keep.save();
 const f=path.join(out,index.NAME);assert(fs.existsSync(f),'the list is in the folder');const h=fs.readFileSync(f,'utf8');
 assert(/Riven &lt;1997&gt; &amp; &quot;more&quot;/.test(h)&&/Myst III: Exile/.test(h)&&!/No Guide Yet/.test(h),'only games that have a guide, names shown safely');assert(h.indexOf('Myst III')<h.indexOf('Riven'),'A to Z');
 for(const m of h.matchAll(/href="([^"#]+)(#wiki)?"/g))assert(fs.existsSync(path.join(out,decodeURI(m[1]))),'every link leads to a file that is there: '+m[1]);
 assert.equal((h.match(/#wiki"/g)||[]).length,1,'only a game that has a walkthrough gets the Walkthrough button');assert(/Riven[^\n]*#wiki"/.test(h)&&!/Myst III[^\n]*Walkthrough/.test(h));
 assert(/RIVEN GUIDE/.test(fs.readFileSync(path.join(out,'Server/art/riven/guide.html'),'utf8')));assert(!/<script[^>]+src=|<link/.test(h),'the list needs nothing but itself');
 assert(/Game guides\.html/.test(fs.readFileSync(path.join(out,'START HERE.txt'),'utf8')));
 console.log('GUIDE INDEX OK');process.exit(0)})().catch(e=>{console.error(e);process.exit(1)});
