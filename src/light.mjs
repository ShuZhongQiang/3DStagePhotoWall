import { galleryLayout } from './animation.mjs'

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
const tau = 2 * Math.PI

export function backdrop(a, pixels, p) {
  const h = Math.min(1600, Math.max(800, pixels), 3500 / a)
  const ctx = surface(a * h, h)
  const w = ctx.canvas.width
  const rand = seedRandom(231)
  const look = p.backdrop
  ctx.fillStyle = look.base
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = look.blend
  // Wide colour clouds on both sides with light pooling at the horizon.
  for (const [x, y, rx, ry, rgb, energy] of look.auras)
    aura(ctx, x * w, y * h, rx * w, ry * h, rgb, energy)
  // Soft bokeh instead of a hard star field.
  for (let i = 0; i < look.bokeh.count; i++) {
    const t = rand(),
      z = rand() + rand() + rand() - 1.5
    aura(
      ctx,
      t * w,
      h * (0.36 + 0.14 * Math.sin(t * 4) + 0.3 * z),
      (0.03 + rand() * 0.16) * w,
      h * (0.025 + rand() * 0.085),
      t < 0.5 ? look.bokeh.colors[0] : look.bokeh.colors[1],
      rand() * 0.05,
    )
  }
  const dust = look.dust
  for (let i = 0; i < Math.max(dust.count[0], dust.count[1] * a); i++) {
    const x = rand() * w,
      y = rand() * 0.92 * h
    const bright = rand() ** 4
    const r = h * (0.0004 + 0.001 * bright)
    ctx.fillStyle = `rgba(${rand() < 0.4 ? dust.colors[0] : dust.colors[1]},${dust.alpha[0] + dust.alpha[1] * bright})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fill()
    if (bright > 0.9) aura(ctx, x, y, r * 7, r * 7, dust.colors[0], 0.22)
  }
  // Fine grain so the backdrop never reads as a flat digital gradient.
  ctx.globalCompositeOperation = 'source-over'
  const grain = look.grain
  for (let i = 0; i < (w * h) / 240; i++) {
    const bright = rand() > 0.52
    ctx.fillStyle = bright
      ? `rgba(${grain.rgb},${grain.alpha[0] + grain.alpha[1] * rand()})`
      : `rgba(0,0,0,${grain.dark[0] + grain.dark[1] * rand()})`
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
export function floorGloss(a, pixels, p) {
  const h = Math.min(1400, Math.max(800, pixels), 3500 / a)
  const ctx = surface(a * h, h)
  const W = a
  const look = p.gloss
  ctx.scale(h, h)
  const rand = seedRandom(604)
  ctx.globalCompositeOperation = look.blend
  // Broad sheen pooling under the turntable.
  for (const [x, y, rx, ry, rgb, energy] of look.sheen)
    aura(ctx, W * x, y, W * rx, ry, rgb, energy)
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
      rand() < 0.45 ? look.drags[0] : look.drags[1],
      (0.05 + rand() * 0.075) * edge,
    )
  }
  // Low, wide reflection of the turntable's core right under the figure.
  aura(ctx, W * 0.5, 0.79, Math.min(0.26, W * 0.3), 0.026, look.core[0], look.core[1])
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

export function platform(a, pixels, p) {
  const h = Math.min(1600, Math.max(900, pixels), 3500 / a)
  const c = surface(a * h, h),
    w = c.canvas.width
  const look = p.platform
  c.scale(h, h)
  const rw = Math.min(0.355, a * 0.48),
    rh = rw * 0.155
  c.translate(w / h / 2, galleryLayout(a).foot)
  c.globalCompositeOperation = look.blend
  // A film-reel turntable under the portrait. Halo and stroke are kept a
  // notch dimmer than the portrait so the hero stays the brightest element.
  const ringDim = 0.82
  for (const [x, y, rx, ry, rgb, energy] of look.halo)
    aura(c, rw * x, y, rw * rx, rh * ry, rgb, energy * ringDim)
  const g = c.createLinearGradient(-rw, 0, rw, 0)
  for (const [i, color] of look.stroke) g.addColorStop(i, color)
  c.strokeStyle = g
  function arc(r, l, b, x = 0, y = tau) {
    c.lineWidth = l
    c.globalAlpha = b * ringDim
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
    aura(c, x, 0.003, rw * 0.68, 0.018, side < 0 ? look.side[0] : look.side[1], 0.72)
    aura(c, x, 0.003, rw * 0.33, 0.0024, look.side[1], 0.8)
    aura(c, x, 0.003, 0.011, 0.009, look.side[1], 0.84)
  }
  aura(c, 0, 0, 0.22, 0.022, look.core[0], look.core[1])
  aura(c, 0, -0.135, 0.24, 0.3, look.lift[0], look.lift[1])
  return c.canvas
}

export function glint(p) {
  const c = surface(128, 128)
  aura(c, 64, 64, 64, 64, p.glint[0], 0.8)
  aura(c, 64, 64, 20, 20, p.glint[1], 1)
  aura(c, 64, 64, 10, 10, p.glint[2], 1)
  return c.canvas
}

// Flat colour swatch used by the flash, exposure and charge-dim overlays.
export function solid(color) {
  const ctx = surface(1, 1)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  return ctx.canvas
}

// Expanding ground shock ring for the 2.8125 burst; tinted by the palette.
export function shockRing(p) {
  const ctx = surface(256, 256)
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  g.addColorStop(0, `rgba(${p.glint[0]},0)`)
  g.addColorStop(0.64, `rgba(${p.glint[0]},0)`)
  g.addColorStop(0.78, `rgba(${p.glint[0]},0.32)`)
  g.addColorStop(0.85, `rgba(255,244,224,0.96)`)
  g.addColorStop(0.9, `rgba(${p.glint[1]},0.42)`)
  g.addColorStop(1, `rgba(${p.glint[0]},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  return ctx.canvas
}

// Soft, dense dust sprites, not an expanding ring. Seeded motion is supplied
// by Stage and shared by previews and exports.
export function burstDust(p) {
  const ctx = surface(96, 96)
  const rand = seedRandom(7301)
  for (let i = 0; i < 40; i++) {
    const angle = rand() * Math.PI * 2, r = rand() * 31
    const x = 48 + Math.cos(angle) * r, y = 48 + Math.sin(angle) * r
    const radius = 8 + rand() * 17
    const g = ctx.createRadialGradient(x,y,0,x,y,radius)
    g.addColorStop(0, 'rgba('+p.glint[i%2]+','+(0.06+rand()*0.12)+')')
    g.addColorStop(1, 'rgba('+p.glint[i%2]+',0)')
    ctx.fillStyle=g; ctx.fillRect(x-radius,y-radius,2*radius,2*radius)
  }
  return ctx.canvas
}

export function singularity(p) {
  const ctx = surface(256,256)
  const g=ctx.createRadialGradient(128,128,0,128,128,128)
  g.addColorStop(0,'rgba(1,2,5,1)')
  g.addColorStop(0.40,'rgba(1,2,5,1)')
  g.addColorStop(0.47,'rgba('+p.glint[0]+',0.92)')
  g.addColorStop(0.55,'rgba('+p.glint[1]+',0.22)')
  g.addColorStop(0.8,'rgba('+p.glint[0]+',0.08)')
  g.addColorStop(1,'rgba('+p.glint[0]+',0)')
  ctx.fillStyle=g;ctx.fillRect(0,0,256,256)
  ctx.lineCap='round'
  for(let i=0;i<5;i++){
    ctx.beginPath();ctx.strokeStyle='rgba('+p.glint[i%2]+','+(0.48-i*0.065)+')'
    ctx.lineWidth=2.6-i*0.3
    ctx.ellipse(128,128,69+i*9,49+i*8,-0.5+i*0.16,i*1.2,i*1.2+3.25)
    ctx.stroke()
  }
  return ctx.canvas
}

export function vignette(a, p) {
  const look = p.vignette
  const ctx = surface(512, 512)
  const shade = ctx.createLinearGradient(0, 0, 0, 512)
  for (const [y, alpha] of look.stops) shade.addColorStop(y, `rgba(${look.shade},${alpha})`)
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 512, 512)
  const edge = ctx.createLinearGradient(0, 0, 512, 0)
  for (const [x, alpha] of [
    [0, look.edgeAlpha],
    [0.11, 0],
    [0.89, 0],
    [1, look.edgeAlpha],
  ])
    edge.addColorStop(x, `rgba(${look.edge},${alpha})`)
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, 512, 512)
  // Shape the centre and add a halo behind the portrait.
  aura(ctx, 256, 250, Math.min(240, 185 / a), 185, look.center[0], look.center[1])
  aura(ctx, 256, 267, Math.min(190, 115 / a), 155, look.core[0], look.core[1])
  aura(ctx, 232, 262, Math.min(140, 82 / a), 150, look.back[0][0], look.back[0][1])
  aura(ctx, 291, 276, Math.min(144, 80 / a), 153, look.back[1][0], look.back[1][1])
  return ctx.canvas
}

