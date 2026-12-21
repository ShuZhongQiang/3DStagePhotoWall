import { createRenderer, quad } from './render.mjs'
import { backdrop, platform, glint, vignette, tiles, picture, seedRandom, softFill, soften, floorGloss } from './light.mjs'
import { sequence, heroSize, clamp, wall, inside, createWallCache } from './animation.mjs'
import { paletteById } from './palettes.mjs'

const random = seedRandom(8760)
const sparks = Array.from({ length: 164 }, () => [random(), random(), random(), random()])
const layer = (name, img, points, alpha = 1, bottom = alpha) => [name, img, [{ points, alpha, bottom }]]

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
  render(time, mode, options, reduced = false) {
    const { a, screen } = this
    let photo = this.photo
    const seq = sequence(time, mode, options, reduced)
    const { travel, open, calm, pulse } = seq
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
        t = still * (0.68 + i * 0.28) + 3 * i
      const x = a * 0.5 + r * Math.cos(t),
        y = 0.75 + 0.155 * r * Math.sin(t)
      dot(x, y, 0.044, 0.044, 0.85)
      dot(x, y, 0.095, 0.004, 1)
    }
    // Slow glints crawling across the polished floor.
    for (let i = 0; i < 9; i++) {
      const [sx, sy, sz, sv] = sparks[120 + i]
      const gx = ((sx + still * (0.012 + sz * 0.022)) % 1.08) * a
      const gy = 0.79 + sy * 0.16
      const flick = reduced ? 0.55 : Math.max(0, Math.sin(travel * (0.55 + sv * 0.6) + i * 2.1)) ** 3
      dot(gx, gy, 0.008 + sz * 0.02, 0.0012 + sv * 0.0012, 0.24 * flick)
    }
    if (seq.film && !reduced) {
      // Two waves of light leave the stage and follow the spreading cards;
      // the second wash is held back a little so the beats are not identical.
      for (const [beat, gain] of [
        [2.65, 1],
        [9.26, 0.8],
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
    const { top, height, x, w, bleed: p, foot } = heroSize(a, photo, seq, options)
    const art = quad(x - w / 2 - p, top - p, w + 2 * p, height + 2 * p)
    this.heroBounds = quad(x - Math.min(w * 0.5, height * 0.31), top, Math.min(w, height * 0.62), height)
    const layers = [
      layer('night', this.sky, screen),
      ['photos', this.tiles.sheet, cells],
      layer('shade', this.shade, screen),
      // Floor sheen and reflections live above the vignette so the stage floor
      // stays lit, while the card bottoms still sink into the shadow.
      layer('gloss', this.gloss, screen, clamp(open * (0.74 + (reduced ? 0 : 0.1 * Math.sin(travel * 0.9) + pulse * 0.22)))),
      ['mirror', this.tiles.reflect, mirrors],
      layer('rings', this.rings, screen, clamp(open * glow)),
      ['dust', this.glint, lights],
    ]
    if (photo.cut && open > 0.01) {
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
        [{ points: reflected, rect: [0, start, 1, end - start], alpha: 0, bottom: 1.15 * open * fade }],
      ])
    }
    if (open < 1) {
      layers.push(layer('backfill', this.blurred, screen, 0.22 * (1 - open)))
      layers.push(layer('start', this.original, quad(x - w / 2, top, w, height), 1 - open ** 0.48))
    }
    layers.push(layer('hero', photo.image, art, (photo.cut ? 1 : open) * fade))
    this.renderer.render(layers)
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
