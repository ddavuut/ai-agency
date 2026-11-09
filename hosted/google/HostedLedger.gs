// Bound or standalone Google Apps Script. Set LEDGER_TOKEN in Script Properties, then run setup once.
const origin='https://pulse-room-operations-dv8.uzayclt.chatgpt.site';
const cols=['Task ID','Timestamp','Assigned By','Agent Name','Task Description','Priority','Status','Output / Result','Completion Time','Deadline','Blocked reason','Title'];
function properties(){return PropertiesService.getScriptProperties();}
function call(path,data){
 const options={method:data?'post':'get',headers:{Authorization:'Bearer '+properties().getProperty('LEDGER_TOKEN')},muteHttpExceptions:true};
 if(data){options.contentType='application/json';options.payload=JSON.stringify(data);}
 const response=UrlFetchApp.fetch(origin+path,options);
 if(response.getResponseCode()!==200)throw Error('Dashboard HTTP '+response.getResponseCode());
 return JSON.parse(response.getContentText());
}
function setup(){
 const props=properties();if(!props.getProperty('LEDGER_TOKEN'))throw Error('Set the LEDGER_TOKEN script property.');
 call('/integration/ledger');
 const email=Session.getEffectiveUser().getEmail();if(!email)throw Error('Run setup while signed in.');
 props.setProperty('SHEET','1wk-B9bmVpKjU2JicFdKn_Qwq8wAszrSkxzzN_gBQKSk');
 props.setProperty('OWNER',email);syncLedger();
 const active=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction());
 if(!active.includes('syncLedger'))ScriptApp.newTrigger('syncLedger').timeBased().everyMinutes(5).create();
 if(!active.includes('sendDaily'))ScriptApp.newTrigger('sendDaily').timeBased().atHour(18).everyDays(1).inTimezone('Europe/Riga').create();
 console.log(SpreadsheetApp.openById(props.getProperty('SHEET')).getUrl());
}
function safe(v){return typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v==null?'':v;}
function syncLedger(){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  const payload=call('/integration/ledger'),ss=SpreadsheetApp.openById(properties().getProperty('SHEET')),tab=ss.getSheetByName('Tasks');
  const names=Object.fromEntries(payload.report.members.map(m=>[m.id,m.name+' / '+m.role]));
  const rows=[cols,...payload.tasks.slice().sort((a,b)=>a.id-b.id).map(t=>[t.id,t.created,t.assignedBy,names[t.agent],t.description,t.priority,t.status,t.output,t.completed,t.deadline,t.reason,t.title].map(safe))];
  tab.getRange(1,1,rows.length,cols.length).setValues(rows);tab.setFrozenRows(1);SpreadsheetApp.flush();
  call('/integration/ack',{sequence:payload.sequence});return payload;
 }finally{lock.releaseLock();}
}
function sendDaily(){
 const d=syncLedger(),p=properties(),key='report-'+d.day,lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  if(p.getProperty(key))return;
  const lines=['Pulse Room Operations | '+d.day];
  for(const status of ['Completed','In Progress','Blocked','Queued']){
   const tasks=d.tasks.filter(t=>t.status===status&&(status!=='Completed'||Utilities.formatDate(new Date(t.completed),'Europe/Riga','yyyy-MM-dd')===d.day));
   lines.push('',status+' ('+tasks.length+')',...tasks.map(t=>'#'+t.id+' '+t.title+(t.reason?' — '+t.reason:'')));
  }
  lines.push('','Employee KPIs',...d.report.members.map(a=>a.role+' | '+a.kpi+': '+a.kpiCount),'',SpreadsheetApp.openById(p.getProperty('SHEET')).getUrl());
  p.setProperty(key,'sending');MailApp.sendEmail(p.getProperty('OWNER'),'Pulse Room daily operations | '+d.day,lines.join('\n'));p.setProperty(key,'sent');
 }finally{lock.releaseLock();}
}