// Photo-ring cards. 'darkroom' keeps the instant-film print with its caption
// ledge (the look the short-video ring is known for); 'gallery' keeps every
// photo's own aspect on a thin archival mount and returns the per-card shape so
// the wall can draw mixed proportions instead of one repeated square.
export function tiles(images, p, look = 'darkroom') {
  const cols = Math.ceil(Math.sqrt(images.length)),
    size = images.length > 9 ? 2048 : 1024
  const ctx = surface(size, size),
    step = Math.floor(size / cols)
  const f = p.frame
  const unit = step / 400
  const rects = [],
    shapes = []
  images.forEach((img, i) => {
    const x = (i % cols) * step,
      y = Math.floor(i / cols) * step
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(unit, unit)
    if (look === 'gallery') {
      const r = img.width / img.height
      const w = r >= 1 ? 340 : 340 * r,
        h = r >= 1 ? 340 / r : 340
      const m = 13,
        mw = w + m * 2,
        mh = h + m * 2,
        ox = (400 - mw) / 2,
        oy = (400 - mh) / 2
      ctx.shadowColor = 'rgba(0,0,0,.34)'
      ctx.shadowBlur = 16
      ctx.shadowOffsetY = 7
      ctx.fillStyle = f.paper
      ctx.fillRect(ox, oy, mw, mh)
      ctx.shadowColor = 'transparent'
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0
      ctx.drawImage(img, ox + m, oy + m, w, h)
      ctx.strokeStyle = 'rgba(0,0,0,.12)'
      ctx.lineWidth = 1
      ctx.strokeRect(ox + m, oy + m, w, h)
      ctx.restore()
      rects.push([(x + ox * unit) / size, (y + oy * unit) / size, (mw * unit) / size, (mh * unit) / size])
      shapes.push([mw / 400, mh / 400])
      return
    }
    // Instant-film print: thick paper stock, photo window, wide caption ledge.
    ctx.shadowColor = f.shadow
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 9
    ctx.fillStyle = f.paper
    ctx.fillRect(20, 18, 360, 364)
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    // Cover the fixed window without distortion, keeping the upper part of
    // portraits where the face usually is.
    const win = 328 / 314
    let sw = img.width,
      sh = img.width / win
    if (sh > img.height) {
      sh = img.height
      sw = sh * win
    }
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.34, sw, sh, 36, 30, 328, 314)
    ctx.strokeStyle = f.innerLine
    ctx.lineWidth = 1
    ctx.strokeRect(36, 30, 328, 314)
    // Handwritten caption ledge: accent mark + two short ink rules.
    ctx.fillStyle = f.captionDot
    ctx.beginPath()
    ctx.arc(43, 361, 5, 0, tau)
    ctx.fill()
    ctx.fillStyle = f.captionInk
    ctx.fillRect(56, 356, 92, 3)
    ctx.fillRect(56, 364, 56, 3)
    ctx.strokeStyle = f.edge
    ctx.lineWidth = 1.5
    ctx.strokeRect(20, 18, 360, 364)
    ctx.restore()
    rects.push([x / size, y / size, step / size, step / size])
    shapes.push([1, 1])
  })
  return { sheet: ctx.canvas, rects, shapes }
}

