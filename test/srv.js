// A server without its window, for tests.
const fs=require('fs');const M='../main/';const R='/tmp/fx',D=R+'/data-srv';const meta=require(M+'meta'),inno=require(M+'inno'),extras=require(M+'extras'),{Library}=require(M+'library'),{Server}=require(M+'server');
(async()=>{if(!process.argv.includes('keep')){fs.rmSync(D,{recursive:true,force:true});fs.cpSync(R+'/data',D,{recursive:true});fs.rmSync(D+'/state.json',{force:true})}
meta.init(D+'/art',async u=>{if(/wikidata/.test(u))throw new Error('x');return/\.(jpg|png)/.test(u)?{ok:true,status:200,arrayBuffer:async()=>Buffer.from(u.padEnd(300,'x'))}:{ok:false,status:404}});inno.init('innoextract',D+'/store');extras.init(D+'/extras');
let srv;const lib=new Library(D,()=>srv&&srv.bump());lib.headless=true;await lib.open({roots:[R+'/GOG-Backup']});const f=D+'/server.json';const cfg=fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):{id:'srv-1',name:'GAMES-PC',code:'123456',devices:[]};
srv=new Server(lib,cfg,async()=>fs.writeFileSync(f,JSON.stringify(cfg)),()=>{});await srv.start();await lib.scan();while(lib.keeping)await new Promise(r=>setTimeout(r,50));console.log('READY '+srv.port);
process.on('message',async m=>{if(m==='scan'){await lib.scan({quiet:true});while(lib.keeping)await new Promise(r=>setTimeout(r,50));process.send('scanned')}if(m==='cut')srv.http.closeAllConnections()})})();
