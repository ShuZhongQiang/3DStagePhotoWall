
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createPiano, warmMaster } from './grand-piano.mjs'

// Personal playback arrangement of the user's provided 56-bar piano score.
// Film mode uses its existing separately mastered chorus asset.
// Yamaha C5 sampled piano; no commercial recording is used.
const rate = 44100
const beat = 60 / 68
const bars = []
const notes = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}
const pitch = name => {
  const [,letter,acc,oct] = /^([A-G])([#b]?)([0-8])$/.exec(name) || []
  if (!letter) throw Error('Invalid pitch: '+name)
  return 12*(Number(oct)+1)+notes[letter]+(acc==='#'?1:acc==='b'?-1:0)
}
// Positions/durations in sixteenth notes, with optional lower right-hand voice.
function phrase(s) {
  return s.trim().split(/\s+/).filter(Boolean).map(token => {
    const [pos,pitches,dur] = token.split(':')
    const [upper,lower] = pitches.split('/')
    return [Number(pos),pitch(upper),Number(dur||1),lower?pitch(lower):null]
  })
}
function stream(s) {return s.trim().split(/\s+/).map((name,i)=>[i,pitch(name),.88,null])}
const intro1=stream('B4 G4 D4 B4 G4 D4 B4 G4 D4 B4 G4 D4 B4 G4 D4 G4')
const intro2=stream('B4 G4 D4 B4 G4 D4 A4 F#4 D4 A4 F#4 D4 A4 F#4 D4 F#4')
const verse1=phrase('1:D5 2:D5 3:D5 4:D5:2 6:G4 7:D5:2 9:D5 10:D5 11:D5 12:D5:2 14:G4 15:A4')
const verse2=phrase('0:D5 1:D5 2:D5 3:D5 4:D5:2 6:G4 7:D5:2 9:D5 10:D5 11:D5 12:D5:2 14:G4 15:A4')
const answer1=phrase('0:A4:8 12:G4 13:A4:2 15:D5')
const answer2=phrase('0:A4:8 12:E5 13:F#5:2 15:G5')
const answer3=phrase('0:A4:8 12:G5 13:F#5 14:E5 15:F#5')
const rise1=phrase('0:G5 1:G5 2:G5 3:G5 4:G5 5:F#5 6:E5 7:E5:5 12:E5 13:D5:2 15:D5')
const rise2=phrase('0:D5 1:D5 2:D5 3:D5 4:D5 5:C5 6:B4 7:A4:5 12:G4 13:A4:2 15:D5')
const chorusA=phrase('0:G5:2 2:D6:2 4:D6:2 6:G5 7:G5:2 9:D6:2 11:D6:3 14:G5:2')
const chorusB=phrase('0:G5:2 2:D6:2 4:D6 5:G5:2 7:A5:5 12:G5 13:F#5 14:E5 15:F#5')
const chorusB2=phrase('0:G5:2 2:D6:2 4:D6 5:G5:2 7:A5:5 12:G5 13:F#5 14:E5 15:D5')
const chorusC=phrase('0:E5:2 2:G5:2 4:G5:2 6:D5 7:C5:2 9:G5:2 11:G5:3 14:D5:2')
const chorusD=phrase('0:D5:2 2:A5:2 4:A5 5:G5:2 7:A5:5 14:E5 15:F#5')
const chorusEnd=phrase('0:G5:2 2:D6:5 7:G5 8:D6:2 10:D6:2 12:G5:2 14:A5:2')
function harmonize(seq, type=0) {
  // Octave/diatonic reinforcement follows the piano score's fuller refrain.
  const pairs={74:67,76:67,78:69,79:71,81:74,83:74,84:76,86:74}
  return seq.map(([p,n,d,l])=>[p,n,d,l??(pairs[n]||n-12)])
}
const bridgeA=phrase('0:B5/D5:2 2:B5/D5 3:B5/D5 4:B5/D5 5:G5/B4:2 7:G5/B4:2 9:D5/G4:3 12:G5/B4 13:A5/C5:2 15:B5/D5')
const bridgeB=phrase('0:B5/D5 1:B5/D5 2:B5/D5 3:C6/E5 4:B5/D5 5:A5/C5:2 7:A5/C5:4 12:D5 13:G5/B4 14:A5/C5 15:B5/D5')
const bridgeC=phrase('0:B5/D5 1:B5/D5 2:B5/D5 3:B5/D5 4:B5/D5 5:A5/C5 6:G5/B4 7:F#5/A4:5 12:F#5/A4 13:G5/B4:2 15:Bb5/Eb5')
// Complete structure, bar numbers as in the reference. Empty spaces and
// longer notes preserve phrasing rather than filling every moment with sound.
bars.push(
 intro1,intro2,                     // 1–2
 verse1,answer1,verse2,answer2,      // 3–6
 rise1,rise2,verse2,answer3,          // 7–10
 chorusA,chorusB,chorusA,chorusB2,    // 11–14
 chorusC,chorusD,chorusEnd,phrase('0:A5:10 12:D5/B4:3'), // 15–18
 verse1,answer1,                     // 19–20
 phrase('0:D5 1:D5 2:D5 3:D5 4:D5:2 6:G4 7:D5:2 9:D5 10:D5 11:D5 12:D5 13:G5:2 15:A5'),
 phrase('0:A5:8 12:E5 13:F#5:2 15:G5'),
 phrase('0:G5 1:G5 2:G5 3:G5 4:G5 5:F#5 6:E5 7:E5:4 11:G4 12:E5 13:D5:2 15:D5'),
 phrase('0:D5 1:D5 2:D5 3:D5 4:D5 5:D5 6:B5 7:A5:5 12:G5 13:A5:2 15:B5'),
 phrase('0:B5 1:C6 2:B5 3:C6 4:B5:2 6:G5 7:G5:2 9:D5 10:D5 11:D5 12:D5 13:G5:2 15:A5'),
 phrase('0:A5:4 5:G5 6:B5 7:A5 12:G5 13:F#5 14:E5 15:F#5'), // 21–26
 harmonize(chorusA),harmonize(chorusB),harmonize(chorusA),harmonize(chorusB2), // 27–30
 harmonize(chorusC),harmonize(chorusD),harmonize(chorusEnd),
 phrase('0:A5/D5:8 11:D5 12:G5/B4 13:A5/C5:2 15:B5/D5'), // 31–34
 bridgeA,bridgeB,bridgeA,bridgeB,bridgeC, // 35–39
 phrase('0:Bb5/Eb5 1:Bb5/Eb5 2:Bb5/Eb5 3:Bb5/Eb5 4:Bb5/Eb5 5:A5/D5 6:G5/C5 7:F5/Bb4:5 12:F5/Bb4 13:G5/Bb4:2 15:Ab5/C5'),
 phrase('0:Ab5/C5:2 2:Eb5/Bb4:5 8:Eb5/Eb4 9:Eb5/Eb4:2 11:F5/F4:2 13:G5/G4:2 15:G5/G4'),
 phrase('0:G5/G4:9 12:D5/Bb4:3'), // 40–42
 intro1,intro2,intro1,phrase('0:B4 1:G4 2:D4 3:B4 4:G4 5:D4 6:A4 7:F#4 12:D5/E4 13:D5/E4:2 15:E5/F#4'), // 43–46
 harmonize(chorusA),harmonize(chorusB),harmonize(chorusA),harmonize(chorusB2),
 harmonize(chorusC),harmonize(chorusD),harmonize(chorusEnd),phrase('0:A5/D5:8 12:D5/B4:3'), // 47–54
 phrase('1:D6 2:D6 3:D6 4:D6:2 6:G5 7:D6:2 9:D6 10:D6 11:D6 12:D6:2 14:G5:2'),
 phrase('0:A5:15') // 55–56
)
if(bars.length!==56)throw Error('Expected 56 bars: '+bars.length)
const duration = (bars.length + .05*3 + .10 + .13) * 4 * beat + 1.6
const n = Math.round(rate * duration)
const left = new Float32Array(n), right = new Float32Array(n)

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


const harmony=[[40,47,55,59],[48,55,60,64],[43,50,55,59],[42,50,57,62]]
const ebHarmony=[[48,55,63,67],[44,51,60,63],[51,58,63,67],[46,53,62,65]]
const arpA=[0,1,2,3,1,2,3,2]
const arpB=[0,1,2,3,2,1,3,2]
function dynamics(b){
  if(b<2)return .62
  if(b<10)return .75
  if(b<18)return .83
  if(b<26)return .81
  if(b<34)return .99
  if(b<42)return 1.04
  if(b<46)return .66
  if(b<54)return 1.02
  return b===54?.53:.45
}
let start = 0
for(let bar=0;bar<bars.length;bar++){
  const shape=dynamics(bar), theme=bars[bar]
  const quiet=bar<2||bar>=42&&bar<46||bar>=54
  const energetic=bar>=26&&bar<42||bar>=46&&bar<54
  // Gentle rubato at the opening, sectional transitions and final resolution.
  const rubato=bar===17||bar===41||bar===53?1.05:bar===54?1.10:bar===55?1.13:1
  const b=beat*rubato
  for(let i=0;i<theme.length;i++){
    const [pos,note,units,lower]=theme[i]
    if(pos<0||pos>15||units<=0||units+pos>16.001)throw Error('Bad duration in bar '+(bar+1))
    const t=start+pos*b/4
    const emphasis=(pos%4===0?1.08:pos%2===0?1:.91)*(0.965+.07*rnd())
    const hold=units*b/4*(quiet?.90:1.02)+.12
    const level=(quiet?.102:.142)*shape*emphasis
    // Revoice the high refrain and final phrase an octave lower,
    // while keeping the original melodic shape and note timing.
    const highPhrase=(bar>=10&&bar<18)||(bar>=26&&bar<42)||(bar>=46&&bar<56)
    const lead=note-(highPhrase?12:0)
    piano(t,lead,hold,level,-.025+(lead-65)*.006)
    if(lower!==null){const support=lower>=lead?lower-12:lower;if(support!==lead)piano(t+.008,support,hold+.12,level*.36,.12)}
    if(highPhrase&&energetic&&(pos===0||pos===2||pos===8||pos===9))piano(t+.012,note,hold*.83,level*.20,.15)
  }
  // The left hand is revoiced for a quieter, continuous desktop soundtrack:
  // sparse intro, broken chords in the verse, flowing arpeggios in the refrain.
  for(let half=0;half<2;half++){
    let chords=bar>=39&&bar<=41?ebHarmony:harmony
    let keys=chords[bar%2*2+half]
    if(bar===41&&half===1)keys=[51,58,63,67]
    if(bar===55)keys=[43,50,55,59]
    const at=start+half*2*b
    const root=keys[0]
    piano(at,root,1.84*b,.088*shape,-.21)
    if(quiet){
      if(bar!==55){piano(at+.75*b,keys[1]+12,1.10*b,.034*shape,-.17);piano(at+.018,keys[2],1.15*b,.025*shape,.02)}
    }else{
      const slots=energetic?8:4
      const arp=half%2?arpB:arpA
      for(let j=1;j<slots;j++){
        const idx=arp[Math.floor(j*(8/slots))]
        let key=keys[idx]
        if(idx===1&&j>=4)key+=12
        piano(at+j*2*b/slots,key,.49*b,.052*shape*(j%2?.88:1),-.22+(key-48)*.007)
      }
      // A restrained warm pad; no drums in album mode.
      if(energetic||bar>=10&&bar<18){
        piano(at+.018,keys[2],1.50*b,.033*shape,-.09)
        piano(at+.032,keys[3],1.50*b,.027*shape,.11)
        for(let i=1;i<keys.length;i++)pad(at,keys[i]+12,1.95*b,.009*shape,[-.32,.32,-.5,.5][i])
      }
    }
  }
  start+=4*b
}
// Allow the closing chord to decay; the slight head/tail margins avoid a
// click when a long-running frame loops back to the opening.
const { factor, peak, rms } = warmMaster(left, right, rate, { film: false })
const wav=Buffer.alloc(44+n*4)
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*4,40)
for(let i=0;i<n;i++){
  const fade=Math.min(1,i/(rate*.006),(n-1-i)/(rate*1.35))
  wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,left[i]*factor*fade))*32767),44+4*i)
  wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,right[i]*factor*fade))*32767),46+4*i)
}
const target=process.argv[2]||new URL('../.qa/goodbye-album-full.wav',import.meta.url)
if(typeof target==='string')mkdirSync(dirname(target),{recursive:true});else mkdirSync(new URL('.',target),{recursive:true})
writeFileSync(target,wav)
console.log('Rendered',bars.length,'bars',duration.toFixed(2),'seconds; peak',peak.toFixed(3),'bytes',wav.length)