// Transparent portraits retain their original position for the opening match cut.
export function picture(img, cut, p, look = 'darkroom') {
  const f = p.frame
  const ratio = img.width / img.height
  const h = Math.min(1536, 1536 / ratio, Math.max(640, img.height)),
    w = h * ratio
  const pad = Math.round(h * 0.08)
  const ctx = surface(w + pad * 2, h + pad * 2)
  ctx.save()
  ctx.translate(pad, pad)
  const blank = cut ? 'rgba(0,0,0,.36)' : f.outerShadow
  ctx.shadowColor = blank
  ctx.shadowBlur = h * (cut ? 0.042 : 0.05)
  ctx.shadowOffsetY = cut ? 0 : h * 0.012
  if (!cut) {
    ctx.fillStyle = f.paper
    ctx.fillRect(-0.006 * h, -0.006 * h, w + 0.012 * h, h + 0.012 * h)
  }
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  // A neutral separation shadow keeps the cut-out integrated without a coloured rim.
  if (cut) {
    ctx.shadowColor = 'rgba(0,0,0,.20)'
    ctx.shadowBlur = 0.008 * h
    ctx.shadowOffsetY = 0.002 * h
  }
  ctx.drawImage(img, 0, 0, w, h)
  ctx.restore()
  let bounds, contacts=[]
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
    if(bounds) {
      // Detect opaque horizontal clusters in the lowest part of the cutout
      // to position small contact shadows under shoes (or the lowest edge).
      const band=Math.max(4,Math.round((bottom-top)*0.09))
      const ys=new Int32Array(sw);ys.fill(-1)
      for(let x=left;x<right;x++) {
        for(let y=Math.max(top,bottom-band);y<bottom;y++)
          if(data[(y*sw+x)*4+3]>=132)ys[x]=y
      }
      const runs=[]
      let start=-1,last=-1,deep=-1
      const flush=()=>{
        if(start>=0&&last-start>=2)runs.push({x:(start+last+1)*ratio/(2*sw),y:(deep+1)/sh,w:(last-start+1)*ratio/sw})
        start=-1;last=-1;deep=-1
      }
      for(let x=left;x<right;x++){
        if(ys[x]<0){if(last>=0&&x-last>3)flush();continue}
        if(start<0)start=x
        last=x;deep=Math.max(deep,ys[x])
      }
      flush()
      contacts=runs.sort((a,b)=>b.w-a.w).slice(0,4)
    }
  }
  return { image: ctx.canvas, ratio, pad: pad / h, bounds, contacts }
}

