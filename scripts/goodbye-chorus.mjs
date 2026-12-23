
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createPiano, warmMaster } from './grand-piano.mjs'

// A short private-use cinematic arrangement from the linked piano score.
// Reference: https://www.bilibili.com/opus/475959355102000359 (mm. 3–10, first verse; mm. 1–2 instrumental intro omitted).
// Yamaha C5 sampled piano and restrained synthesized accompaniment; no original commercial recording.
const rate = 44100
const beat = 22.5 / 32
const duration = 22.5
const n = Math.round(rate * duration)
const left = new Float32Array(n), right = new Float32Array(n)
// Verse data matches bars 3–10 of the full album arrangement. Move only
// the first pickup forward by one sixteenth so it lands on the visual burst.
const verse1 = [[0,74,.5],[.5,74,.25],[.75,74,.25],[1,74,.5],[1.5,67,.25],[1.75,74,.5],[2.25,74,.25],[2.5,74,.25],[2.75,74,.25],[3,74,.5],[3.5,67,.25],[3.75,69,.25]]
const verse2 = [[0,74,.25],[.25,74,.25],...verse1.slice(1)]
const answer1 = [[0,69,2],[3,67,.25],[3.25,69,.5],[3.75,74,.25]]
const answer2 = [[0,69,2],[3,76,.25],[3.25,78,.5],[3.75,79,.25]]
const rise1 = [[0,79,.25],[.25,79,.25],[.5,79,.25],[.75,79,.25],[1,79,.25],[1.25,78,.25],[1.5,76,.25],[1.75,76,1.25],[3,76,.25],[3.25,74,.5],[3.75,74,.25]]
const rise2 = [[0,74,.25],[.25,74,.25],[.5,74,.25],[.75,74,.25],[1,74,.25],[1.25,72,.25],[1.5,71,.25],[1.75,69,1.25],[3,67,.25],[3.25,69,.5],[3.75,74,.25]]
const answer3 = [[0,69,2],[3,79,.25],[3.25,78,.25],[3.5,76,.25],[3.75,78,.25]]
const melody = [verse1,answer1,verse2,answer2,rise1,rise2,verse2,answer3]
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
const piano = createPiano({ left, right, rate })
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
  const start=bar*4*beat, theme=melody[bar], second=bar>=4
  for(let i=0;i<theme.length;i++){
    const [pos,note,hold]=theme[i]
    const t=start+pos*beat
    const opening=bar===0&&pos<1.5
    const emphasis=pos===0?1.09:pos>=3?.90:1
    const level=(opening?.173:second?.148:.155)*emphasis
    // Preserve the first verse's actual notes and contour, not the chorus.
    // Reinforce selected notes underneath, never introducing a higher lead.
    piano(t,note,hold*beat+.08,level,-.025)
    if(pos===0||hold>=.5||opening&&pos===.5)
      piano(t+.008,note-12,hold*beat+.10,level*(opening?.31:.24),.10)
  }
  for(const [pos,note] of bass[bar%2]){
    const emphasis=pos===0||pos===2?1.20:.76
    if(bar!==0||pos>0) {
      const lift=bar===0&&pos<1.5?.50+pos*.25:1
      piano(start+pos*beat,note,.30*beat+.21,.057*emphasis*lift,-.22+(note-49)*.009)
    }
  }
  for(let half=0;half<2;half++){
    const notes=harmony[bar%2*2+half]
    const at=start+half*2*beat
    const first=bar===0&&half===0
    const delay=first?.38:0
    for(let i=0;i<notes.length;i++){
      pad(at+delay,notes[i]+(i===0?0:12),2*beat-delay,.015+(second?.004:0),[-.36,.36,-.59,.59][i])
    }
    piano(at+delay,notes[0]-12,1.60*beat-delay,first?.055:.082,.01)
    piano(at+delay+.018,notes[2],1.25*beat-delay,.039,-.12)
    piano(at+delay+.028,notes[3],1.25*beat-delay,.030,.10)
    // The existing explosion supplies the initial impact.
    if(!first)thump(at,.035)
  }
}
// Small diffuse stereo room, short enough not to blur the melody.  End
// before the next opening; exported mixes also fade at the chosen duration.
const { factor, peak, rms } = warmMaster(left, right, rate, { film: true })
const wav=Buffer.alloc(44+n*4)
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*4,40)
for(let i=0;i<n;i++){
  const fade=Math.min(1,i/(rate*.004),(n-1-i)/(rate*.48))
  for(const [c,a] of [[0,left],[1,right]])wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,a[i]*factor*fade))*32767),44+4*i+2*c)
}
const file=process.argv[2]||new URL('../src/music/goodbye-chorus.wav',import.meta.url)
if(typeof file==='string')mkdirSync(dirname(file),{recursive:true});else mkdirSync(new URL('.',file),{recursive:true})
writeFileSync(file,wav)
console.log('Rendered',duration,'s,',rate,'Hz, peak',peak.toFixed(2),wav.length,'bytes')
