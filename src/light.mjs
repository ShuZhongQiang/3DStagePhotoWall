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
const ice = '54,133,255',
  violet = '140,64,255',
  pale = '170,218,255'
const tau = 2 * Math.PI

export function backdrop(a, pixels) {
  const h = Math.min(1600, Math.max(800, pixels), 3500 / a)
  const ctx = surface(a * h, h)
  const w = ctx.canvas.width
  const rand = seedRandom(231)
  ctx.fillStyle = '#02030a'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'lighter'
  aura(ctx, 0.38 * w, 0.43 * h, 0.65 * w, 0.52 * h, '23,55,157', 0.46)
  aura(ctx, 0.73 * w, 0.43 * h, 0.61 * w, 0.49 * h, '76,28,164', 0.36)
  aura(ctx, 0.5 * w, 0.57 * h, 0.37 * w, 0.48 * h, '39,86,201', 0.54)
  aura(ctx, 0.47 * w, 0.53 * h, 0.16 * w, 0.36 * h, ice, 0.35)
  aura(ctx, 0.57 * w, 0.55 * h, 0.13 * w, 0.4 * h, violet, 0.46)
  // Soft clouds of coloured stardust, concentrated at the horizon.
  for (let i = 0; i < 180; i++) {
    const t = rand(),
      z = rand() + rand() + rand() - 1.5
    aura(
      ctx,
      t * w,
      h * (0.39 + 0.12 * Math.sin(t * 4) + 0.27 * z),
      (0.025 + rand() * 0.14) * w,
      h * (0.025 + rand() * 0.08),
      t < 0.52 ? ice : violet,
      rand() * 0.052,
    )
  }
  for (let i = 0; i < Math.max(580, 1180 * a); i++) {
    const x = rand() * w,
      y = rand() * 0.91 * h
    const bright = rand() ** 5
    const r = h * (0.00032 + 0.00074 * bright)
    ctx.fillStyle = `rgba(${rand() < 0.3 ? '169,139,255' : '160,204,255'},${0.12 + 0.75 * bright})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fill()
    if (bright > 0.85) aura(ctx, x, y, r * 6, r * 6, x < w * 0.5 ? ice : violet, 0.18)
    if (bright > 0.978) {
      aura(ctx, x, y, r * 1.1, r * 6, pale, 0.54)
      aura(ctx, x, y, r * 6, r * 0.9, pale, 0.52)
    }
  }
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
  aura(c, 0, 0.008, rw * 2.8, rh * 3.9, '47,67,192', 0.24)
  aura(c, 0, -0.02, rw * 1.45, rh * 2.25, ice, 0.29)
  aura(c, rw * 0.5, 0, rw, rh * 2, violet, 0.24)
  const g = c.createLinearGradient(-rw, 0, rw, 0)
  for (const [i, color] of [
    [0, '#228cff'],
    [0.18, '#84dbff'],
    [0.45, '#3d79ff'],
    [0.68, '#8c69ff'],
    [0.89, '#ef99ff'],
    [1, '#9436ff'],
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
    aura(c, x, 0.003, rw * 0.68, 0.018, side < 0 ? ice : violet, 0.72)
    aura(c, x, 0.003, rw * 0.33, 0.0024, pale, 0.8)
    aura(c, x, 0.003, 0.011, 0.009, pale, 0.84)
  }
  aura(c, 0, 0, 0.22, 0.022, ice, 0.54)
  aura(c, 0, -0.135, 0.24, 0.3, '87,128,255', 0.38)
  return c.canvas
}

export function glint() {
  const c = surface(128, 128)
  aura(c, 64, 64, 64, 64, '90,140,255', 0.82)
  aura(c, 64, 64, 20, 20, '174,221,255', 1)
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
    shade.addColorStop(y, `rgba(2,3,12,${alpha})`)
  }
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 512, 512)
  const edge = ctx.createLinearGradient(0, 0, 512, 0)
  for (const [x, alpha] of [
    [0, 0.28],
    [0.11, 0],
    [0.89, 0],
    [1, 0.28],
  ])
    edge.addColorStop(x, `rgba(3,4,11,${alpha})`)
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, 512, 512)
  // Darken the central few photos and add backlight behind the portrait.
  aura(ctx, 256, 250, Math.min(240, 185 / a), 185, '3,6,29', 0.94)
  aura(ctx, 256, 267, Math.min(190, 115 / a), 155, '12,27,77', 0.93)
  aura(ctx, 232, 262, Math.min(140, 82 / a), 150, '81,137,255', 0.38)
  aura(ctx, 291, 276, Math.min(144, 80 / a), 153, '153,81,255', 0.32)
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
    ctx.fillStyle = '#182143'
    ctx.shadowColor = 'rgba(115,156,255,.95)'
    ctx.shadowBlur = 0.035 * step
    ctx.fillRect(26, 24, 348, 352)
    ctx.shadowBlur = 0
    const crop = Math.min(img.width, img.height)
    // Match the cell aspect, retaining the upper part of portraits where possible.
    const sw = Math.min(crop * 0.94, img.width),
      sh = Math.min(sw / 0.94, img.height)
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.34, sw, sh, 27, 25, 346, 350)
    ctx.strokeStyle = '#c5d6ff'
    ctx.lineWidth = 2.7
    ctx.strokeRect(26, 24, 348, 352)
    ctx.strokeStyle = '#afcbff70'
    ctx.lineWidth = 1
    ctx.strokeRect(22, 20, 356, 360)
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
  ctx.shadowColor = cut ? '#6494ffcc' : '#5a73dd'
  ctx.shadowBlur = h * 0.034
  if (!cut) {
    ctx.fillStyle = '#e2eaff'
    ctx.fillRect(-0.004 * h, -0.004 * h, w + 0.008 * h, h + 0.008 * h)
  }
  ctx.drawImage(img, 0, 0, w, h)
  if (cut) {
    ctx.shadowColor = '#c4dcff'
    ctx.shadowBlur = 0.004 * h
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
  ctx.filter = 'blur(19px)'
  ctx.drawImage(small.canvas, -42, -42, 340, 340)
  return ctx.canvas
}
