
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const root=process.cwd(), input=join(root,'.qa','salamander-ogg'), output=join(root,'.qa','salamander-pcm')
mkdirSync(output,{recursive:true})
const names=readdirSync(input).filter(n=>/^[AC](?:[0-8])v(?:5|9|12)\.ogg$|^(?:Ds|Fs)[0-8]v(?:5|9|12)\.ogg$/.test(n))
if(names.length!==63)throw Error('Expected 63 samples, found '+names.length)
const decode = async () => {
  const ctx=new OfflineAudioContext(2,1,44100)
  const names=await (await fetch('/names')).json()
  const infos=[]
  for(const name of names){
    const raw=await ctx.decodeAudioData(await (await fetch('/ogg/'+name)).arrayBuffer())
    const n=Math.min(raw.length,Math.round(raw.sampleRate*5.5))
    const left=raw.getChannelData(0),right=raw.getChannelData(Math.min(1,raw.numberOfChannels-1))
    let peak=0
    for(let i=0;i<n;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
    if(peak<0.001||n<44100)throw Error('Invalid '+name)
    const buf=new ArrayBuffer(44+n*4),v=new DataView(buf)
    const tag=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}
    tag(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,44100,true);v.setUint32(28,176400,true);v.setUint16(32,4,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*4,true)
    for(let i=0;i<n;i++){v.setInt16(44+i*4,Math.round(Math.max(-1,Math.min(1,left[i]))*32767),true);v.setInt16(46+i*4,Math.round(Math.max(-1,Math.min(1,right[i]))*32767),true)}
    if(!(await fetch('/pcm/'+name.replace('.ogg','.wav'),{method:'POST',body:buf})).ok)throw Error('Save failed '+name)
    infos.push({name,peak,n})
  }
  return {count:infos.length,peakRange:[Math.min(...infos.map(x=>x.peak)),Math.max(...infos.map(x=>x.peak))],sampleRange:[Math.min(...infos.map(x=>x.n)),Math.max(...infos.map(x=>x.n))]}
}
const html='<script>window.decodePiano='+decode.toString()+'</script>'
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(html)}
 if(req.url==='/names'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(names))}
 if(req.url.startsWith('/ogg/')){const f=req.url.slice(5);if(names.includes(f)){res.setHeader('Content-Type','audio/ogg');return res.end(readFileSync(join(input,f)))}}
 if(req.method==='POST'&&req.url.startsWith('/pcm/')){const f=req.url.slice(5);if(names.includes(f.replace('.wav','.ogg'))){let chunks=[];req.on('data',x=>chunks.push(x));req.on('end',()=>{writeFileSync(join(output,f),Buffer.concat(chunks));res.end('ok')});return}}
 res.statusCode=404;res.end()
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const profile=mkdtempSync(join(tmpdir(),'grand-piano-decode-')),chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true})
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ws
try{
 for(let i=0;i<100&&!existsSync(join(profile,'DevToolsActivePort'));i++)await wait(100)
 const dp=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]
 const targets=await(await fetch('http://127.0.0.1:'+dp+'/json/list')).json()
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl)
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
 let id=0;const pending=new Map()
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}}
 function call(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}))})}
 await call('Page.enable');await call('Runtime.enable');await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});await wait(600)
 const r=await call('Runtime.evaluate',{expression:'(async()=>{for(let i=0;i<100&&!window.decodePiano;i++)await new Promise(r=>setTimeout(r,50));return window.decodePiano()})()',awaitPromise:true,returnByValue:true})
 if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails))
 console.log(JSON.stringify(r.result.value))
}finally{if(ws)ws.close();chrome.kill();await new Promise(r=>server.close(r))}
