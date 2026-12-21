export function surface(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  return c.getContext('2d')
}

// Keep only a bounded set of pixels decoded for background cards. One large
// original is loaded separately for the hero. Avoid decoding 120 full images at once.
export async function wallImages(sources, load) {
  const images = []
  const limit = sources.length > 48 ? 384 : sources.length > 20 ? 544 : 1024
  let next = 0
  async function prepare() {
    while (next < sources.length) {
      const i = next++
      const img = await load(sources[i])
      const factor = limit / Math.max(img.width, img.height)
      if (factor >= 1) images[i] = img
      else {
        const small = surface(Math.max(1, img.width * factor), Math.max(1, img.height * factor))
        small.imageSmoothingQuality = 'high'
        small.drawImage(img, 0, 0, small.canvas.width, small.canvas.height)
        images[i] = small.canvas
      }
    }
  }
  await Promise.all([prepare(), prepare(), prepare()])
  return images
}

export function seedRandom(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

export function aura(ctx, x, y, rx, ry, rgb, energy) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  for (const [r, k] of [
    [0, 1],
    [0.18, 0.69],
    [0.48, 0.25],
    [0.8, 0.042],
    [1, 0],
  ]) {
    g.addColorStop(r, `rgba(${rgb},${k * energy})`)
  }
  ctx.fillStyle = g
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}
const ember = '255,90,42',
  amber = '255,179,71',
  gold = '255,222,168',
  paper = '255,244,224'
const tau = 2 * Math.PI

