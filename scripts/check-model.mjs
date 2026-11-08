const url=(process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/,'');
const model=process.env.OLLAMA_MODEL || 'qwen3:4b';
try {
 const response=await fetch(url+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:false,think:false,messages:[{role:'user',content:'Write one short question to confirm whether two CDJs have been delivered. Do not invent a confirmation.'}]}),signal:AbortSignal.timeout(180000)});
 if(!response.ok)throw Error('HTTP '+response.status+' '+(await response.text()).slice(0,170));
 const answer=(await response.json()).message?.content?.trim();
 if(!answer)throw Error('No text returned.');
 console.log('Live response from '+model+':\n'+answer);
}catch(e){console.error('Model check failed: '+e.message+'\nStart Ollama and run ollama pull '+model+'.');process.exitCode=1;}