export function softFill(img, p) {
  const small = surface(18, 18)
  small.imageSmoothingQuality = 'high'
  small.drawImage(img, 0, 0, 18, 18)
  const ctx = surface(256, 256)
  // Tint the opening haze to the active palette so it sits inside the stage.
  ctx.filter = p.filter
  ctx.drawImage(small.canvas, -42, -42, 340, 340)
  return ctx.canvas
}


// Independent exhibition materials keep the original film-opening palettes
// available for the burst, but the settled scene uses quieter architectural
// colours. These are deliberately matte, not emissive game-platform colours.
const GALLERY = {
  darkroom: {
    top: '#171717', wall: '#37332f', floor: '#201e1c', bottom: '#151515',
    ambient: '205,190,174', pool: '181,153,124', shade: '17,17,17',
    plinth: ['#69625b','#514c47','#3d3935'], side: ['#403d39','#292725','#242322'], rim: '231,222,211',
  },
  bluehour: {
    top: '#141b25', wall: '#303e4d', floor: '#202a37', bottom: '#141b24',
    ambient: '180,204,226', pool: '111,155,187', shade: '14,23,34',
    plinth: ['#657584','#4c5c6c','#384654'], side: ['#3e4d5b','#293442','#232d39'], rim: '220,233,243',
  },
  soda: {
    top: '#17241f', wall: '#334941', floor: '#25352e', bottom: '#16251f',
    ambient: '185,215,198', pool: '130,180,154', shade: '15,29,23',
    plinth: ['#687d71','#52665b','#3a4e43'], side: ['#43594c','#2c3c32','#27382e'], rim: '220,239,227',
  },
  sunset: {
    top: '#251d26', wall: '#4a3b46', floor: '#352933', bottom: '#211b24',
    ambient: '232,207,219', pool: '186,144,168', shade: '30,21,31',
    plinth: ['#806e79','#665663','#51424f'], side: ['#584752','#3e333e','#352b35'], rim: '242,226,236',
  },
  daylight: {
    top: '#eee9e0', wall: '#ded6c8', floor: '#e8e2d8', bottom: '#d4ccc0',
    ambient: '255,252,244', pool: '255,239,212', shade: '137,122,105',
    plinth: ['#f7f3e9','#e9e3d9','#dcd3c5'], side: ['#cdc5b8','#b4ab9e','#a59c90'], rim: '255,255,251',
  },
}
const galleryLook = p => GALLERY[p.id] || GALLERY.darkroom

