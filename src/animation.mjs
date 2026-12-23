import { BEATS } from './cues.mjs'

export const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v))
const mix = (x, y, t) => x + (y - x) * t
const tau = 2 * Math.PI
const smooth = (t, a, b) => {
  const k = clamp((t - a) / (b - a))
  return k * k * (3 - 2 * k)
}
// Fast arrival, long settle.
const easeOut = (k) => 1 - (1 - k) ** 4
const noise = (n) => Math.sin(n * 123.354 + 45.33) * 0.5 + 0.5

// Stateless film timeline. Playback, scrubbing and frame-by-frame video export
// sample identical transforms, independently of the display refresh rate.
export function sequence(time, mode, options, reduced = false) {
  const { duration, speed } = options
  const film = mode === 'film',
    calm = mode === 'frame'
  const t = film ? clamp(time / duration) * 15 : time
  // Reduced motion skips the flash-cut opening entirely and sits on the
  // settled wall (the ~t=5 state) with only a gentle optional orbit.
  if (film && reduced) {
    return {
      t,
      open: 1,
      gather: 1,
      layers: 0,
      travel: t * speed,
      pulse: 0,
      film,
      calm,
      reduced: true,
      marquee: 0,
      marqueeIndex: 0,
      suck: 0,
      charge: 0,
      burst: 0,
      flash: 0,
      exposure: 0,
      punch: 0,
      shake: 0,
      shock: 0,
      heroReveal: 1,
      warp: 0,
      wave: 0,
    }
  }
  const opened = film
  const marquee = opened && t < BEATS.suck ? 1 : 0
  const marqueeIndex = marquee ? BEATS.marquee.reduce((idx, at, i) => t >= at ? i : idx, 0) : 0
  const suck = opened ? clamp((t - BEATS.suck) / (BEATS.charge - BEATS.suck)) ** 2.2 : 0
  const charge = opened ? clamp((t - BEATS.charge) / (BEATS.burst - BEATS.charge)) : 0
  const burst = opened && t >= BEATS.burst && t < BEATS.landEnd ? 1 : 0
  const d = t - BEATS.burst
  // A brief, partial exposure accent rather than a full-white strobe;
  // the hold is bounded in real time for both export durations.
  const flashHold = Math.min(0.04, (2 / 30) * (15 / duration))
  const flash =
    opened && d >= 0
      ? d <= flashHold
        ? 0.52
        : d < 0.14
          ? 0.52 * Math.exp(-(d - flashHold) / 0.025)
          : 0
      : 0
  const exposure = opened && d >= 0 && d < 1.5 ? Math.exp(-d / 0.18) : 0
  const punch = opened && d >= 0 && d < 1.5 ? Math.exp(-d / 0.12) : 0
  const shake = opened && d >= 0 && d < 1.0 ? Math.exp(-d / 0.08) : 0
  const shockT = (t - BEATS.burst) / 1.24
  const shock = opened && shockT > 0 && shockT < 1 ? shockT : 0
  const heroReveal = opened ? smooth(t, BEATS.burst + 0.045, BEATS.burst + 0.22) : 1
  const warp = opened && t >= BEATS.suck && t < BEATS.burst ? smooth(t, BEATS.suck, BEATS.charge) * (0.55 + 0.45 * charge) : 0
  const wave = opened && d >= 0 && d < 1.24 ? Math.exp(-d / 0.58) * smooth(d, 0, 0.04) : 0
  const open = opened ? smooth(t, BEATS.suck, BEATS.burst) * (1 - smooth(t, BEATS.returnStart, BEATS.accent4)) : 1
  const gather = opened ? smooth(t, BEATS.landStart, BEATS.landEnd) : 1
  const layers = opened
    ? smooth(t, BEATS.layersStart, BEATS.accent2) * (1 - smooth(t, BEATS.returnStart, BEATS.accent4))
    : calm
      ? 0.34
      : 0.48
  const travel = opened
    ? t + smooth(t, BEATS.suck, BEATS.landStart) * 1.4 + smooth(t, BEATS.layersStart, BEATS.accent2) * 1.3
    : t * (calm ? 0.22 : 0.7)
  const pulse = opened
    ? Math.exp(-((t - BEATS.burst) ** 2) * 3) + 0.72 * Math.exp(-((t - BEATS.accent2) ** 2) * 3)
    : 0
  return {
    t,
    open,
    gather,
    layers,
    travel: travel * speed,
    pulse,
    film,
    calm,
    reduced: false,
    marquee,
    marqueeIndex,
    suck,
    charge,
    burst,
    flash,
    exposure,
    punch,
    shake,
    shock,
    heroReveal,
    warp,
    wave,
  }
}

