
import{createServer}from'node:http';import{build}from'esbuild';import{spawn}from'node:child_process';import{mkdtempSync,readFileSync,writeFileSync,existsSync,statSync,createReadStream}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path'
const root=process.cwd(),profile=mkdtempSync(join(tmpdir(),'album-full-music-')),wav=process.argv[2]||join(root,'.qa','goodbye-album-full.wav'),output=process.argv[3]||join(root,'src','music','goodbye-album.m4a')
const script=`
import{Output,BufferTarget,AudioBufferSource,Mp4OutputFormat,canEncodeAudio}from'mediabunny'
window.encodeAlbum=async()=>{
 const ctx=new AudioContext({sampleRate:44100})
 const raw=await ctx.decodeAudioData(await (await fetch('/source.wav')).arrayBuffer())
 if(!await canEncodeAudio('aac',{numberOfChannels:2,sampleRate:44100,bitrate:160000}))throw Error('AAC unavailable')
 const target=new BufferTarget(),out=new Output({format:new Mp4OutputFormat(),target})
 const track=new AudioBufferSource({codec:'aac',bitrate:160000})
 out.addAudioTrack(track)
 await out.start()
 // 10s chunks keep encoder backpressure and memory bounded.
 for(let at=0;at<raw.length;at+=441000){
  const length=Math.min(441000,raw.length-at),part=ctx.createBuffer(2,length,44100)
  for(let c=0;c<2;c++)part.copyToChannel(raw.getChannelData(c).subarray(at,at+length),c)
  await track.add(part)
 }
 await out.finalize()
 const buffer=target.buffer
 const decoded=await ctx.decodeAudioData(buffer.slice(0))
 let peak=0,first=0,last=0
 for(let c=0;c<2;c++){
  const a=decoded.getChannelData(c)
  for(let i=0;i<a.length;i++){const v=Math.abs(a[i]);peak=Math.max(peak,v);if(i<441)first=Math.max(first,v);if(i>a.length-441)last=Math.max(last,v)}
 }
 if(Math.abs(raw.duration-decoded.duration)>.12||peak>=1||first>.20||last>.04)throw Error(JSON.stringify({raw:raw.duration,decoded:decoded.duration,peak,first,last}))
 const r=await fetch('/result.m4a',{method:'POST',body:buffer})
 if(!r.ok)throw Error('Save failed')
 await ctx.close()
 return {original:raw.duration,decoded:decoded.duration,peak,first,last,bytes:buffer.byteLength,channels:decoded.numberOfChannels}
}
`
const bundle=await build({stdin:{contents:script,resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser'})
const js=bundle.outputFiles[0].contents
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<script type="module" src="/codec.js"></script>')}
 if(req.url==='/codec.js'){res.setHeader('Content-Type','text/javascript');return res.end(js)}
 if(req.url==='/source.wav'){res.setHeader('Content-Type','audio/wav');res.setHeader('Content-Length',statSync(wav).size);return createReadStream(wav).pipe(res)}
 if(req.method==='POST'&&req.url==='/result.m4a'){let chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{writeFileSync(output,Buffer.concat(chunks));res.end('ok')});return}
 res.statusCode=404;res.end()
})
await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore',windowsHide:true})
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ws
try{
 for(let i=0;i<100&&!existsSync(join(profile,'DevToolsActivePort'));i++)await wait(100)
 const dp=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]
 const targets=await(await fetch('http://127.0.0.1:'+dp+'/json/list')).json()
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl)
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
 let id=0;const pending=new Map()
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const q=pending.get(m.id);pending.delete(m.id);m.error?q.reject(m.error):q.resolve(m.result)}}
 function call(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}))})}
 await call('Page.enable');await call('Runtime.enable');await call('Page.navigate',{url:'http://127.0.0.1:'+port});await wait(900)
 console.log('Encoding 56 bars as AAC...')
 const r=await call('Runtime.evaluate',{expression:'(async()=>{for(let i=0;i<100&&!window.encodeAlbum;i++)await new Promise(r=>setTimeout(r,50));return window.encodeAlbum()})()',awaitPromise:true,returnByValue:true})
 if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails))
 console.log(JSON.stringify(r.result.value),output)
}finally{if(ws)ws.close();chrome.kill();await new Promise(r=>server.close(r))}