export function galleryBackdrop(a, pixels, p) {
  const h = Math.min(1400, Math.max(720,pixels), 3200/a)
  const c=surface(a*h,h), w=c.canvas.width, look=galleryLook(p)
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,look.top);g.addColorStop(.47,look.wall)
  g.addColorStop(.72,look.floor);g.addColorStop(1,look.bottom)
  c.fillStyle=g;c.fillRect(0,0,w,h)
  // The wall meets the floor on a soft seam, so the room has a structure
  // instead of reading as one even fog.
  const seam=c.createLinearGradient(0,h*.655,0,h*.715)
  seam.addColorStop(0,'rgba('+look.shade+',0)')
  seam.addColorStop(.5,'rgba('+look.shade+','+(p.id==='daylight'?.16:.30)+')')
  seam.addColorStop(1,'rgba('+look.shade+',0)')
  c.fillStyle=seam;c.fillRect(0,h*.655,w,h*.06)
  // Broad, soft exhibition lighting. No particles, neon accents or horizons.
  aura(c,w*.49,h*.42,w*.53,h*.63,look.ambient,p.id==='daylight'?.22:.09)
  aura(c,w*.5,h*.70,w*.55,h*.21,look.pool,p.id==='daylight'?.21:.075)
  // Two track-light pools washing the wall where the photo rows hang.
  for(const [y,rx,ry] of [[.24,.44,.17],[.47,.5,.16]])
    aura(c,w*.5,h*y,w*rx,h*ry,look.ambient,p.id==='daylight'?.20:.075)
  const rand=seedRandom(891)
  for(let i=0;i<w*h/310;i++){
    c.fillStyle=rand()>.53?'rgba(255,255,255,.023)':'rgba(0,0,0,.025)'
    c.fillRect(rand()*w,rand()*h,1,1)
  }
  return c.canvas
}

