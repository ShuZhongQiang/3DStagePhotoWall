import { createRenderer, quad } from './render.mjs'
import {
  backdrop,
  platform,
  glint,
  vignette,
  tiles,
  picture,
  seedRandom,
  softFill,
  soften,
  floorGloss,
  solid,
  burstDust,
  singularity,
} from './light.mjs'
import { sequence, heroSize, clamp, wall, inside, createWallCache, marqueeMotion } from './animation.mjs'
import { BEATS, SNAP_CUES, marqueeIndices } from './cues.mjs'
import { paletteById } from './palettes.mjs'

const random = seedRandom(8760)
const sparks = Array.from({ length: 164 }, () => [random(), random(), random(), random()])
const layer = (name, img, points, alpha = 1, bottom = alpha) => [name, img, [{ points, alpha, bottom }]]
const smooth = (t, a, b) => {
  const k = clamp((t - a) / (b - a))
  return k * k * (3 - 2 * k)
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas
    this.renderer = createRenderer(canvas)
    this.drag = 0
    this.dragVel = 0
    this.dragging = false
    this.zoom = 1
    this.zoomTarget = 1
    this.wallCache = createWallCache()
    this.ghostCache1 = createWallCache()
    this.ghostCache2 = createWallCache()
    this.flashTex = solid('#fff4e4')
    this.dimTex = solid('#050302')
    this.setTheme('darkroom')
  }
  resetMotion() {
    this.drag = 0
    this.dragVel = 0
    this.zoom = 1
    this.zoomTarget = 1
  }
  // Re-colour every stage surface for a palette without touching the photo data.
  setTheme(id) {
    const next = paletteById(id)
    if (this.palette?.id === next.id) return
    this.palette = next
    this.glint = glint(next)
    this.buildScenery()
    this.buildPrints()
  }
  buildScenery() {
    if (!this.width) return
    this.sky = backdrop(this.a, this.height, this.palette)
    this.gloss = floorGloss(this.a, this.height, this.palette)
    this.rings = platform(this.a, this.height, this.palette)
    this.shade = vignette(this.a, this.palette)
    this.dustTex = burstDust(this.palette)
    this.coreTex = singularity(this.palette)
  }
  buildPrints() {
    if (!this.images || !this.original) return
    this.tiles = tiles(this.images, this.palette)
    // Soft, dimmed sheet for floor reflections only; cards stay crisp.
    this.tiles.reflect = soften(this.tiles.sheet, 3, 0.7, 0.84, 0.5)
    this.blurred = softFill(this.original, this.palette)
    this.photo = { ...picture(this.cutout || this.original, this.hasCut, this.palette), cut: this.hasCut }
    if (this.photo.cut) this.photo.reflect = soften(this.photo.image, 4, 0.76, 0.86, 0.5)
    this.frameIndex = undefined
  }
  setPhotos(images, main, cutout, original = images[main]) {
    const fresh = this.images !== images
    this.images = images
    this.main = main
    this.cutout = cutout
    this.hasCut = !!cutout
    this.original = original
    if (fresh) {
      this.tiles = tiles(images, this.palette)
      this.tiles.reflect = soften(this.tiles.sheet, 3, 0.7, 0.84, 0.5)
    }
    this.frameIndex = undefined
    this.blurred = softFill(this.original, this.palette)
    this.photo = { ...picture(cutout || this.original, this.hasCut, this.palette), cut: this.hasCut }
    if (this.photo.cut) this.photo.reflect = soften(this.photo.image, 4, 0.76, 0.86, 0.5)
  }
  resize(w, h) {
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    this.renderer.resize(w, h)
    this.a = w / h
    this.buildScenery()
    this.screen = quad(0, 0, this.a, 1)
  }
  marqueeLayers(seq, a, opacity = 1, prefix = '') {
    const idx = seq.marqueeIndex
    const shot = marqueeIndices(this.images.length, this.main)[idx]
    const layers = [
      layer(prefix+'night', this.sky, this.screen, opacity),
      layer(prefix+'shade', this.shade, this.screen, opacity),
    ]
    if (shot < 0) {
      // A single-photo album still has a deliberate opening: a quiet seed
      // of light rather than repeating and spoiling the only portrait.
      const pulse = 0.5 + 0.5 * Math.sin(seq.t * Math.PI * 2.2)
      const r = Math.min(a * 0.18,0.12) * (0.84 + 0.18 * pulse)
      layers.push(layer(prefix+'memory-seed',this.coreTex,quad(a/2-r,0.44-r,r*2,r*2),opacity*(0.65+0.22*pulse)))
      return layers
    }
    const img = this.images[shot]
    const ratio = img.width / img.height
    const { x, scale, fit, angle, trail } = marqueeMotion(seq.t, idx, a, ratio)
    const w = ratio * fit * scale, h = fit * scale
    const boxAt = (cx, cy, s=1) => {
      const co = Math.cos(angle), si = Math.sin(angle)
      return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) => [
        cx + (u*w*co-v*h*si)*s/2, cy + (u*w*si+v*h*co)*s/2, 1,
      ])
    }
    // Hold the previous memory during the first few arrival frames, so a
    // new photo never cuts to an empty screen.
    if (idx > 0 && trail > 0) {
      const last = this.images[marqueeIndices(this.images.length,this.main)[idx-1]]
      const lr = last.width / last.height, lh = Math.min(0.735, a*0.88/lr)
      layers.push(layer(prefix+'marquee-last',last,quad(a/2-lr*lh/2,0.5-lh/2,lr*lh,lh),opacity*trail*0.65))
      const dir = idx % 2 ? -1 : 1
      layers.push([prefix+'marquee-trail',img,[1,2].map((n)=>({points:boxAt(x+dir*a*0.085*n,0.5),alpha:opacity*trail*(0.18/n),brightness:0.85}))])
    }
    layers.push(layer(prefix+'marquee',img,boxAt(x,0.5),opacity))
    return layers
  }
  renderMarquee(seq, a) {
    this.heroBounds = null
    this.visible = []
    this.renderer.render(this.marqueeLayers(seq,a))
  }
  render(time, mode, options, reduced = false) {
    const { a, screen } = this
    const seq = sequence(time, mode, options, reduced)
    if (seq.marquee) return this.renderMarquee(seq, a)
    let photo = this.photo
    const { travel, open, calm, pulse, film, t } = seq
    const frameCycle = calm && options.cycle && this.images.length > 1
    const index = frameCycle ? (this.main + Math.floor(time / 18)) % this.images.length : this.main
    if (index !== this.main) {
      if (this.frameIndex !== index) {
        this.frameIndex = index
        this.framePhoto = picture(this.images[index], false, this.palette)
      }
      photo = this.framePhoto
    }
    const fade = frameCycle ? clamp(Math.min(time % 18, 18 - (time % 18)) * 1.45) : 1
    const cells = wall(a, this.images.length, seq, options, this.drag, this.zoom, this.wallCache)
    this.visible = cells
    const mirrors = []
    for (const cell of cells) {
      cell.rect = this.tiles.rects[cell.index]
      // The floor reflection belongs to the stage: same projected foot, but
      // drawn from the blurred sheet as its own layer below the vignette.
      if (cell.mirror) mirrors.push({ rect: cell.rect, points: cell.mirror, alpha: 0, bottom: cell.floor })
    }
    // Two previous 30 fps samples become fading trails behind the burst cards.
    const ghosts = []
    if (film && !reduced && t >= BEATS.burst && t <= BEATS.landEnd && cells.length) {
      const env = smooth(t, BEATS.burst, BEATS.burst + 0.1) * (1 - smooth(t, BEATS.landEnd - 0.2, BEATS.landEnd))
      if (env > 0.001) {
        const prev1 = wall(
          a,
          this.images.length,
          sequence(time - 1 / 30, mode, options, false),
          options,
          this.drag,
          this.zoom,
          this.ghostCache1,
        )
        const prev2 = wall(
          a,
          this.images.length,
          sequence(time - 2 / 30, mode, options, false),
          options,
          this.drag,
          this.zoom,
          this.ghostCache2,
        )
        const byKey1 = new Map(prev1.map((cell) => [cell.key, cell]))
        const byKey2 = new Map(prev2.map((cell) => [cell.key, cell]))
        for (const cell of cells) {
          const g2 = byKey2.get(cell.key)
          if (g2)
            ghosts.push({
              points: g2.points,
              rect: this.tiles.rects[g2.index],
              alpha: env * 0.12,
              bottom: env * 0.12,
              brightness: g2.brightness,
            })
          const g1 = byKey1.get(cell.key)
          if (g1)
            ghosts.push({
              points: g1.points,
              rect: this.tiles.rects[g1.index],
              alpha: env * 0.25,
              bottom: env * 0.25,
              brightness: g1.brightness,
            })
        }
      }
    }
    const lights = []
    // Reduced motion keeps the light points but stops them from drifting and
    // flickering; the waves and pulse are dropped entirely.
    const still = reduced ? 0 : travel
    const glow = options.glow * (reduced ? 0.92 : 0.92 + 0.13 * Math.sin(travel * 2) + pulse * 0.4)
    const rw = Math.min(0.355, a * 0.48)
    const dot = (x, y, rx, ry, b) =>
      lights.push({ points: quad(x - rx, y - ry, rx * 2, ry * 2), alpha: clamp(b * glow * open) })
    for (let i = 0; i < (calm ? 45 : sparks.length); i++) {
      const [x, y, s, v] = sparks[i]
      const phase = v * 28 + still * 0.8
      const r = 0.002 + 0.012 * s ** 3
      const px = x * a + Math.cos(phase * 0.5) * 0.018
      const py = 1 - ((y + still * (0.009 + v * 0.012)) % 1)
      dot(px, py, r, r, (0.5 + 0.42 * Math.sin(phase * 2.4)) * (0.26 + 0.71 * s))
    }
    for (let i = 0; i < 5; i++) {
      const r = rw * [1, 0.77, 1.13, 0.51, 0.98][i],
        t2 = still * (0.68 + i * 0.28) + 3 * i
      const x = a * 0.5 + r * Math.cos(t2),
        y = 0.75 + 0.155 * r * Math.sin(t2)
      dot(x, y, 0.044, 0.044, 0.85)
      dot(x, y, 0.095, 0.004, 1)
    }
    // Slow glints crawling across the polished floor; each snap adds a small
    // landing shimmer along the bottom edge.
    const landPulse =
      film && !reduced && t >= BEATS.landStart && t < BEATS.landEnd + 0.15
        ? SNAP_CUES.reduce((sum, at) => sum + Math.exp(-(((t - at) / 0.055) ** 2)), 0)
        : 0
    for (let i = 0; i < 9; i++) {
      const [sx, sy, sz, sv] = sparks[120 + i]
      const gx = ((sx + still * (0.012 + sz * 0.022)) % 1.08) * a
      const gy = 0.79 + sy * 0.16
      const flick = reduced ? 0.55 : Math.max(0, Math.sin(travel * (0.55 + sv * 0.6) + i * 2.1)) ** 3
      dot(gx, gy, 0.008 + sz * 0.02, 0.0012 + sv * 0.0012, 0.24 * flick + 0.5 * landPulse)
    }
    if (seq.film && !reduced) {
      // Two waves of light leave the stage and follow the spreading cards;
      // the second wash is held back a little so the beats are not identical.
      for (const [beat, gain] of [
        [BEATS.burst, 1],
        [BEATS.accent2, 0.8],
      ]) {
        const phase = (seq.t - beat) / 1.32
        if (phase < 0 || phase > 1) continue
        const distance = 1 - (1 - phase) ** 2
        for (let i = 0; i < 95; i++) {
          const [u, v, k] = sparks[i],
            angle = u * Math.PI * 2
          const dx = Math.cos(angle) * (0.21 + 0.6 * v) * a
          const dy = Math.sin(angle) * (0.24 + 0.39 * k)
          const cx = a * 0.5 + distance * dx,
            cy = 0.53 + distance * dy
          const len = (1 - phase) * (0.04 + 0.08 * k)
          const strength = Math.sin(Math.PI * phase) * (0.35 + 0.6 * v) * gain
          dot(cx, cy, 0.017, 0.017, strength)
          const x1 = cx - dx * len,
            y1 = cy - dy * len
          const tx = -dy * 0.003,
            ty = dx * 0.003
          lights.push({
            points: [
              [x1 - tx, y1 - ty, 1],
              [cx - tx, cy - ty, 1],
              [cx + tx, cy + ty, 1],
              [x1 + tx, y1 + ty, 1],
            ],
            alpha: clamp(strength * glow),
          })
        }
        dot(a * 0.5, 0.575, a * 0.86, 0.028, 0.5 * (1 - phase) * gain)
      }
    }
    const hero = heroSize(a, photo, seq, options)
    const opening = film && !reduced
    const focus = 0.44 - 0.012 * clamp((1.28 - a) / 0.8)
    const reveal = opening ? seq.heroReveal : 1
    const { top, height, x, w, bleed: p, foot } = hero
    const art = quad(x - w / 2 - p, top - p, w + 2 * p, height + 2 * p)
    this.heroBounds = reveal > 0.1 ? quad(x - Math.min(w * 0.5, height * 0.31), top, Math.min(w, height * 0.62), height) : null
    // Spiral inhale: every non-hero print starts on an outer golden-angle ring
    // and races inward, ending tiny and faded just before the charge.
    const suckItems = []
    if (film && !reduced && t >= BEATS.suck && t < BEATS.burst && seq.suck > 0 && seq.suck < 1 && this.images.length > 1) {
      const centerX = a / 2, centerY = focus
      const s = seq.suck
      const diag = Math.hypot(a, 1)
      const fadeSuck = 1 - smooth(s, 0.85, 1)
      const spin = (1 - s) * 1.8
      const scale = 0.22 - 0.16 * s
      const half = (0.34 * scale) / 2
      const cs = Math.cos(-spin),
        sn = Math.sin(-spin)
      let k = 0
      for (let i = 0; i < this.images.length; i++) {
        if (i === this.main) continue
        const ang0 = k * 2.39996
        const r0 = diag * (0.65 + 0.25 * ((k * 0.61803398875) % 1))
        const rad = r0 * (1 - s)
        const ang = ang0 + spin
        const cx = centerX + Math.cos(ang) * rad
        const cy = centerY + Math.sin(ang) * rad
        const corner = (u, v) => [cx + u * cs - v * sn, cy + u * sn + v * cs, 1]
        suckItems.push({
          points: [corner(-half, -half), corner(half, -half), corner(half, half), corner(-half, half)],
          rect: this.tiles.rects[i],
          alpha: fadeSuck,
          bottom: fadeSuck,
          brightness: 1,
        })
        k++
      }
    }
    const layers = [
      layer('night', this.sky, screen),
      ['ghost', this.tiles.sheet, ghosts],
      ['photos', this.tiles.sheet, cells],
      layer('shade', this.shade, screen),
      // Floor sheen and reflections live above the vignette so the stage floor
      // stays lit, while the card bottoms still sink into the shadow.
      layer('gloss', this.gloss, screen, clamp(open * (0.74 + (reduced ? 0 : 0.1 * Math.sin(travel * 0.9) + pulse * 0.22)))),
      ['mirror', this.tiles.reflect, mirrors],
      layer('rings', this.rings, screen, clamp(open * glow)),
    ]
    if (opening && t >= BEATS.suck && t < BEATS.burst) {
      const radius = (0.19 - 0.105 * seq.suck - 0.022 * seq.charge) * Math.min(1,a*1.7)
      const alpha = smooth(t, BEATS.suck, BEATS.suck+0.12)
      const spin = (t-BEATS.suck)*3.8
      const core = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
        a/2 + radius*(u*Math.cos(spin)-v*Math.sin(spin)),
        focus + radius*(u*Math.sin(spin)+v*Math.cos(spin)),1])
      layers.push(layer('singularity',this.coreTex,core,alpha))
    }
    const burstCloud = [], burstSparks = []
    if (opening && t >= BEATS.burst && t < BEATS.burst + 1.72) {
      const elapsed = t - BEATS.burst
      const diagonal = Math.hypot(a/2, Math.max(focus,1-focus))
      for(let i=0;i<sparks.length;i++){
        const [u,v,k,z] = sparks[i]
        const delay = k*0.085, age = elapsed-delay
        if(age<0) continue
        const life = 0.65 + z*0.95
        const q = clamp(age/life)
        if(q>=1) continue
        const ang = u*Math.PI*2 + 0.25*(1-q)*Math.sin(v*6.28)
        const distance = diagonal*(0.15+1.32*v)*(1-(1-q)**2.4)
        const px = a/2 + Math.cos(ang)*distance, py = focus + Math.sin(ang)*distance
        const alpha = smooth(age,0,0.08)*(1-smooth(q,0.43,1))
        if(i%3===0){
          const size = (0.045+0.12*k)*(0.42+1.3*q)
          burstCloud.push({points:quad(px-size,py-size*0.72,size*2,size*1.44),alpha:alpha*(0.38+z*0.42)})
        } else {
          const size = 0.002+0.011*k
          const len = 0.014+0.10*v*(1-q)
          const dx=Math.cos(ang),dy=Math.sin(ang)
          burstSparks.push({points:[[px-dx*len-dy*size,py-dy*len+dx*size,1],[px-dy*size,py+dx*size,1],[px+dy*size,py-dx*size,1],[px-dx*len+dy*size,py-dy*len-dx*size,1]],alpha:alpha*(0.44+0.52*k)})
        }
      }
      layers.push(['blast-dust',this.dustTex,burstCloud],['blast-sparks',this.glint,burstSparks])
    }
    layers.push(['dust', this.glint, lights])
    if (photo.cut && open > 0.01 && reveal > 0.01) {
      const span = 0.157
      const squash = 0.58
      const srcHeight = height + 2 * p
      const end = (foot - top + p) / srcHeight
      const start = Math.max(0, end - span / (0.82 * srcHeight))
      const depth = span * squash
      const reflected = quad(x - w / 2 - p, foot + depth, w + 2 * p, -depth)
      layers.push([
        'reflection',
        photo.reflect || photo.image,
        [{ points: reflected, rect: [0, start, 1, end - start], alpha: 0, bottom: 1.15 * open * fade * reveal }],
      ])
    }
    if (suckItems.length) layers.push(['suck', this.tiles.sheet, suckItems])
    if (open < 1 && (!opening || t >= BEATS.burst)) {
      layers.push(layer('backfill', this.blurred, screen, 0.22 * (1 - open) * reveal))
      layers.push(layer('start', this.original, quad(x - w / 2, top, w, height), (1 - open ** 0.48) * reveal))
    }
    const heroAlpha = (photo.cut ? 1 : open) * fade * reveal
    const heroGain = 1 + (opening ? 0.15 * seq.exposure * reveal : 0)
    if (heroAlpha > 0.001) layers.push(['hero', photo.image, [{ points: art, alpha: heroAlpha, bottom: heroAlpha, brightness: heroGain }]])
    if (burstCloud.length) layers.push(['foreground-dust', this.dustTex, burstCloud.filter((_,i)=>i%4===0).map(c=>({...c,alpha:c.alpha*0.42}))])
    if (!reduced) {
      const dimAlpha = film && t >= BEATS.charge && t < BEATS.burst ? 0.62 * seq.charge : 0
      if (dimAlpha > 0) layers.push(layer('dim', this.dimTex, screen, clamp(dimAlpha)))
      if (seq.flash > 0) layers.push(layer('flash', this.flashTex, screen, clamp(seq.flash)))
      if (seq.exposure > 0) layers.push(layer('exposure', this.flashTex, screen, clamp(0.22 * seq.exposure)))
      if (seq.punch > 0.0005 || seq.shake > 0.0005) {
        // Camera punch + shake: one similarity transform for every scene layer
        // (the full-screen flash/dim/exposure washes stay anchored to the lens).
        const focus = 0.44 - 0.012 * clamp((1.28 - a) / 0.8)
        const sc = 1 + 0.04 * seq.punch
        const frame = Math.floor(t * 30)
        const r1 = Math.abs(Math.sin(frame * 12.9898 + 4.1) * 43758.5453) % 1
        const r2 = Math.abs(Math.sin(frame * 78.233 + 1.7) * 43758.5453) % 1
        const sx = (r1 - 0.5) * 0.012 * seq.shake
        const sy = (r2 - 0.5) * 0.012 * seq.shake
        const cx = a / 2,
          cy = focus
        for (let li = 0; li < layers.length; li++) {
          const [name, img, items] = layers[li]
          if (name === 'flash' || name === 'dim' || name === 'exposure') continue
          layers[li] = [
            name,
            img,
            items.map((item) => ({
              ...item,
              points: item.points.map(([px, py, pz]) => [cx + (px - cx) * sc + sx, cy + (py - cy) * sc + sy, pz]),
            })),
          ]
        }
      }
    }
    // Return to precisely the opening composition without showing the
    // main photo in the next cold open. The last frame equals the first.
    if (opening && t >= 14.1) {
      const fadeLoop = smooth(t,14.1,15)
      layers.push(...this.marqueeLayers({t:0,marqueeIndex:0},a,fadeLoop,'loop-'))
      if(fadeLoop > 0.99) this.heroBounds=null
    }
    this.renderer.render(layers, opening ? { implode: seq.warp, wave: seq.wave, radius: seq.shock, focus } : null)
  }
  hit(x, y) {
    if (this.heroBounds && inside(this.heroBounds, x, y)) return this.main
    return this.visible
      ?.slice()
      .reverse()
      .find((i) => i.alpha > 0.1 && inside(i.points, x, y))?.index
  }
  dispose() {
    this.renderer.dispose()
  }
}
