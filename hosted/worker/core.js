const now=()=>new Date().toISOString();
const day=date=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Riga',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const agentBy=id=>team.find(x=>x.id===id);
function blank(){return {tasks:[],events:[],chat:[],changes:0,synced:0};}
async function snapshot(db){const row=await db.prepare('SELECT revision,contents FROM agency_state WHERE id=1').first();return row?{version:row.revision,state:JSON.parse(row.contents)}:{version:0,state:blank()};}
async function mutate(db,action){
 for(let attempt=0;attempt<10;attempt++){
  const {version,state}=await snapshot(db),result=action(state),contents=JSON.stringify(state);
  const write=version?db.prepare('UPDATE agency_state SET revision=revision+1, contents=? WHERE id=1 AND revision=?').bind(contents,version):db.prepare('INSERT OR IGNORE INTO agency_state VALUES(1,1,?)').bind(contents);
  const projection=db.prepare("INSERT OR REPLACE INTO task_feed(id,record) SELECT json_extract(j.value,'$.id'),j.value FROM agency_state AS a,json_each(a.contents,'$.tasks') AS j WHERE a.id=1");
  const [updated]=await db.batch([write,projection]);
  if(updated.meta.changes)return result;
 }
 throw Error('Concurrent update, please retry.');
}
function event(s,t,status,output='',reason=''){
 t.updated=now();Object.assign(t,{status,output,reason,completed:status==='Completed'?t.updated:null});
 s.events.push({task:t.id,status,at:t.updated});s.changes++;
}
function create(s,b,by='Boss'){
 if(!agentBy(b.agent)||!['Low','Normal','High','Urgent'].includes(b.priority)||!b.title?.trim()||!b.description?.trim()||!Number.isFinite(Date.parse(b.deadline)))throw Error('Enter valid task details and a deadline.');
 const id=(s.tasks[0]?.id||0)+1;
 const t={id,title:b.title.trim(),description:b.description.trim(),agent:b.agent,assignedBy:by,priority:b.priority,deadline:b.deadline,created:now(),facts:JSON.stringify(b.facts||{}),parent:b.parent||null};
 s.tasks.unshift(t);event(s,t,'Queued');return id;
}
async function model(env,agent,prompt){
 if(!env.OLLAMA_URL)throw Error('Ollama is not connected to this hosted instance.');
 const url=new URL(env.OLLAMA_URL);if(url.protocol!=='https:')throw Error('The hosted Ollama endpoint must use HTTPS.');
 const headers={'content-type':'application/json'};if(env.OLLAMA_TOKEN)headers.Authorization='Bearer '+env.OLLAMA_TOKEN;
 const r=await fetch(url.origin+'/api/chat',{method:'POST',headers,body:JSON.stringify({model:env.OLLAMA_MODEL||'qwen3:4b',stream:false,think:false,messages:[{role:'system',content:agent.job+' Use only supplied facts. Never claim an external confirmation. Base kit: '+roles[agent.kit]},{role:'user',content:prompt}]})});
 if(!r.ok)throw Error('Model HTTP '+r.status);const text=(await r.json()).message?.content?.trim();if(!text)throw Error('Empty model output');return text;
}
async function processPending(env){
 for(let i=0;i<10;i++){
  const current=(await snapshot(env.DB)).state.tasks;
  if(!current.some(t=>t.status==='Queued'||(t.status==='In Progress'&&Date.now()-Date.parse(t.updated)>180000)))break;
  const task=await mutate(env.DB,s=>{
   const t=[...s.tasks].reverse().find(t=>t.status==='Queued'||(t.status==='In Progress'&&Date.now()-Date.parse(t.updated)>180000));if(!t)return null;
   event(s,t,'In Progress');return {...t};
  });if(!task)break;
  const facts=JSON.parse(task.facts);let output='',reason='';
  if(task.agent!=='manager'){
   try{
    if(facts.check==='soundcheck'&&['equipment','schedule','readiness'].includes(task.agent)){
     reason=conflict(facts);output=reason?'':'Delivery is scheduled by soundcheck.';
    }else output=await model(env,agentBy(task.agent),JSON.stringify({task:task.description,facts}));
   }catch(e){reason=e.message;}
  }
  await mutate(env.DB,s=>{
   const t=s.tasks.find(x=>x.id===task.id);if(t.updated!==task.updated||t.status!=='In Progress')return;
   if(t.agent==='manager'){
    const agent=facts.check==='soundcheck'?'equipment':team.find(a=>a.id!=='manager'&&t.description.toLowerCase().includes(a.role.toLowerCase()))?.id||'readiness';
    const id=create(s,{...t,facts,parent:t.id,agent},'Project Manager');output='Assigned task #'+id+' to '+agentBy(agent).role+'.';
   }
   event(s,t,reason?'Blocked':'Completed',output,reason);
  });
 }
}
function conflict(f){
  if(!f.soundcheck||!f.delivery)return 'Both soundcheck and delivery date/time are required.';
  const times=[f.soundcheck,f.delivery].map(Date.parse);
  if(times.some(x=>!Number.isFinite(x)))return 'Invalid event timestamp.';
  const late=(times[1]-times[0])/60000;
  return late>0?`${f.item||'Equipment'} arrives ${late} minutes after soundcheck. Confirm an earlier delivery or reschedule soundcheck.`:'';
}
function reports(s,period='daily'){
  const today=day(new Date()),start=new Date();start.setUTCDate(start.getUTCDate()-(period==='weekly'?6:0));
  const since=day(start),tasks=s.tasks,recent=tasks.filter(t=>day(new Date(t.created))>=since);
  const members=team.map(a=>{
    const owned=tasks.filter(t=>t.agent===a.id), finished=owned.filter(t=>t.completed&&day(new Date(t.completed))>=since);
    const tracked=owned.filter(t=>t.updated&&day(new Date(t.updated))>=since&&['Completed','Blocked'].includes(t.status));
    return {...a,done:finished.length,pending:owned.filter(t=>t.status!=='Completed').length,average:finished.length?Math.round(finished.reduce((s,t)=>s+(Date.parse(t.completed)-Date.parse(t.created))/1000,0)/finished.length):null,kpiCount:a.id==='manager'?tasks.filter(t=>t.parent&&t.status==='Blocked'&&day(new Date(t.updated))>=since).length:tracked.length,active:owned.find(t=>t.status==='In Progress')?.title||'',today:owned.filter(t=>t.completed&&day(new Date(t.completed))===today).length};
  });
  return {period,since,total:recent.length,blocked:tasks.filter(t=>t.status==='Blocked').length,members};
}
function nextDeadline(tomorrow=false){const d=new Date();d.setDate(d.getDate()+(tomorrow?1:0));d.setHours(23,59,0,0);return d.toISOString();}
async function answer(env,s,agent,msg){
  const rows=s.tasks.filter(t=>agent==='manager'||t.agent===agent),q=msg.toLowerCase();
  const match=msg.match(/^assign(?: a new)? task to (.+?):\s*(.+)$/i);
  if(match){const a=team.find(a=>[a.id,a.role,a.name].some(x=>x.toLowerCase()===match[1].trim().toLowerCase()));
    if(!a)return 'Choose an operations employee: '+team.map(a=>a.role).join(', ');
    const id=await mutate(env.DB,s=>create(s,{title:match[2],description:match[2],agent:a.id,priority:'Normal',deadline:nextDeadline(/tomorrow/i.test(msg))},agentBy(agent).role));return 'Created task #'+id+' for '+a.role+'.';}
  if(/block|stuck/.test(q)){const b=rows.filter(t=>t.status==='Blocked');return b.length?b.map(t=>'#'+t.id+' '+t.title+' — '+t.reason).join('\n'):'No blocked tasks.';}
  if(/most|top employee/.test(q)){const ranking=reports(s,'weekly').members.filter(a=>agent==='manager'||a.id===agent).sort((a,b)=>b.done-a.done);return ranking[0].done?ranking.filter(a=>a.done===ranking[0].done).map(a=>a.role+' ('+a.done+')').join(', ')+' in the last seven days.':'No completions in the last seven days.';}
  if(/posts?|leads?|sales team/.test(q))return 'This operations agency tracks event tasks. No sales leads or published posts are recorded.';
  if(/running|progress|active|queued/.test(q))return rows.filter(t=>t.status==='In Progress').length+' in progress, '+rows.filter(t=>t.status==='Queued').length+' queued.';
  const id=q.match(/#(\d+)/);if(id){const t=rows.find(t=>t.id===Number(id[1]));return t?'#'+t.id+' '+t.status+' — '+(t.reason||t.output||t.title):'No matching task in this view.';}
  if(/status|work|tasks|today/.test(q)){const r=/today/.test(q)?rows.filter(t=>day(new Date(t.updated))===day(new Date())):rows;return r.map(t=>'#'+t.id+' '+t.title+' — '+t.status).join('\n')||'No tasks in this view.';}
  try{return await model(env,agentBy(agent),'Answer from these stored task records only. If unavailable, say so.\n'+JSON.stringify(rows.slice(0,50))+'\nQuestion: '+msg);}catch{return 'The language model is unavailable. I can still report blocked or running tasks, look up a task by #ID, or assign a task.';}
}