// Shared scratch for projecting one card's four corners. Reusing it keeps
// culled cards allocation-free and avoids rebuilding a closure per card.
const corners = new Float64Array(12)
const projected = {
  a: 0,
  x: 0,
  y: 0,
  z: 0,
  scale: 0,
  halfWidth: 0,
  halfHeight: 0,
  sinT: 0,
  cosT: 0,
  sinP: 0,
  cosP: 0,
  magnification: 0,
  cr: 0,
  sr: 0,
  focus: 0,
  radius: 0,
}
const byDepth = (a, b) => a.z - b.z
const triple = () => new Float32Array(3)
// Reusable card pool: the animation loop writes into the same items and
// corner buffers every frame instead of allocating a closure and arrays per card.
export function createWallCache() {
  return { cells: [], pool: [] }
}
function acquire(cache, slot) {
  let cell = cache.pool[slot]
  if (!cell) {
    cell = cache.pool[slot] = {
      points: [triple(), triple(), triple(), triple()],
      _mirror: [triple(), triple(), triple(), triple()],
      mirror: null,
      index: 0,
      z: 0,
      alpha: 0,
      floor: 0,
      brightness: 1,
    }
  }
  return cell
}

function project(u, v, out, offset) {
  const p = projected
  const dx = (u * p.halfWidth * p.cosT - v * p.halfHeight * p.sinT) * p.scale
  const dy = (v * p.halfHeight * p.cosT + u * p.halfWidth * p.sinT) * p.scale
  const distance = Math.max(0.16, 1 - p.z - (dx * p.sinP * 0.85) / p.radius)
  const px = ((p.x + dx * p.cosP) * p.magnification) / distance
  const py = ((p.y + dy) * p.magnification) / distance
  out[offset] = p.a / 2 + px * p.cr - py * p.sr
  out[offset + 1] = p.focus + py * p.cr + px * p.sr
  out[offset + 2] = distance
}

