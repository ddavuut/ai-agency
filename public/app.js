const el=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=arr=>arr.map(([v,l])=>'<option value="'+esc(v)+'">'+esc(l)+'</option>').join('');
const stamp=v=>v?new Date(v).toLocaleString():'—';
async function api(path,data){const r=await fetch(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok){if(r.status===401){el('login').hidden=false;el('desk').hidden=true;}throw Error(j.error);}return j;}
let state,tab='board',setup=false;
const onError=e=>{el('notice').textContent=e.message;setTimeout(()=>el('notice').textContent='',5500);};
window.addEventListener('unhandledrejection',e=>{e.preventDefault();onError(e.reason);});
function nav(name){tab=name;for(const id of ['board','people','report','talk'])el(id).hidden=id!==name;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));if(name==='talk')messages();}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>nav(b.dataset.tab));
async function refresh(){
 state=await api('/api/state?period='+el('period').value);el('login').hidden=true;el('desk').hidden=false;
 if(!setup){const members=state.team.map(a=>[a.id,a.role]);for(const id of ['assignee','with'])el(id).innerHTML=opts(members);el('employee').innerHTML=opts([['','All employees'],...members]);
 for(const [id,list] of [['status',['Queued','In Progress','Blocked','Completed']],['priority',['Low','Normal','High','Urgent']]])el(id).innerHTML=opts([['','All '+(id==='status'?'statuses':'priorities')],...list.map(x=>[x,x])]);setup=true;nav('board');}
 render();
}
function render(){
 const rows=state.tasks.filter(t=>(!el('employee').value||t.agent===el('employee').value)&&(!el('status').value||t.status===el('status').value)&&(!el('priority').value||t.priority===el('priority').value)&&(!el('date').value||new Date(t.created).toLocaleDateString('en-CA')===el('date').value));
 el('tasks').innerHTML=rows.map(t=>'<button class="row" data-id="'+t.id+'"><span>#'+t.id+' · '+esc(t.title)+'<small>'+esc(state.team.find(a=>a.id===t.agent).role)+' · '+esc(t.priority)+' · Due '+esc(stamp(t.deadline))+'</small></span><span class="badge '+(t.status==='Blocked'?'blocked':'')+'">'+esc(t.status)+'</span></button>').join('')||'<p>No tasks match this view.</p>';
 el('cards').innerHTML=state.team.map(a=>'<article class="card"><small>'+esc(a.role)+'</small><h2>'+esc(a.name)+'</h2><p>'+esc(a.active?'Active · '+a.active:'Idle')+'</p><small>'+a.today+' completed today</small></article>').join('');
 const r=state.reports;el('metrics').innerHTML='<p>'+r.total+' tasks created in period · '+r.blocked+' currently blocked</p>'+r.members.map(a=>'<article><b>'+esc(a.role)+'</b><p>'+esc(a.kpi)+' · '+a.kpiCount+'</p><meter min="0" max="'+Math.max(1,...r.members.map(x=>x.kpiCount))+'" value="'+a.kpiCount+'"></meter><small>'+a.done+' completed · '+a.pending+' pending · Average completion '+(a.average===null?'—':a.average+' s')+'</small></article>').join('');el('csv').href='/api/report.csv?period='+el('period').value;
 el('sync').textContent=(state.sync.configured?'Google bridge configured':'Google bridge awaiting setup')+' · '+state.sync.pending+' updates pending. '+state.sync.error;
}
for(const id of ['date','employee','status','priority'])el(id).onchange=render;
el('period').onchange=refresh;
el('auth').onsubmit=async e=>{e.preventDefault();await api('/api/login',Object.fromEntries(new FormData(e.target)));e.target.reset();await refresh();};
el('logout').onclick=async()=>{await api('/api/logout',{});location.reload();};
el('new').onclick=()=>el('assignment').showModal();
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
el('create').elements.timing.onchange=e=>el('times').hidden=!e.target.checked;
el('create').onsubmit=async e=>{e.preventDefault();const b=Object.fromEntries(new FormData(e.target));b.deadline=new Date(b.deadline).toISOString();if(b.timing)b.facts={check:'soundcheck',item:b.item,soundcheck:b.soundcheck?new Date(b.soundcheck).toISOString():'',delivery:b.delivery?new Date(b.delivery).toISOString():''};await api('/api/tasks',b);e.target.reset();el('times').hidden=true;el('assignment').close();await refresh();};
el('tasks').onclick=async e=>{const btn=e.target.closest('[data-id]');if(!btn)return;const {task:t,events}=await api('/api/tasks/'+btn.dataset.id),f=JSON.parse(t.facts);el('detailbody').innerHTML='<h2>#'+t.id+' · '+esc(t.title)+'</h2><p>'+esc(t.description)+'</p><b>'+esc(t.status)+'</b><pre>'+esc(t.reason||t.output)+'</pre><p>Assigned by '+esc(t.assignedBy)+' · Due '+esc(stamp(t.deadline))+'</p>'+(f.check?'<p>'+esc(f.item)+' · Soundcheck '+esc(stamp(f.soundcheck))+' · Delivery '+esc(stamp(f.delivery))+'</p>':'')+'<h3>Task history</h3>'+events.map(x=>'<p>'+esc(stamp(x.at))+' · '+esc(x.status)+'</p>').join('')+(t.status==='Blocked'?'<form id="retry">'+(f.check?'<label>Confirmed soundcheck<input type="datetime-local" name="soundcheck" required></label><label>Confirmed delivery<input type="datetime-local" name="delivery" required></label>':'')+'<button>Retry task</button></form>':'');el('detail').showModal();
 if(el('retry'))el('retry').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.target);if(f.check){for(const key of ['soundcheck','delivery'])f[key]=new Date(form.get(key)).toISOString();}await api('/api/retry',{id:t.id,facts:f});el('detail').close();await refresh();};};
async function messages(data){const rows=await api('/api/chat?agent='+el('with').value,data);el('messages').innerHTML=rows.map(m=>'<article><b>'+esc(m.role)+'</b><p>'+esc(m.body)+'</p></article>').join('')||'<p>No messages yet.</p>';el('messages').scrollTop=el('messages').scrollHeight;}
el('with').onchange=()=>messages();el('chat').onsubmit=async e=>{e.preventDefault();const input=e.target.elements.message;await messages({message:input.value});input.value='';await refresh();};
refresh().catch(e=>{if(!/Sign in/.test(e.message))onError(e);});setInterval(()=>{if(!el('desk').hidden)refresh().catch(onError);},2500);