export function galleryShade(a,p) {
  const c=surface(512,512),look=galleryLook(p)
  const daylight=p.id==='daylight'
  const g=c.createLinearGradient(0,0,0,512)
  for(const [y,alpha] of [[0,.16],[.15,0],[.67,.02],[.84,.16],[1,.32]])
    g.addColorStop(y,'rgba('+look.shade+','+alpha*(daylight?.35:1)+')')
  c.fillStyle=g;c.fillRect(0,0,512,512)
  const edge=c.createLinearGradient(0,0,512,0)
  edge.addColorStop(0,'rgba('+look.shade+',.14)');edge.addColorStop(.15,'rgba('+look.shade+',0)')
  edge.addColorStop(.85,'rgba('+look.shade+',0)');edge.addColorStop(1,'rgba('+look.shade+',.14)')
  c.fillStyle=edge;c.fillRect(0,0,512,512)
  // Slightly recess the centre prints, leaving the portrait's edge clean.
  aura(c,256,260,Math.min(195,105/a),142,look.shade,daylight?.03:.06)
  return c.canvas
}

export function galleryFloor(a,pixels,p) {
  const h=Math.min(1200,Math.max(650,pixels),3000/a),c=surface(a*h,h),look=galleryLook(p)
  const layout=galleryLayout(a),cx=c.canvas.width/2
  aura(c,cx,(layout.foot+.032)*h,Math.min(a*.65,layout.radius*1.7)*h,.082*h,look.pool,p.id==='daylight'?.16:.095)
  return c.canvas
}

export function galleryPlatform(a,pixels,p) {
  const h=Math.min(1400,Math.max(720,pixels),3200/a),c=surface(a*h,h)
  const look=galleryLook(p),layout=galleryLayout(a),cx=c.canvas.width/2/h
  const {foot:cy,radius:rx,depth:ry,thickness:dz}=layout
  const daylight=p.id==='daylight'
  c.scale(h,h)
  // Ambient occlusion where the low physical plinth meets the matte floor.
  aura(c,cx,cy+ry+dz*.72,rx*1.24,ry*.82,'0,0,0',daylight?.20:.42)
  aura(c,cx,cy+ry+dz*.62,rx*.94,ry*.38,'0,0,0',daylight?.13:.28)
  // Front face of a low cylinder; the upper edge is the front half of the
  // top ellipse, and the lower edge is the same ellipse shifted down.
  const side=c.createLinearGradient(cx-rx,cy,cx+rx,cy+dz*2)
  look.side.forEach((s,i)=>side.addColorStop(i/(look.side.length-1),s))
  c.fillStyle=side
  c.beginPath();c.moveTo(cx-rx,cy)
  c.ellipse(cx,cy,rx,ry,0,Math.PI,0,true)
  c.lineTo(cx+rx,cy+dz)
  c.ellipse(cx,cy+dz,rx,ry,0,0,Math.PI)
  c.closePath();c.fill()
  const top=c.createLinearGradient(cx-rx*.35,cy-ry,cx+rx*.25,cy+ry)
  look.plinth.forEach((s,i)=>top.addColorStop(i/(look.plinth.length-1),s))
  c.fillStyle=top;c.beginPath();c.ellipse(cx,cy,rx,ry,0,0,tau);c.fill()
  c.save();c.beginPath();c.ellipse(cx,cy,rx,ry,0,0,tau);c.clip()
  aura(c,cx-rx*.15,cy-ry*.3,rx*.8,ry*.95,look.rim,daylight?.22:.12)
  const rand=seedRandom(415)
  for(let i=0;i<rx*ry*h*h/215;i++){
    c.fillStyle=rand()>.5?'rgba(255,255,255,.029)':'rgba(0,0,0,.032)'
    c.fillRect(cx-rx+rand()*rx*2,cy-ry+rand()*ry*2,.0012,.0012)
  }
  c.restore()
  // A single hairline highlight (no concentric rings, no glowing ticks).
  c.strokeStyle='rgba('+look.rim+','+(daylight?.58:.22)+')'
  c.lineWidth=Math.max(.0009,1/h);c.beginPath();c.ellipse(cx,cy,rx,ry,0,0,tau);c.stroke()
  c.strokeStyle='rgba(0,0,0,'+(daylight?.10:.25)+')'
  c.lineWidth=.001;c.beginPath();c.ellipse(cx,cy+dz,rx,ry,0,0,Math.PI);c.stroke()
  return c.canvas
}

