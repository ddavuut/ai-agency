const reply=(data,status=200,headers={})=>new Response(typeof data==='string'?data:JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
async function hash(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');}
export default {async fetch(req,env,ctx){
 try{
  const u=new URL(req.url),p=u.pathname;
  if(req.method==='GET'&&assets[p])return reply(assets[p][1],200,{'content-type':assets[p][0]});
  if(req.method==='POST'&&(req.headers.get('origin')&&req.headers.get('origin')!==u.origin||!req.headers.get('content-type')?.startsWith('application/json')))return reply({error:'Invalid request origin.'},403);
  if(p==='/integration/ledger'||p==='/integration/ack'){
   const supplied=req.headers.get('Authorization')||'';
   if(!env.LEDGER_TOKEN||await hash(supplied)!==await hash('Bearer '+env.LEDGER_TOKEN))return reply({error:'Unauthorized.'},401);
   if(p==='/integration/ledger'&&req.method==='GET'){
    const state=(await snapshot(env.DB)).state;
    return reply({sequence:state.changes,tasks:state.tasks,report:reports(state),day:day(new Date())});
   }
   if(p==='/integration/ack'&&req.method==='POST'){
    const {sequence}=await req.json();
    await mutate(env.DB,state=>{if(!Number.isInteger(sequence)||sequence<0||sequence>state.changes)throw Error('Invalid sequence');state.synced=Math.max(state.synced,sequence);state.lastSheetSync=now();});return reply({ok:true});
   }
   return reply({error:'Method not allowed.'},405);
  }
  const session=(req.headers.get('cookie')||'').match(/(?:^|; *)boss=([a-f0-9-]+)/)?.[1];
  if(p==='/api/login'&&req.method==='POST'){
   const b=await req.json();if(!env.BOSS_PASSWORD||await hash(String(b.password))!==await hash(env.BOSS_PASSWORD))return reply({error:'Incorrect password.'},401);
   const token=crypto.randomUUID()+crypto.randomUUID();
   await env.DB.batch([env.DB.prepare('DELETE FROM boss_sessions WHERE expires<?').bind(Date.now()),env.DB.prepare('INSERT INTO boss_sessions VALUES(?,?)').bind(await hash(token),Date.now()+8*3600000)]);
   return reply({ok:true},200,{'set-cookie':'boss='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/'});
  }
  if(!session||!await env.DB.prepare('SELECT token FROM boss_sessions WHERE token=? AND expires>?').bind(await hash(session),Date.now()).first())return reply({error:'Sign in as Boss.'},401);
  if(p==='/api/google-setup.gs'&&req.method==='GET'){
   if(!env.LEDGER_TOKEN)throw Error('Google integration token is missing.');
   const script=googleSetup.replace('function setup(){','function setup(){\n  if(!properties().getProperty("LEDGER_TOKEN")) properties().setProperty("LEDGER_TOKEN",'+JSON.stringify(env.LEDGER_TOKEN)+');');
   return reply(script,200,{'content-type':'text/plain;charset=utf-8','content-disposition':'attachment; filename="PulseRoom-Private-Google-Setup.gs"'});
  }
  const s=(await snapshot(env.DB)).state;
  if(req.method==='POST'&&p==='/api/logout'){await env.DB.prepare('DELETE FROM boss_sessions WHERE token=?').bind(await hash(session)).run();return reply({ok:true});}
  if(p==='/api/state'){if(s.tasks.some(t=>t.status==='Queued'||(t.status==='In Progress'&&Date.now()-Date.parse(t.updated)>180000)))ctx.waitUntil(processPending(env));return reply({tasks:s.tasks,team:reports(s).members,reports:reports(s,u.searchParams.get('period')),sync:{configured:!!s.lastSheetSync,pending:s.changes-s.synced,error:''}});}
  if(p==='/api/tasks'&&req.method==='POST'){const b=await req.json();const id=await mutate(env.DB,s=>create(s,b));ctx.waitUntil(processPending(env));return reply({id},201);}
  if(/^\/api\/tasks\/\d+$/.test(p)){const id=Number(p.split('/').pop());return reply({task:s.tasks.find(t=>t.id===id),events:s.events.filter(e=>e.task===id)});}
  if(p==='/api/retry'&&req.method==='POST'){
   const b=await req.json();await mutate(env.DB,s=>{const t=s.tasks.find(t=>t.id===b.id);if(t?.status!=='Blocked')throw Error('Only blocked tasks can be retried.');if(b.facts)t.facts=JSON.stringify(b.facts);event(s,t,'Queued');});ctx.waitUntil(processPending(env));return reply({ok:true});
  }
  if(p==='/api/chat'){
   const agent=u.searchParams.get('agent');if(!agentBy(agent))throw Error('Unknown employee.');
   if(req.method==='POST'){const {message}=await req.json();if(!message?.trim())throw Error('Enter a message');const body=await answer(env,s,agent,message);
    await mutate(env.DB,s=>s.chat.push({agent,role:'Boss',body:message,at:now()},{agent,role:agentBy(agent).name,body,at:now()}));ctx.waitUntil(processPending(env));}
   return reply((await snapshot(env.DB)).state.chat.filter(m=>m.agent===agent));
  }
  if(p==='/api/report.csv'){const r=reports(s,u.searchParams.get('period'));return reply([['Employee','Completed','Pending','Average seconds','KPI','Count'],...r.members.map(a=>[a.role,a.done,a.pending,a.average,a.kpi,a.kpiCount])].map(row=>row.join(',')).join('\r\n'),200,{'content-type':'text/csv','content-disposition':'attachment; filename="operations-report.csv"'});}
  return reply({error:'Not found'},404);
 }catch(e){return reply({error:e.message},400);}
}};