export function backdrop(a, pixels) {
  const h = Math.min(1600, Math.max(800, pixels), 3500 / a)
  const ctx = surface(a * h, h)
  const w = ctx.canvas.width
  const rand = seedRandom(231)
  ctx.fillStyle = '#0c0705'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'lighter'
  // Darkroom light leaks: deep ember on both sides, amber pooling at the horizon.
  aura(ctx, 0.29 * w, 0.42 * h, 0.68 * w, 0.55 * h, '156,46,18', 0.52)
  aura(ctx, 0.77 * w, 0.38 * h, 0.56 * w, 0.5 * h, '122,34,12', 0.42)
  aura(ctx, 0.5 * w, 0.57 * h, 0.44 * w, 0.5 * h, ember, 0.42)
  aura(ctx, 0.44 * w, 0.51 * h, 0.2 * w, 0.36 * h, amber, 0.34)
  aura(ctx, 0.64 * w, 0.58 * h, 0.18 * w, 0.4 * h, '255,126,64', 0.3)
  aura(ctx, 0.84 * w, 0.12 * h, 0.32 * w, 0.085 * h, gold, 0.2)
  // Loose warm bokeh instead of a cold star field.
  for (let i = 0; i < 150; i++) {
    const t = rand(),
      z = rand() + rand() + rand() - 1.5
    aura(
      ctx,
      t * w,
      h * (0.36 + 0.14 * Math.sin(t * 4) + 0.3 * z),
      (0.03 + rand() * 0.16) * w,
      h * (0.025 + rand() * 0.085),
      t < 0.5 ? amber : ember,
      rand() * 0.05,
    )
  }
  for (let i = 0; i < Math.max(240, 480 * a); i++) {
    const x = rand() * w,
      y = rand() * 0.92 * h
    const bright = rand() ** 4
    const r = h * (0.0004 + 0.001 * bright)
    ctx.fillStyle = `rgba(${rand() < 0.4 ? '255,196,124' : '255,238,208'},${0.09 + 0.52 * bright})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fill()
    if (bright > 0.9) aura(ctx, x, y, r * 7, r * 7, amber, 0.22)
    if (bright > 0.985) {
      aura(ctx, x, y, r * 1.4, r * 7, paper, 0.5)
      aura(ctx, x, y, r * 7, r * 1.1, paper, 0.48)
    }
  }
  // Fine warm grain so the backdrop never reads as a flat digital gradient.
  ctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < (w * h) / 240; i++) {
    const bright = rand() > 0.52
    ctx.fillStyle = bright
      ? `rgba(255,224,184,${0.012 + 0.028 * rand()})`
      : `rgba(0,0,0,${0.025 + 0.06 * rand()})`
    ctx.fillRect(rand() * w, rand() * h, 1.4, 1.4)
  }
  return ctx.canvas
}

// Blurred, dimmed, half-resolution copy used for floor reflections. Scaling
// down keeps the extra texture cheap and adds the softness a real floor gives.
export function soften(image, blur = 3, brightness = 0.68, saturation = 0.88, scale = 0.5) {
  const w = Math.max(1, Math.round(image.width * scale)),
    h = Math.max(1, Math.round(image.height * scale))
  const ctx = surface(w, h)
  if ('filter' in ctx) ctx.filter = `blur(${blur}px) brightness(${brightness}) saturate(${saturation})`
  else ctx.globalAlpha = brightness
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, w, h)
  return ctx.canvas
}

// A polished darkroom floor: broad warm sheen pooling under the turntable,
// soft vertical light drags, and ripple cuts so the glow reads as a surface
// instead of a flat gradient. Anchored to the screen, independent of cards.
export function floorGloss(a, pixels) {
  const h = Math.min(1400, Math.max(800, pixels), 3500 / a)
  const ctx = surface(a * h, h)
  const W = a
  ctx.scale(h, h)
  const rand = seedRandom(604)
  ctx.globalCompositeOperation = 'lighter'
  aura(ctx, W * 0.5, 0.772, W * 0.5, 0.048, '255,122,54', 0.2)
  aura(ctx, W * 0.5, 0.8, W * 0.36, 0.06, '255,158,82', 0.16)
  aura(ctx, W * 0.5, 0.845, W * 0.5, 0.11, '196,72,32', 0.12)
  aura(ctx, W * 0.5, 0.905, W * 0.62, 0.09, '120,44,20', 0.1)
  // Vertical light drags: stronger near the horizon, dissolving as they fall.
  for (let i = 0; i < 54; i++) {
    const u = rand() * 2 - 1
    const x = W * 0.5 + Math.sign(u) * Math.abs(u) ** 1.55 * W * 0.47
    const reach = 0.03 + rand() * 0.095
    const edge = 1 - Math.abs(u) ** 1.4 * 0.55
    aura(
      ctx,
      x,
      0.772 + reach * 0.55,
      0.004 + rand() * 0.011,
      reach,
      rand() < 0.45 ? '255,196,120' : '255,126,62',
      (0.05 + rand() * 0.075) * edge,
    )
  }
  // Low, wide reflection of the turntable's amber core right under the figure.
  aura(ctx, W * 0.5, 0.79, Math.min(0.26, W * 0.3), 0.026, '255,206,146', 0.22)
  // Ripple cuts: thin arcs around the stage center carve the sheen into bands.
  ctx.globalCompositeOperation = 'destination-out'
  ctx.strokeStyle = '#000'
  for (let i = 0; i < 40; i++) {
    const k = rand(),
      ry = 0.02 + k * k * 0.27,
      rx = Math.min(W * 0.68, ry * (2.6 + rand() * 2.8))
    ctx.globalAlpha = 0.06 + rand() * 0.14
    ctx.lineWidth = 0.0014 + rand() * 0.003
    ctx.beginPath()
    ctx.ellipse(
      W * 0.5,
      0.735,
      rx,
      ry,
      0,
      Math.PI * (0.12 + rand() * 0.12),
      Math.PI * (0.76 + rand() * 0.12),
    )
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  return ctx.canvas
}

export function platform(a, pixels) {
  const h = Math.min(1600, Math.max(900, pixels), 3500 / a)
  const c = surface(a * h, h),
    w = c.canvas.width
  c.scale(h, h)
  const rw = Math.min(0.355, a * 0.48),
    rh = rw * 0.155
  c.translate(w / h / 2, 0.75)
  c.globalCompositeOperation = 'lighter'
  // A warm film-reel turntable under the portrait instead of a cold tech halo.
  aura(c, 0, 0.008, rw * 2.8, rh * 3.9, '128,46,18', 0.28)
  aura(c, 0, -0.02, rw * 1.45, rh * 2.25, ember, 0.26)
  aura(c, rw * 0.5, 0, rw, rh * 2, amber, 0.24)
  const g = c.createLinearGradient(-rw, 0, rw, 0)
  for (const [i, color] of [
    [0, '#ff8a3d'],
    [0.18, '#ffd08a'],
    [0.45, '#ff6a2a'],
    [0.68, '#e0431c'],
    [0.89, '#ffb56b'],
    [1, '#c9351a'],
  ])
    g.addColorStop(i, color)
  c.strokeStyle = g
  function arc(r, l, b, x = 0, y = tau) {
    c.lineWidth = l
    c.globalAlpha = b
    c.beginPath()
    c.ellipse(0, 0, rw * r, rh * r, 0, x, y)
    c.stroke()
  }
  for (const r of [1, 0.77]) {
    arc(r, 0.014, 0.052)
    arc(r, 0.006, 0.125)
    arc(r, 0.0025, 0.32)
    arc(r, 0.0012, 0.85)
  }
  arc(1.13, 0.00075, 0.35)
  arc(1.38, 0.0005, 0.23)
  arc(0.98, 0.0008, 0.4)
  arc(0.73, 0.00085, 0.36)
  arc(0.51, 0.001, 0.35)
  arc(1.15, 0.0013, 0.78, 0.35, 1.53)
  arc(1.15, 0.0012, 0.9, 2.1, 3.3)
  arc(0.83, 0.0014, 0.8, -0.58, 0.97)
  arc(0.89, 0.0013, 0.58, 2.15, 3.54)
  for (let n = 0; n < 126; n++) arc(1.06, 0.0012, 0.41, n * 0.05, n * 0.05 + 0.009)
  c.globalAlpha = 1
  for (const side of [-1, 1]) {
    const x = side * rw * 0.98
    aura(c, x, 0.003, rw * 0.68, 0.018, side < 0 ? ember : amber, 0.72)
    aura(c, x, 0.003, rw * 0.33, 0.0024, paper, 0.8)
    aura(c, x, 0.003, 0.011, 0.009, paper, 0.84)
  }
  aura(c, 0, 0, 0.22, 0.022, ember, 0.54)
  aura(c, 0, -0.135, 0.24, 0.3, amber, 0.34)
  return c.canvas
}

export function glint() {
  const c = surface(128, 128)
  aura(c, 64, 64, 64, 64, '255,146,64', 0.8)
  aura(c, 64, 64, 20, 20, '255,224,176', 1)
  aura(c, 64, 64, 10, 10, '255,255,255', 1)
  return c.canvas
}

export function vignette(a) {
  const ctx = surface(512, 512)
  const shade = ctx.createLinearGradient(0, 0, 0, 512)
  for (const [y, alpha] of [
    [0, 0.95],
    [0.08, 0.61],
    [0.22, 0.06],
    [0.54, 0.025],
    [0.72, 0.48],
    [0.84, 0.8],
    [1, 0.975],
  ]) {
    shade.addColorStop(y, `rgba(12,7,4,${alpha})`)
  }
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 512, 512)
  const edge = ctx.createLinearGradient(0, 0, 512, 0)
  for (const [x, alpha] of [
    [0, 0.3],
    [0.11, 0],
    [0.89, 0],
    [1, 0.3],
  ])
    edge.addColorStop(x, `rgba(12,7,4,${alpha})`)
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, 512, 512)
  // Darken the central few photos and add a warm safelight halo behind the portrait.
  aura(ctx, 256, 250, Math.min(240, 185 / a), 185, '12,7,4', 0.94)
  aura(ctx, 256, 267, Math.min(190, 115 / a), 155, '72,28,10', 0.9)
  aura(ctx, 232, 262, Math.min(140, 82 / a), 150, '255,150,66', 0.3)
  aura(ctx, 291, 276, Math.min(144, 80 / a), 153, '255,86,40', 0.24)
  return ctx.canvas
}

export function tiles(images) {
  const cols = Math.ceil(Math.sqrt(images.length)),
    size = images.length > 9 ? 2048 : 1024
  const ctx = surface(size, size),
    step = Math.floor(size / cols)
  const rects = images.map((img, i) => {
    const x = (i % cols) * step,
      y = Math.floor(i / cols) * step
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(step / 400, step / 400)
    // Instant-film print: thick warm paper stock, square photo, wide caption ledge.
    ctx.shadowColor = 'rgba(0,0,0,.55)'
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 9
    ctx.fillStyle = '#f7eddb'
    ctx.fillRect(20, 18, 360, 364)
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    const crop = Math.min(img.width, img.height)
    // Match the cell aspect, retaining the upper part of portraits where possible.
    const sw = Math.min(crop * 0.94, img.width),
      sh = Math.min(sw / 1.045, img.height)
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.34, sw, sh, 36, 30, 328, 314)
    ctx.strokeStyle = 'rgba(62,38,20,.2)'
    ctx.lineWidth = 1
    ctx.strokeRect(36, 30, 328, 314)
    // Handwritten caption ledge: vermilion mark + two short ink rules.
    ctx.fillStyle = '#ff4d2a'
    ctx.beginPath()
    ctx.arc(43, 361, 5, 0, tau)
    ctx.fill()
    ctx.fillStyle = 'rgba(52,32,18,.52)'
    ctx.fillRect(56, 356, 92, 3)
    ctx.fillRect(56, 364, 56, 3)
    ctx.strokeStyle = 'rgba(255,244,224,.6)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(20, 18, 360, 364)
    ctx.restore()
    return [x / size, y / size, step / size, step / size]
  })
  return { sheet: ctx.canvas, rects }
}

// Transparent portraits retain their original position for the opening match cut.
export function picture(img, cut) {
  const ratio = img.width / img.height
  const h = Math.min(1536, 1536 / ratio, Math.max(640, img.height)),
    w = h * ratio
  const pad = Math.round(h * 0.08)
  const ctx = surface(w + pad * 2, h + pad * 2)
  ctx.save()
  ctx.translate(pad, pad)
  ctx.shadowColor = cut ? '#ff7a3acc' : 'rgba(0,0,0,.6)'
  ctx.shadowBlur = h * (cut ? 0.042 : 0.05)
  ctx.shadowOffsetY = cut ? 0 : h * 0.012
  if (!cut) {
    ctx.fillStyle = '#f7eddb'
    ctx.fillRect(-0.006 * h, -0.006 * h, w + 0.012 * h, h + 0.012 * h)
  }
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.drawImage(img, 0, 0, w, h)
  if (cut) {
    ctx.shadowColor = '#ffd9a8'
    ctx.shadowBlur = 0.006 * h
    ctx.drawImage(img, 0, 0, w, h)
  }
  ctx.restore()
  let bounds
  if (cut) {
    const scan = surface(Math.min(320, Math.max(1, 192 * ratio)), 192)
    const { width: sw, height: sh } = scan.canvas
    scan.drawImage(img, 0, 0, sw, sh)
    const data = scan.getImageData(0, 0, sw, sh).data
    let left = sw,
      top = sh,
      right = 0,
      bottom = 0
    for (let i = 0; i < sw * sh; i++) {
      if (data[i * 4 + 3] < 132) continue
      const x = i % sw,
        y = Math.floor(i / sw)
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
    if (right > left && bottom > top)
      bounds = [
        ((left + right) * ratio) / (sw * 2),
        bottom / sh,
        Math.max(0.1, ((right - left) * ratio) / sw),
        Math.max(0.35, (bottom - top) / sh),
      ]
  }
  return { image: ctx.canvas, ratio, pad: pad / h, bounds }
}

export function softFill(img) {
  const small = surface(18, 18)
  small.imageSmoothingQuality = 'high'
  small.drawImage(img, 0, 0, 18, 18)
  const ctx = surface(256, 256)
  // Grade the fill toward safelight amber so the opening haze stays in the darkroom.
  ctx.filter = 'blur(19px) sepia(0.5) saturate(0.95) brightness(0.56)'
  ctx.drawImage(small.canvas, -42, -42, 340, 340)
  return ctx.canvas
}