// Cached volumetric shafts: a very soft, widening cone with no hard edge.
// The stage sweeps the two textured cones; no per-frame canvas filters or readback.
export function cinemaBeam(rgb) {
  const c = surface(256, 512)
  const data = c.createImageData(256, 512)
  const color = rgb.split(',').map(Number)
  for (let y=0;y<512;y++) {
    const v=y/511
    const spread=0.07+0.36*v
    const fade=Math.sin(Math.PI*v)**0.8 * (1-0.56*v)
    for(let x=0;x<256;x++){
      const u=(x/255-0.5)/spread
      const edge=Math.exp(-2.5*u*u)*Math.max(0,1-Math.abs(x/127.5-1)**8)
      const i=4*(y*256+x)
      data.data[i]=color[0];data.data[i+1]=color[1];data.data[i+2]=color[2]
      data.data[i+3]=Math.round(255*0.78*fade*edge)
    }
  }
  c.putImageData(data,0,0)
  return c.canvas
}

export function cinemaBloom(rgb) {
  const c=surface(256,256)
  aura(c,128,128,128,128,rgb,0.75)
  return c.canvas
}

export function contactShadow() {
  const c=surface(128,128)
  aura(c,64,64,64,64,'0,0,0',.95)
  return c.canvas
}

// Black-box theatre: a seamless matte floor, not a disc or a pedestal.
// A wide soft wash makes the floor legible, with all boundaries lost in black.
export function blackBoxFloor(a, pixels, p) {
  const h=Math.min(1400,Math.max(800,pixels),3500/a)
  const c=surface(a*h,h), {foot}=galleryLayout(a)
  c.scale(h,h)
  const floor=c.createLinearGradient(0,foot-0.19,0,1)
  const daylight=p.id==='daylight'
  const tones=daylight ? [
    [0,'rgba(192,180,164,0)'],[0.30,'rgba(191,177,159,.28)'],
    [0.53,'rgba(182,168,150,.84)'],[0.77,'rgba(175,163,148,.98)'],
    [1,'rgba(150,140,129,1)'],
  ] : [
    [0,'rgba(8,8,9,0)'],[0.30,'rgba(8,8,9,.28)'],
    [0.53,'rgba(11,11,12,.84)'],[0.77,'rgba(13,13,14,.98)'],
    [1,'rgba(7,7,8,1)'],
  ]
  for(const [t,color] of tones) floor.addColorStop(t,color)
  c.fillStyle=floor
  c.fillRect(0,foot-0.19,a,1-foot+0.19)

  // Neutral softbox light spills onto the floor, rather than illuminating
  // an outlined shape. The broad penumbra has no visible perimeter.
  const spread=Math.min(a*0.76,0.85)
  const warm=daylight ? '243,234,220' : p.cinematic ? '130,150,182' : p.id==='darkroom' ? '154,143,130' : '140,145,154'
  aura(c,a/2,foot+0.045,spread,0.175,warm,p.cinematic?0.21:0.23)
  aura(c,a/2,foot-0.012,spread*0.72,0.091,p.cinematic?'204,214,231':'193,187,177',0.095)
  // Soft floor falloff at the spectator side, with very fine matte grain.
  const rng=seedRandom(1947)
  for(let i=0;i<(c.canvas.width*h)/(p.cinematic?390:125);i++){
    const y=foot-0.035+rng()*(1-foot+0.035)
    c.fillStyle=rng()>0.5?'rgba(255,255,255,.018)':'rgba(0,0,0,.045)'
    c.fillRect(rng()*a,y,1/h,1/h)
  }
  return c.canvas
}
