import http from 'node:http';
import {spawn} from 'node:child_process';
const html=`<!doctype html><meta charset="utf-8"><title>Pulse Room recording</title><style>body{font:19px system-ui;background:#f4f4ed;color:#173c31;max-width:640px;margin:8vh auto;padding:0 20px}button{font:inherit;margin:5px;padding:10px}output{display:block;margin:20px}</style><h1>Record the course demonstration</h1><p>Choose the screen with your dashboard. Show the terminal, hosted dashboard, Sheet, and daily emails. Hide passwords and private messages. Aim for 8–15 minutes.</p><label><input type=checkbox id=mic checked> Record microphone narration</label><p><button id=start>Start recording</button><button id=stop disabled>Finish and save</button></p><output id=info></output><script>
const start=document.querySelector('#start'),stop=document.querySelector('#stop'),info=document.querySelector('#info');
start.onclick=async()=>{let screen,voice,timer;start.disabled=true;try{
 screen=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
 if(document.querySelector('#mic').checked)voice=await navigator.mediaDevices.getUserMedia({audio:true});
 const streams=new MediaStream([...screen.getVideoTracks(),...(voice?voice.getAudioTracks():[])]);
 const rec=new MediaRecorder(streams),chunks=[],began=Date.now();
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 rec.onstop=()=>{clearInterval(timer);streams.getTracks().forEach(t=>t.stop());const data=new Blob(chunks,{type:rec.mimeType}),link=document.createElement('a');link.href=URL.createObjectURL(data);link.download='PulseRoom-demo.'+(rec.mimeType.includes('mp4')?'mp4':'webm');link.textContent='Download recording';info.replaceChildren(link);link.click();stop.disabled=true;start.disabled=false;};
 stop.onclick=()=>{if(rec.state==='recording')rec.stop()};screen.getVideoTracks()[0].onended=stop.onclick;rec.start(1000);stop.disabled=false;
 timer=setInterval(()=>info.textContent='Recording: '+Math.floor((Date.now()-began)/1000)+' seconds',1000);
 }catch(e){screen?.getTracks().forEach(t=>t.stop());voice?.getTracks().forEach(t=>t.stop());info.textContent=e.message;start.disabled=false;}};</script>`;
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html;charset=utf-8');res.end(html);});
server.listen(0,'127.0.0.1',()=>{const url='http://127.0.0.1:'+server.address().port;console.log('Recorder: '+url);if(process.platform==='win32')spawn('cmd.exe',['/c','start','',url]);});
