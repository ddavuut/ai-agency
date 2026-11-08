import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const team=JSON.parse(readFileSync(join(root,'team.json')));
const contracts=new Map();
for(const agent of team){
  const kit=join(root,'kits',agent.kit);
  const receipt=JSON.parse(readFileSync(join(kit,'.installed.json')));
  if(receipt.slug!==agent.kit) throw Error('Kit mismatch for '+agent.role);
  contracts.set(agent.id,readFileSync(join(kit,'ROLE.md'),'utf8').slice(0,800));
}
const data=resolve(process.env.DATA_DIR||join(root,'data'));
mkdirSync(data,{recursive:true});
const db=new DatabaseSync(join(data,'ops.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY,title TEXT,description TEXT,agent TEXT,assignedBy TEXT,priority TEXT,deadline TEXT,status TEXT,created TEXT,updated TEXT,completed TEXT,output TEXT,reason TEXT,facts TEXT,parent INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,task INTEGER,status TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,agent TEXT,role TEXT,body TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS outbox(id INTEGER PRIMARY KEY,payload TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);`);
const now=()=>new Date().toISOString();
const day=(date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Riga',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const all=()=>db.prepare('SELECT * FROM tasks ORDER BY id DESC').all();
const get=id=>db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
const agentBy=id=>team.find(a=>a.id===id);
function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
function record(id){
  const t=get(id);
  db.prepare('INSERT INTO events(task,status,at) VALUES(?,?,?)').run(id,t.status,t.updated);
  db.prepare('INSERT INTO outbox(payload) VALUES(?)').run(JSON.stringify(t));
}
function create({title,description,agent,priority,deadline,facts={},parent=null},by='Boss'){
  if(!agentBy(agent)||!['Low','Normal','High','Urgent'].includes(priority)||!title?.trim()||!description?.trim()||!Number.isFinite(Date.parse(deadline)))throw Error('Enter a title, description, employee, priority and deadline.');
  if(typeof facts!=='object'||facts===null||Array.isArray(facts))throw Error('Event facts must be an object.');
  const stamp=now();
  const id=Number(db.prepare('INSERT INTO tasks(title,description,agent,assignedBy,priority,deadline,status,created,updated,completed,output,reason,facts,parent) VALUES(?,?,?,?,?,?,?, ?,?,?,?,?,?,?)').run(title.trim(),description.trim(),agent,by,priority,new Date(deadline).toISOString(),'Queued',stamp,stamp,null,'','',JSON.stringify(facts),parent).lastInsertRowid);
  record(id);return id;
}
function setStatus(id,status,output='',reason=''){
  const stamp=now();db.prepare('UPDATE tasks SET status=?,updated=?,completed=?,output=?,reason=? WHERE id=?').run(status,stamp,status==='Completed'?stamp:null,output,reason,id);record(id);
}
function conflict(f){
  if(!f.soundcheck||!f.delivery)return 'Both soundcheck and delivery date/time are required.';
  const times=[f.soundcheck,f.delivery].map(Date.parse);
  if(times.some(x=>!Number.isFinite(x)))return 'Invalid event timestamp.';
  const late=(times[1]-times[0])/60000;
  return late>0?`${f.item||'Equipment'} arrives ${late} minutes after soundcheck. Confirm an earlier delivery or reschedule soundcheck.`:'';
}
async function model(agent,prompt){
  const base=process.env.OLLAMA_URL||'http://127.0.0.1:11434';
  const r=await fetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(180000),body:JSON.stringify({model:process.env.OLLAMA_MODEL||'qwen3:4b',stream:false,think:false,messages:[{role:'system',content:'You are '+agent.role+'. '+agent.job+'. The installed base kit below is background only. Your current job is live event operations. Use only supplied facts. Never claim external communications or bookings. Identify missing information.\n'+contracts.get(agent.id)},{role:'user',content:prompt}]})});
  if(!r.ok)throw Error('Ollama HTTP '+r.status);
  const answer=(await r.json()).message?.content?.trim();if(!answer)throw Error('Empty model response');return answer;
}
async function work(t){
  transaction(()=>setStatus(t.id,'In Progress'));
  try{
    const f=JSON.parse(t.facts);
    if(t.agent==='manager'){
      const specialist=f.check==='soundcheck'?'equipment':team.find(a=>a.id!=='manager'&&t.description.toLowerCase().includes(a.role.toLowerCase()))?.id||'readiness';
      transaction(()=>{
        const child=create({...t,agent:specialist,parent:t.id,facts:f},'Project Manager');
        setStatus(t.id,'Completed','Assigned task #'+child+' to '+agentBy(specialist).role+'.');
      });return;
    }
    if(f.check==='soundcheck'&&['equipment','schedule','readiness'].includes(t.agent)){
      const reason=conflict(f);
      transaction(()=>setStatus(t.id,reason?'Blocked':'Completed',reason?'':'Delivery is scheduled by soundcheck.',reason));return;
    }
    const output=await model(agentBy(t.agent),JSON.stringify({title:t.title,instructions:t.description,event:f}));
    transaction(()=>setStatus(t.id,'Completed',output));
  }catch(e){transaction(()=>setStatus(t.id,'Blocked','','Worker could not complete this task: '+e.message));}
}
transaction(()=>{for(const t of all().filter(t=>t.status==='In Progress'))setStatus(t.id,'Queued');});
let working=false;
setInterval(async()=>{if(working)return;const t=db.prepare("SELECT * FROM tasks WHERE status='Queued' ORDER BY id LIMIT 1").get();if(!t)return;working=true;try{await work(t);}finally{working=false;}},500);
function reports(period='daily'){
  const today=day(new Date()),start=new Date();start.setUTCDate(start.getUTCDate()-(period==='weekly'?6:0));
  const since=day(start),tasks=all(),recent=tasks.filter(t=>day(new Date(t.created))>=since);
  const members=team.map(a=>{
    const owned=tasks.filter(t=>t.agent===a.id), finished=owned.filter(t=>t.completed&&day(new Date(t.completed))>=since);
    const tracked=owned.filter(t=>t.updated&&day(new Date(t.updated))>=since&&['Completed','Blocked'].includes(t.status));
    return {...a,done:finished.length,pending:owned.filter(t=>t.status!=='Completed').length,average:finished.length?Math.round(finished.reduce((s,t)=>s+(Date.parse(t.completed)-Date.parse(t.created))/1000,0)/finished.length):null,kpiCount:a.id==='manager'?tasks.filter(t=>t.parent&&t.status==='Blocked'&&day(new Date(t.updated))>=since).length:tracked.length,active:owned.find(t=>t.status==='In Progress')?.title||'',today:owned.filter(t=>t.completed&&day(new Date(t.completed))===today).length};
  });
  return {period,since,total:recent.length,blocked:tasks.filter(t=>t.status==='Blocked').length,members};
}
function nextDeadline(tomorrow=false){const d=new Date();d.setDate(d.getDate()+(tomorrow?1:0));d.setHours(23,59,0,0);return d.toISOString();}
async function answer(agent,msg){
  const rows=all().filter(t=>agent==='manager'||t.agent===agent),q=msg.toLowerCase();
  const match=msg.match(/^assign(?: a new)? task to (.+?):\s*(.+)$/i);
  if(match){const a=team.find(a=>[a.id,a.role,a.name].some(x=>x.toLowerCase()===match[1].trim().toLowerCase()));
    if(!a)return 'Choose an operations employee: '+team.map(a=>a.role).join(', ');
    const id=transaction(()=>create({title:match[2],description:match[2],agent:a.id,priority:'Normal',deadline:nextDeadline(/tomorrow/i.test(msg))},agentBy(agent).role));return 'Created task #'+id+' for '+a.role+'.';}
  if(/block|stuck/.test(q)){const b=rows.filter(t=>t.status==='Blocked');return b.length?b.map(t=>'#'+t.id+' '+t.title+' — '+t.reason).join('\n'):'No blocked tasks.';}
  if(/most|top employee/.test(q)){const ranking=reports('weekly').members.filter(a=>agent==='manager'||a.id===agent).sort((a,b)=>b.done-a.done);return ranking[0].done?ranking.filter(a=>a.done===ranking[0].done).map(a=>a.role+' ('+a.done+')').join(', ')+' in the last seven days.':'No completions in the last seven days.';}
  if(/posts?|leads?|sales team/.test(q))return 'This operations agency tracks event tasks. No sales leads or published posts are recorded.';
  if(/running|progress|active|queued/.test(q))return rows.filter(t=>t.status==='In Progress').length+' in progress, '+rows.filter(t=>t.status==='Queued').length+' queued.';
  const id=q.match(/#(\d+)/);if(id){const t=rows.find(t=>t.id===Number(id[1]));return t?'#'+t.id+' '+t.status+' — '+(t.reason||t.output||t.title):'No matching task in this view.';}
  if(/status|work|tasks|today/.test(q)){const r=/today/.test(q)?rows.filter(t=>day(new Date(t.updated))===day(new Date())):rows;return r.map(t=>'#'+t.id+' '+t.title+' — '+t.status).join('\n')||'No tasks in this view.';}
  try{return await model(agentBy(agent),'Answer from these stored task records only. If unavailable, say so.\n'+JSON.stringify(rows.slice(0,50))+'\nQuestion: '+msg);}catch{return 'The language model is unavailable. I can still report blocked or running tasks, look up a task by #ID, or assign a task.';}
}
let syncing=false, syncError='';
async function sendGoogle(payload){
 const url=new URL(process.env.GOOGLE_BRIDGE_URL);
 if(url.origin!=='https://script.google.com'||!/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname))throw Error('Invalid Google deployment URL.');
 const r=await fetch(url,{method:'POST',body:JSON.stringify({...payload,key:process.env.GOOGLE_BRIDGE_KEY}),signal:AbortSignal.timeout(45000)});
 if(!r.ok||!(await r.json()).ok)throw Error('Google bridge rejected the request.');
}
setInterval(async()=>{
 if(syncing||!process.env.GOOGLE_BRIDGE_URL||!process.env.GOOGLE_BRIDGE_KEY)return;
 syncing=true;try{
  const batch=db.prepare('SELECT * FROM outbox ORDER BY id LIMIT 100').all();
  if(batch.length){await sendGoogle({type:'tasks',tasks:batch.map(x=>JSON.parse(x.payload))}); db.prepare('DELETE FROM outbox WHERE id<=?').run(batch.at(-1).id);}
  const date=day(new Date()),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Riga',hour:'2-digit'}).format(new Date()));
  if(hour>=18&&db.prepare("SELECT value FROM settings WHERE key='daily'").get()?.value!==date){
    const daily=reports(),list=all().filter(t=>t.status!=='Completed'||day(new Date(t.completed))===date);
    await sendGoogle({type:'email',date,body:list.map(t=>'#'+t.id+' '+t.status+' | '+t.title+' '+t.reason).join('\n')+'\n\n'+daily.members.map(a=>a.role+' | '+a.kpi+': '+a.kpiCount).join('\n')});
    db.prepare("INSERT OR REPLACE INTO settings VALUES('daily',?)").run(date);
  }syncError='';
 }catch(e){syncError=e.message;}finally{syncing=false;}
},10000);
const token=()=>randomBytes(32).toString('hex'),sessions=new Map(),limits=new Map();
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8080);
if(!process.env.BOSS_PASSWORD&&!['127.0.0.1','localhost'].includes(host))throw Error('Set BOSS_PASSWORD before hosting.');
const password=process.env.BOSS_PASSWORD||token().slice(0,16);
if(!process.env.BOSS_PASSWORD)console.log('Local Boss password: '+password);
const digest=s=>createHash('sha256').update(s).digest();
const response=(res,status,body,type='application/json')=>res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(type==='application/json'?JSON.stringify(body):body);
async function body(req){let size=0,chunks=[];for await(const c of req){size+=c.length;if(size>32000)throw Error('Request too large');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString()||'{}');}
const site=http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://localhost'),p=url.pathname;
 if(req.method==='GET'&&['/','/app.js','/style.css'].includes(p)){const file=p==='/'?'index.html':p.slice(1);return response(res,200,readFileSync(join(root,'public',file)),p==='/'?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':'text/css');}
 if(req.method==='POST'&&(!req.headers['content-type']?.startsWith('application/json')||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)))return response(res,403,{error:'Invalid origin or content type.'});
 const id=(req.headers.cookie||'').match(/(?:^|; *)boss=([a-f0-9]+)/)?.[1];
 if(p==='/api/login'&&req.method==='POST'){
   const ip=req.socket.remoteAddress,tries=limits.get(ip)||{count:0,until:Date.now()+60000};if(tries.until<Date.now()){tries.count=0;tries.until=Date.now()+60000;}limits.set(ip,tries);
   if(tries.count>=10)return response(res,429,{error:'Try again in one minute.'});
   const b=await body(req);if(!timingSafeEqual(digest(String(b.password)),digest(password))){tries.count++;return response(res,401,{error:'Incorrect password.'});}
   const s=token();sessions.set(s,Date.now()+8*3600000);res.setHeader('Set-Cookie','boss='+s+'; HttpOnly; SameSite=Strict; Path=/'+(process.env.COOKIE_SECURE==='1'?'; Secure':''));return response(res,200,{ok:true});}
 if(!(sessions.get(id)>Date.now()))return response(res,401,{error:'Sign in as Boss.'});
 if(req.method==='POST'&&p==='/api/logout'){sessions.delete(id);return response(res,200,{ok:true});}
 if(req.method==='GET'&&p==='/api/state')return response(res,200,{tasks:all(),team:reports().members,reports:reports(url.searchParams.get('period')),sync:{configured:Boolean(process.env.GOOGLE_BRIDGE_URL&&process.env.GOOGLE_BRIDGE_KEY),pending:db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n,error:syncError}});
 if(req.method==='POST'&&p==='/api/tasks'){const b=await body(req);return response(res,201,{id:transaction(()=>create(b))});}
 if(req.method==='GET'&&/^\/api\/tasks\/\d+$/.test(p)){const id=Number(p.split('/').pop());return response(res,200,{task:get(id),events:db.prepare('SELECT * FROM events WHERE task=? ORDER BY id').all(id)});}
 if(req.method==='POST'&&p==='/api/retry'){const b=await body(req),t=get(b.id);if(t?.status!=='Blocked')throw Error('Only a blocked task can be retried.');transaction(()=>{if(b.facts)db.prepare('UPDATE tasks SET facts=? WHERE id=?').run(JSON.stringify(b.facts),t.id);setStatus(t.id,'Queued');});return response(res,200,{ok:true});}
 if(p==='/api/chat'){const agent=url.searchParams.get('agent');if(!agentBy(agent))throw Error('Unknown employee.');
   if(req.method==='POST'){const b=await body(req);if(!b.message?.trim())throw Error('Enter a message.');const save=db.prepare('INSERT INTO chat(agent,role,body,at) VALUES(?,?,?,?)');save.run(agent,'Boss',b.message,now());const result=await answer(agent,b.message);save.run(agent,agentBy(agent).name,result,now());}
   return response(res,200,db.prepare('SELECT * FROM chat WHERE agent=? ORDER BY id').all(agent));}
 if(p==='/api/report.csv'){const r=reports(url.searchParams.get('period'));const csv=[['Employee','Completed','Pending','Average seconds','KPI','Count'],...r.members.map(a=>[a.role,a.done,a.pending,a.average,a.kpi,a.kpiCount])];res.setHeader('Content-Disposition','attachment; filename="operations-report.csv"');return response(res,200,csv.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv');}
 response(res,404,{error:'Not found'});
 }catch(e){response(res,400,{error:e.message});}
});
site.listen(port,host,()=>console.log('Pulse Room Operations: http://'+host+':'+port));
