
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

// A short private-use cinematic arrangement from the linked piano score.
// Reference: https://www.bilibili.com/opus/475959355102000359 (mm. 27–30).
// Synthesized instruments only; does not use the original commercial recording.
const rate = 44100
const beat = 22.5 / 32
const duration = 22.5
const n = Math.round(rate * duration)
const left = new Float32Array(n), right = new Float32Array(n)
const melody = [
  [[0,79,.5,71],[.5,86,.5,74],[1,86,.5,74],[1.5,79,.25,71],[1.75,79,.5,71],[2.25,86,.5,74],[2.75,86,.75,74],[3.5,79,.5]],
  [[0,79,.5,71],[.5,86,.5,74],[1,86,.25,74],[1.25,79,.5,71],[1.75,81,1.25,74],[3,79,.25],[3.25,78,.25],[3.5,76,.25],[3.75,78,.25]],
  [[0,79,.5,71],[.5,86,.5,74],[1,86,.5,74],[1.5,79,.25,71],[1.75,79,.5,71],[2.25,86,.5,74],[2.75,86,.75,74],[3.5,79,.5]],
  [[0,79,.5,71],[.5,86,.5,74],[1,86,.25,74],[1.25,79,.5,71],[1.75,81,1.25,74],[3,79,.25],[3.25,78,.25],[3.5,76,.25],[3.75,74,.25]],
]
const bass = [
  [[0,40],[.25,47],[.5,52],[.75,55],[1,59],[1.5,52],[2,48],[2.25,55],[2.5,60],[2.75,62],[3,64],[3.25,55],[3.5,60]],
  [[0,43],[.25,50],[.5,55],[.75,59],[1,62],[1.25,55],[1.5,59],[1.75,55],[2,42],[2.25,50],[2.5,54],[2.75,57],[3,62],[3.5,54]],
]
const harmony = [[40,47,55,59],[48,55,60,64],[43,50,55,59],[42,50,57,62]]
const TAU = Math.PI*2
const hz = midi => 440 * 2**((midi-69)/12)
let seed=214137
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function stereo(at,len,pan,fn) {
  const start=Math.round(at*rate), end=Math.min(n-start,Math.ceil(len*rate))
  if(end<=0)return
  const l=Math.cos((pan+1)*Math.PI/4), r=Math.sin((pan+1)*Math.PI/4)
  for(let i=0;i<end;i++){const sample=fn(i/rate,i); left[start+i]+=sample*l;right[start+i]+=sample*r}
}
// Several slightly inharmonic partials and two beating strings, with a
// brighter, rapid hammer transient and register-dependent decay.
function piano(at,midi,hold,amp,pan=0){
  const f=hz(midi), decay=1.8-Math.min(.9,(midi-43)*.014), vel=amp
  const phases=Array.from({length:8},()=>rnd()*0.6)
  const amps=[1,.44,.22,.13,.085,.056,.035,.025]
  const duration=Math.min(hold+.95,2.6)
  const stiffness=.00020+(midi-44)**2*.00000018
  const partials=amps.map((a,k)=>({a:a*(1+vel*.8*(k/7)),w:TAU*f*(k+1)*Math.sqrt(1+stiffness*(k+1)**2),d:1/(decay/(1+k*.36))}))
  stereo(at,duration,pan,(t)=>{
    const release=Math.exp(-Math.max(0,t-hold)*5.4)
    const attack=1-Math.exp(-t*440)
    let v=0
    for(let k=0;k<partials.length;k++){
      const {a,w,d}=partials[k], phase=phases[k]
      if(w>TAU*rate/2)continue
      v+=a*Math.exp(-t*d)*(Math.sin(w*t+phase)*.66+Math.sin(w*(1+(.0008+k*.00010))*t+phase+.16)*.34)
    }
    return vel*attack*release*(v*.68+(rnd()-.5)*Math.exp(-t*125)*.042)
  })
}
function pad(at,midi,len,amp,pan) {
  const f=hz(midi), phase=rnd()*TAU
  stereo(at,len+.52,pan,t=>{
    const env=(1-Math.exp(-t*5.5))*Math.exp(-Math.max(0,t-len)*7)
    const w=TAU*f*t+.017*Math.sin(TAU*4.4*t+phase)
    return amp*env*(Math.sin(w)+.30*Math.sin(w*2+.15)+.15*Math.sin(w*3+.3)+.22*Math.sin(w*.9985+phase))
  })
}
function thump(at,amp){
  stereo(at,.5,0,t=>amp*(1-Math.exp(-t*200))*Math.exp(-t*15)*Math.sin(TAU*(46*t+31*(1-Math.exp(-t*29))/29)))
}
for(let bar=0;bar<8;bar++){
  const start=bar*4*beat, theme=melody[bar%4], second=bar>=4
  for(let i=0;i<theme.length;i++){
    const [pos,note,hold,lower]=theme[i]
    const t=start+pos*beat
    const emphasis=pos===0?1.09:pos>=3?.88:1
    piano(t,note,hold*beat+.07,(second?.128:.141)*emphasis,-.06)
    if(lower)piano(t+.009,lower,hold*beat+.12,.078*emphasis,.12)
    if(second&&pos===0)piano(t+.014,note-12,hold*beat+.2,.038,.28)
  }
  for(const [pos,note] of bass[bar%2]){
    const emphasis=pos===0||pos===2?1.20:.76
    piano(start+pos*beat,note,.27*beat+.19,.067*emphasis,-.29+(note-49)*.012)
  }
  for(let half=0;half<2;half++){
    const notes=harmony[bar%2*2+half]
    const at=start+half*2*beat
    for(let i=0;i<notes.length;i++){
      pad(at,notes[i]+(i===0?0:12),2*beat,.015+(second?.004:0),[-.36,.36,-.59,.59][i])
    }
    piano(at,notes[0]-12,1.42*beat,.065,.01)
    thump(at,.047)
  }
}
// Small diffuse stereo room, short enough not to blur the melody.  End
// before the next opening; exported mixes also fade at the chosen duration.
const delays=[[.043,.16],[.071,.12],[.113,.092],[.173,.075],[.239,.052],[.310,.032]]
for(const [d,g] of delays){
  const offset=Math.floor(d*rate)
  for(let i=n-1;i>=offset;i--){const a=left[i-offset],b=right[i-offset];left[i]+=(a*.32+b*.68)*g;right[i]+=(b*.32+a*.68)*g}
}
let peak=0
for(let i=0;i<n;i++){peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))}
const factor=.79/peak
const wav=Buffer.alloc(44+n*4)
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*4,40)
for(let i=0;i<n;i++){
  const fade=Math.min(1,i/(rate*.004),(n-1-i)/(rate*.48))
  for(const [c,a] of [[0,left],[1,right]])wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,a[i]*factor*fade))*32767),44+4*i+2*c)
}
const file=process.argv[2]||new URL('../src/music/goodbye-chorus.wav',import.meta.url)
if(typeof file==='string')mkdirSync(dirname(file),{recursive:true});else mkdirSync(new URL('.',file),{recursive:true})
writeFileSync(file,wav)
console.log('Rendered',duration,'s,',rate,'Hz, peak',(.79).toFixed(2),wav.length,'bytes')