// Each row follows its own cylindrical orbit. Project all four corners of each
// tangent plane so distant photos and their reflections share a vanishing point.
export function wall(a, count, seq, options, drag = 0, zoom = 1, cache = null, shapes = null) {
  const { gather, layers, travel, pulse, calm } = seq
  const items = cache ? cache.cells : []
  if (cache) items.length = 0
  const opening = seq.film && !seq.reduced
  // Before the burst the stage belongs to the marquee, hero and suck layers.
  if (opening && seq.t < BEATS.burst) return items
  const flying = opening && seq.t < BEATS.landEnd
  const gatherNow = flying ? 1 : gather
  const rows = options.rows
  const gallery = options.look === 'gallery'
  const front = options.heroMode === 'front'
  const narrow = clamp((1.28 - a) / 0.8)
  const cellHeight = (0.417 - 0.058 * narrow) / rows
  const halfHeight = cellHeight * 0.527
  const radius = Math.max(0.36, a * 0.49)
  const columns = Math.max(12, Math.round((tau * radius) / (cellHeight * 0.94)))
  const step = tau / columns
  const halfWidth = radius * Math.tan(step * 0.5) * 1.04
  const roll =
    (0.067 + 0.035 * Math.sin(travel * 0.4) - 0.145 * layers) * (1 - narrow * 0.38) * options.tilt * (flying ? 1 : 0.64)
  const cr = Math.cos(roll),
    sr = Math.sin(roll)
  const focus = 0.44 - 0.012 * narrow
  const magnification =
    zoom * (1 + 0.025 * Math.sin(travel * 0.58) + 0.049 * pulse + 0.11 * narrow - 0.055 * layers)
  // A card only casts a floor reflection while it actually rests on the floor.
  // In the film the rows lift and drift apart, so the floor lets go of them.
  const grounded = seq.film ? 1 - smooth(layers, 0.1, 0.4) : 1
  for (let row = 0; row < rows; row++) {
    const h = row - (rows - 1) / 2
    const separate = seq.film ? smooth(seq.t, 7.6, 10.3) : layers
    const drift = seq.film ? Math.max(0, seq.t - 9) * separate : travel * layers * 0.3
    const spin =
      drag +
      travel * 0.146 +
      separate * h * 0.76 +
      drift * h * 0.18 +
      Math.sin(travel * 0.9 + row * 2) * 0.09 * layers
    const radial = 1 + layers * 0.12 * Math.cos(row * 2)
    const shift = h * cellHeight * (1 + (0.31 + 0.17 * narrow) * layers)
    for (let i = 0; i < columns; i++) {
      const key = row * columns + i
      // The gallery staggers alternate rows by half a cell so the wall reads
      // as hung prints rather than a tiled contact sheet.
      const angle = i * step + spin + (gallery && row % 2 ? step * 0.5 : 0)
      if (Math.cos(angle) < 0.04) continue
      // Replace slots only behind the camera, so long albums also get a turn.
      const turn = Math.floor((angle + Math.PI) / tau)
      const slot = i - turn * columns + row * Math.ceil(count / rows)
      const index = ((slot % count) + count) % count
      const shape = shapes ? shapes[index] : null
      const r1 = noise(key * 6.3),
        r2 = noise(key * 5.3 + 1),
        r3 = noise(key * 4)
      const settled = smooth(gatherNow, r3 * 0.26, 0.77 + r1 * 0.23)
      const burst = 1 - settled
      const spread = (1 - gatherNow) * (0.17 + 0.95 * seq.open)
      const theta = angle + burst * (r2 - 0.5) * 0.74
      const s = Math.sin(theta),
        c = Math.cos(theta)
      const x = radius * s * radial
      const z = (1 - c) * 0.85 + layers * (r1 - 0.5) * 0.042 + burst * (r1 - 0.54) * 0.5
      const y = shift - 0.057 * (1 - c) + layers * (r2 - 0.5) * 0.027 + (r1 - 0.5) * spread * 0.92
      const scale = 0.25 + settled * 0.75 + burst * seq.open * (0.3 + 0.74 * r2)
      const phi = theta + burst * (r3 - 0.5) * 3
      const tilt = (r1 - 0.5) * (burst * 1.7 + layers * 0.095)
      const p = projected
      p.a = a
      p.x = x
      p.y = y
      p.z = z
      p.scale = scale
      // Gallery prints keep their own proportions and three size tiers, which
      // is what gives the wall a rhythm instead of one repeated square.
      const tier = gallery ? [1, 0.86, 0.72][Math.floor(r1 * 2.999)] : 1
      p.halfWidth = halfWidth * (shape ? shape[0] : 1) * tier
      p.halfHeight = halfHeight * (shape ? shape[1] : 1) * tier
      p.sinT = Math.sin(tilt)
      p.cosT = Math.cos(tilt)
      p.sinP = Math.sin(phi)
      p.cosP = Math.cos(phi)
      p.magnification = magnification
      p.cr = cr
      p.sr = sr
      p.focus = focus + 0.022
      p.radius = radius
      project(-1, -1, corners, 0)
      project(1, -1, corners, 3)
      project(1, 1, corners, 6)
      project(-1, 1, corners, 9)
      if (
        (corners[0] < 0 && corners[3] < 0 && corners[6] < 0 && corners[9] < 0) ||
        (corners[0] > a && corners[3] > a && corners[6] > a && corners[9] > a) ||
        (corners[1] < 0 && corners[4] < 0 && corners[7] < 0 && corners[10] < 0) ||
        (corners[1] > 1 && corners[4] > 1 && corners[7] > 1 && corners[10] > 1)
      )
        continue
      // Burst → landing: cards leave the hero centre along a polar spiral and
      // settle on their wall spot, staggered by r2 and bouncing 1.06 → 1.0.
      let flightP = 1,
        flightAlpha = 1
      if (flying) {
        const arrive = BEATS.landStart + r2 * (BEATS.landEnd - BEATS.landStart - 0.13)
        flightP = clamp((seq.t - BEATS.burst) / (arrive - BEATS.burst))
        const cfx = (corners[0] + corners[3] + corners[6] + corners[9]) / 4
        const cfy = (corners[1] + corners[4] + corners[7] + corners[10]) / 4
        const rf = Math.hypot(cfx - a / 2, cfy - focus)
        const af = Math.atan2(cfy - focus, cfx - a / 2)
        const radiusNow = rf * (1 - (1 - flightP) ** 3)
        const ang = af + (r3 - 0.5) * 1.2 * (1 - flightP)
        const cx = a / 2 + radiusNow * Math.cos(ang)
        const cy = focus + radiusNow * Math.sin(ang)
        let scaleNow = 0.2 + 0.8 * flightP
        if (flightP >= 1) {
          const since = seq.t - arrive
          const dur = Math.min(0.12, BEATS.landEnd - arrive)
          if (dur > 0 && since < dur) {
            const k = since / dur
            scaleNow *= 1 + 0.06 * (1 - k) ** 2
          }
        }
        for (let c = 0; c < 4; c++) {
          const o = c * 3
          corners[o] = cx + (corners[o] - cfx) * scaleNow
          corners[o + 1] = cy + (corners[o + 1] - cfy) * scaleNow
        }
        flightAlpha = smooth(seq.t, BEATS.burst, BEATS.burst + 0.03)
      }
      let cell = null,
        points
      if (cache) {
        cell = acquire(cache, items.length)
        points = cell.points
        points[0][0] = corners[0]
        points[0][1] = corners[1]
        points[0][2] = corners[2]
        points[1][0] = corners[3]
        points[1][1] = corners[4]
        points[1][2] = corners[5]
        points[2][0] = corners[6]
        points[2][1] = corners[7]
        points[2][2] = corners[8]
        points[3][0] = corners[9]
        points[3][1] = corners[10]
        points[3][2] = corners[11]
      } else {
        points = [
          [corners[0], corners[1], corners[2]],
          [corners[3], corners[4], corners[5]],
          [corners[6], corners[7], corners[8]],
          [corners[9], corners[10], corners[11]],
        ]
      }
      const center = 1 - smooth(Math.abs(x), 0.055, 0.3)
      // Prints stay opaque so the photos keep their contrast; only the area
      // right behind the portrait is dimmed, and only as much as the hero
      // placement needs to separate from the wall.
      const alpha = clamp(
        smooth(seq.open, 0.015, 0.62) *
          (0.94 + 0.06 * noise(key * 31) + pulse * 0.06) *
          (1 - center * (front ? 0.42 : gallery ? 0.28 : 0.16)) *
          flightAlpha,
      )
      // Floor reflection: mirrored across the card's foot, compressed in depth
      // and only present while the card stands on the floor. It fades as the
      // card lifts off, so the reflection never travels with a flying photo.
      const floorBase = flying
        ? smooth(flightP, 0.86, 1)
        : settled > 0.78
          ? smooth(settled, 0.78, 0.99)
          : 0
      const floor = floorBase * grounded
      let mirror
      if (row === rows - 1 && floor > 0.004 && alpha > 0) {
        const lift = 0.003
        const kx = 0.42,
          ky = 0.5
        const tl = points[0],
          tr = points[1],
          br = points[2],
          bl = points[3]
        const footLx = bl[0],
          footLy = bl[1] + lift,
          footRx = br[0],
          footRy = br[1] + lift
        if (cache) {
          mirror = cell._mirror
          mirror[0][0] = footLx + (footLx - tl[0]) * kx
          mirror[0][1] = footLy + (footLy - tl[1]) * ky
          mirror[0][2] = bl[2]
          mirror[1][0] = footRx + (footRx - tr[0]) * kx
          mirror[1][1] = footRy + (footRy - tr[1]) * ky
          mirror[1][2] = br[2]
          mirror[2][0] = footRx
          mirror[2][1] = footRy
          mirror[2][2] = br[2]
          mirror[3][0] = footLx
          mirror[3][1] = footLy
          mirror[3][2] = bl[2]
        } else {
          const footL = [bl[0], bl[1] + lift, bl[2]],
            footR = [br[0], br[1] + lift, br[2]]
          mirror = [
            [footL[0] + (footL[0] - tl[0]) * kx, footL[1] + (footL[1] - tl[1]) * ky, footL[2]],
            [footR[0] + (footR[0] - tr[0]) * kx, footR[1] + (footR[1] - tr[1]) * ky, footR[2]],
            footR,
            footL,
          ]
        }
      } else if (cache) mirror = null
      const brightness = (calm ? 0.88 : 0.97) + pulse * 0.14
      if (cache) {
        cell.index = index
        cell.key = key
        cell.z = z
        cell.alpha = alpha
        cell.floor = alpha * floor * 0.74
        cell.mirror = mirror
        cell.brightness = brightness
        items.push(cell)
      } else
        items.push({
          points,
          index,
          key,
          z,
          alpha,
          floor: alpha * floor * 0.74,
          mirror,
          brightness,
        })
    }
  }
  return items.sort(byDepth)
}

