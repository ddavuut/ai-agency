// Deploy this bridge separately from the V2 marketing bridge.
function setup(){
 const p=PropertiesService.getScriptProperties();
 if(!p.getProperty('SHEET')){
  const ss=SpreadsheetApp.create('Pulse Room | Event Operations'),tab=ss.getSheets()[0];tab.setName('Tasks');
  tab.appendRow(['Task ID','Timestamp','Assigned By','Agent Name / ID','Task Description','Priority','Status','Output / Result','Completion Time','Deadline','Blocked reason','Last update','Title']);
  tab.setFrozenRows(1);p.setProperties({SHEET:ss.getId(),KEY:Utilities.getUuid()+Utilities.getUuid(),OWNER:Session.getEffectiveUser().getEmail()});
 }
 console.log('Ledger: https://docs.google.com/spreadsheets/d/'+p.getProperty('SHEET')+'/edit');
 console.log('Bridge key: '+p.getProperty('KEY'));
}
function doPost(e){
 const out=x=>ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
 const lock=LockService.getScriptLock();let held=false;
 try{
 const p=PropertiesService.getScriptProperties(),b=JSON.parse(e.postData.contents);
 if(!p.getProperty('KEY')||p.getProperty('KEY')!==b.key)throw Error('Unauthorized');
 lock.waitLock(20000);held=true;
 const ss=SpreadsheetApp.openById(p.getProperty('SHEET')),tab=ss.getSheetByName('Tasks');
 if(b.type==='tasks'){
  const existing=new Map(tab.getDataRange().getValues().slice(1).map((row,i)=>[String(row[0]),i+2]));
  for(const t of b.tasks){
   const cells=[t.id,t.created,t.assignedBy,t.agent,t.description,t.priority,t.status,t.output,t.completed,t.deadline,t.reason,t.updated,t.title].map(v=>v==null?'':typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v);
   const key=String(t.id),row=existing.get(key)||tab.getLastRow()+1;
   tab.getRange(row,1,1,cells.length).setValues([cells]);existing.set(key,row);
  }
 }else if(b.type==='email'){
  const k='mail-'+b.date;if(!p.getProperty(k)){
   p.setProperty(k,'sending');MailApp.sendEmail(p.getProperty('OWNER'),'Pulse Room daily operations | '+b.date,b.body+'\n\n'+ss.getUrl());p.setProperty(k,'sent');
  }else if(p.getProperty(k)!=='sent') throw Error('Delivery uncertain: check the inbox before resetting the daily mail marker.');
 }else throw Error('Unknown request');
 SpreadsheetApp.flush();return out({ok:true});
 }catch(err){return out({ok:false,error:err.message});}finally{if(held)lock.releaseLock();}
}
