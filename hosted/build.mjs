import fs from 'node:fs';const read=p=>fs.readFileSync(p,'utf8'),team=JSON.parse(read('team.json')),roles={};
for(const a of team){const k='kits/'+a.kit;if(JSON.parse(read(k+'/.installed.json')).slug!==a.kit)throw Error('Receipt mismatch');roles[a.kit]=read(k+'/ROLE.md').slice(0,800);}
const googleSetup=read('google/HostedLedger.gs');
const assets={'/':['text/html;charset=utf-8',read('public/index.html')],'/app.js':['text/javascript',read('public/app.js')],'/style.css':['text/css',read('public/style.css')]};
fs.mkdirSync('dist/server',{recursive:true});fs.writeFileSync('dist/server/index.js','const googleSetup='+JSON.stringify(googleSetup)+';\nconst team='+JSON.stringify(team)+',roles='+JSON.stringify(roles)+',assets='+JSON.stringify(assets)+';\n'+read('worker/core.js')+read('worker/http.js'));
