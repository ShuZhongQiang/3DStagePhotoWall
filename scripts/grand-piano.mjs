
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Real Yamaha C5 sample recordings by Alexander Holm (Salamander Grand Piano,
// CC BY 3.0), distributed with TonePiano. See src/music/CREDITS.md.
// Samples are tooling-only; the app ships the finished two music masters.
const DEFAULT_SAMPLES=fileURLToPath(new URL('../.qa/salamander-pcm/',import.meta.url))
const names=['C','Cs','D','Ds','E','F','Fs','G','Gs','A','As','B']
const cache=new Map()
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
function getSample(midi,velocity,dir){
  const root=clamp(Math.round((midi-21)/3)*3+21,27,87)
  const key=names[root%12]+(Math.floor(root/12)-1)+'v'+velocity+'.wav'
  const id=join(dir,key)
  if(cache.has(id))return cache.get(id)
  const file=readFileSync(id)
  if(file.toString('ascii',0,4)!=='RIFF'||file.toString('ascii',8,12)!=='WAVE'||file.readUInt16LE(22)!==2||file.readUInt32LE(24)!==44100||file.readUInt16LE(34)!==16)throw Error('Invalid piano sample '+key)
  const length=(file.length-44)/4,left=new Float32Array(length),right=new Float32Array(length)
  let peak=0
  for(let i=0;i<length;i++){left[i]=file.readInt16LE(44+i*4)/32768;right[i]=file.readInt16LE(46+i*4)/32768;peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))}
  let begin=0
  // Preserve initial action noise and attack, remove only recorded silence.
  const threshold=Math.max(.00025,peak*.004)
  while(begin<length-1&&Math.max(Math.abs(left[begin]),Math.abs(right[begin]))<threshold)begin++
  begin=Math.max(0,begin-150)
  if(peak<.001)throw Error('Silent '+key)
  const s={root,peak,left,right,begin,length}
  cache.set(id,s);return s
}
export function createPiano({left,right,rate,sampleDir=process.env.PIANO_SAMPLE_DIR||DEFAULT_SAMPLES}){
  if(rate!==44100)throw Error('Grand piano renders at 44100 Hz')
  return function piano(at,midi,hold,amp,pan=0) {
    if(amp<=0)return
    const layer=amp<.058?5:amp<(midi>=72?.17:.145)?9:12
    const s=getSample(midi,layer,sampleDir)
    const ratio=2**((midi-s.root)/12)
    const start=Math.round(at*rate)
    const release=amp>=.085?.72:.43
    const end=Math.min(left.length-start,Math.floor((s.length-s.begin-1)/ratio),Math.ceil((hold+release*3.1)*rate))
    if(end<=0)return
    // The stereo sample retains the real instrument's width. Mild balance
    // rather than hard panning places bass left and treble near the centre.
    const level=amp/s.peak, gl=level*(pan>0?1-pan*.36:1),gr=level*(pan<0?1+pan*.36:1)
    const holdFrames=hold*rate, k=Math.exp(-1/(release*rate)), attackFrames=rate*.003
    let env=1
    for(let i=0;i<end;i++){
      if(i>holdFrames)env*=k
      const pos=s.begin+i*ratio,index=Math.floor(pos),f=pos-index
      const a=s.left[index]+(s.left[index+1]-s.left[index])*f,b=s.right[index]+(s.right[index+1]-s.right[index])*f
      const fade=Math.min(1,i/attackFrames,(end-i)/(rate*.018))
      const v=env*fade
      left[start+i]+=(a*.86+b*.14)*v*gl
      right[start+i]+=(b*.86+a*.14)*v*gr
    }
  }
}
// Soft room reflections, a DC/sub-bass cut, mild low-mid body boost, and
// gentle linked stereo compression. No heavy limiting: piano transients stay
// audible and the movie's SFX still has headroom.
export function warmMaster(left,right,rate,{film=false}={}){
  const taps=[[.029,.070],[.047,.10],[.071,.083],[.103,.061],[.149,.05],[.211,.035],[.281,.025],[.36,.018],[.47,.012],[.61,.008]]
  for(const [delay,gain] of taps){
    const offset=Math.floor(delay*rate)
    for(let i=left.length-1;i>=offset;i--){const l=left[i-offset],r=right[i-offset];left[i]+=(l*.37+r*.63)*gain;right[i]+=(r*.37+l*.63)*gain}
  }
  const alpha=f=>1-Math.exp(-2*Math.PI*f/rate)
  const sub=alpha(34),body=alpha(410),treble=alpha(3800)
  let sl=0,sr=0,bl=0,br=0,tl=0,tr=0,env=0
  const atk=Math.exp(-1/(rate*.008)),rel=Math.exp(-1/(rate*.15))
  let peak=0, sum=0
  for(let i=0;i<left.length;i++){
    let l=left[i],r=right[i]
    sl+=sub*(l-sl);sr+=sub*(r-sr);l-=sl;r-=sr
    bl+=body*(l-bl);br+=body*(r-br);tl+=treble*(l-tl);tr+=treble*(r-tr)
    // Body without excessive muddiness; subtly tame hammer brightness.
    l=l*.91+tl*.09+bl*.10;r=r*.91+tr*.09+br*.10
    const p=Math.max(Math.abs(l),Math.abs(r));env=p+(env-p)*(p>env?atk:rel)
    const threshold=film?.17:.13
    const g=env>threshold?Math.pow(threshold/env,.34):1
    left[i]=l*g;right[i]=r*g
    peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));sum+=left[i]*left[i]+right[i]*right[i]
  }
  if(peak<1e-6)throw Error('Master is silent')
  // A gentle soft knee matches perceived loudness without simply raising
  // the peak; the soft album master keeps more natural dynamics.
  const drive=film?.94:.62, ceiling=film?.75:.78, scale=ceiling/Math.tanh(drive)
  const gain=drive/peak
  sum=0
  for(let i=0;i<left.length;i++){
    left[i]=Math.tanh(gain*left[i])*scale;right[i]=Math.tanh(gain*right[i])*scale
    sum+=left[i]*left[i]+right[i]*right[i]
  }
  return {factor:1,peak:ceiling,rms:Math.sqrt(sum/(2*left.length))}
}
