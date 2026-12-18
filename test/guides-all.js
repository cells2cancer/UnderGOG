// Makes the offline guide for every game in our list, and checks each one holds together.
const fs=require('fs'),assert=require('assert'),D='/tmp/ug-all';fs.rmSync(D,{recursive:true,force:true});fs.mkdirSync(D+'/art',{recursive:true});const meta=require('../main/meta'),G=require('../main/guides');
(async()=>{meta.init(D+'/art',async()=>{throw new Error('offline')});await G.init(D,async()=>{throw new Error('offline')});let n=0,big=0;
 for(const [key] of G.lookup()){const g={key,id:key==='dont_starve'?'1207659210':'x',title:key.replace(/_/g,' '),extras:[]};await G.make(g,0);const h=fs.readFileSync(G.file(key),'utf8');
  for(const id of['start','play','controls','cheats','install','fix','credit'])assert(h.includes(`<section id="${id}"`),key+' '+id);
  assert(!/undefined|\[object|NaN/.test(h.replace(/<script>[\s\S]*<\/script>/,'').replace(/base64,[^)"]+/g,'')),key+' has a hole');const left=h.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,' ').match(/\*\*|^#+ /m);assert(!left,key+' leftover marks');
  for(const m of h.matchAll(/href="#([^"]+)"/g))assert(h.includes(`id="${m[1]}"`),key+' dead link '+m[1]);n++;big=Math.max(big,h.length)}
 console.log('ALL GUIDES OK',n,'biggest',big);process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});