// The pedestal sits lower in the composition, but its front edge remains
// above the controls on narrow phones and short landscape screens.
export function galleryLayout(a) {
  const narrow=clamp((1.18-a)/0.72)
  const wide=clamp((a-1.65)/0.8)
  const foot=0.812-0.016*narrow-0.025*wide
  const radius=Math.min(0.315,a*0.43)
  const depth=radius*0.132
  const thickness=0.012+radius*0.014
  return { foot,radius,depth,thickness }
}

export function heroSize(a, photo, seq, options) {
  const { open, travel, calm } = seq
  const { ratio, pad } = photo
  const [cx, base, sw, sh] = photo.bounds || [ratio / 2, 1, ratio, 1]
  // Foreground placement drops the floor: the portrait fills the frame and its
  // lower edge runs off the bottom of the screen, so half-body photos (which
  // have no feet to stand on) work as well as full-length cut-outs.
  const front = options.heroMode === 'front'
  const size = front ? (photo.cut ? 0.86 : 0.78) : photo.cut ? 0.512 : 0.405
  const room = front ? (photo.cut ? 0.9 : 0.82) : photo.cut ? 0.72 : 0.6
  const goal = Math.min((size * options.scale) / sh, (a * room) / sw)
  const initial = Math.min(0.735, a / ratio)
  const bob = calm ? 0.014 * Math.sin(0.7 * travel) : 0
  const rawHeight = mix(initial, goal, open)
  const anchor = front ? 1.03 : galleryLayout(a).foot - (photo.cut ? 0 : 0.005)
  const rawTop = mix(0.5 - initial * 0.5, anchor - goal * base, open)
  // The portrait emerges from the same focal point as the photo explosion.
  // A restrained overshoot lands precisely on the existing hero geometry.
  let height = rawHeight
  let top = rawTop
  let subjectX = a / 2 + open * (options.offset * 0.15 * Math.min(1, a) + bob)
  if (seq.film && !seq.reduced && seq.t >= BEATS.burst && seq.t < BEATS.heroEnd) {
    const k = clamp((seq.t - BEATS.burst) / (BEATS.heroEnd - BEATS.burst))
    const back = 1 + 2.1 * (k - 1) ** 3 + 1.1 * (k - 1) ** 2
    height *= 0.07 + 0.93 * back
    const focus = 0.44 - 0.012 * clamp((1.28 - a) / 0.8)
    const targetCenter = rawTop + rawHeight * 0.5
    const center = mix(focus, targetCenter, easeOut(k))
    top = center - height * 0.5
    subjectX = mix(a / 2, subjectX, easeOut(k))
  }
  return {
    height,
    top,
    x: subjectX + open * (ratio * 0.5 - cx) * goal,
    w: ratio * height,
    bleed: height * pad,
    foot: top + base * height,
  }
}

export function marqueeMotion(t, index, aspect, ratio) {
  const start = BEATS.marquee[index]
  const end = BEATS.marquee[index + 1] ?? BEATS.suck
  const k = clamp((t - start) / (end - start))
  const dir = index % 2 ? -1 : 1
  const fit = Math.min(0.735, aspect * 0.88 / ratio)
  if (!index) return { x: aspect / 2, scale: 1, fit, angle: 0, trail: 0 }
  // Travel from outside frame, pass the centre, then settle. Fast cuts
  // deliberately have less rebound rather than repeating the same bounce.
  const overshoot = 1.55 - 0.85 * index / (BEATS.marquee.length - 1)
  const q = clamp(k / 0.88)
  const back = 1 + (1 + overshoot) * (q - 1) ** 3 + overshoot * (q - 1) ** 2
  return {
    x: aspect / 2 + dir * (aspect * 0.62 + ratio * fit / 2) * (1 - back),
    scale: 0.94 + 0.06 * easeOut(q),
    fit,
    angle: dir * 0.12 * (1 - q) ** 2,
    trail: Math.max(0, 1 - q * 2),
  }
}

export function inside([a, b, c, d], x, y) {
  const side = (u, v) => (x - u[0]) * (v[1] - u[1]) - (y - u[1]) * (v[0] - u[0])
  const test = [side(a, b), side(b, c), side(c, d), side(d, a)]
  return test.every((n) => n <= 0) || test.every((n) => n >= 0)
}
