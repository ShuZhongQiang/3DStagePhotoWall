export const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v))
const mix = (x, y, t) => x + (y - x) * t
const tau = 2 * Math.PI
const smooth = (t, a, b) => {
  const k = clamp((t - a) / (b - a))
  return k * k * (3 - 2 * k)
}
const noise = (n) => Math.sin(n * 123.354 + 45.33) * 0.5 + 0.5

// Stateless film timeline. Playback, scrubbing and frame-by-frame video export
// sample identical transforms, independently of the display refresh rate.
export function sequence(time, mode, options) {
  const { duration, speed } = options
  const film = mode === 'film',
    calm = mode === 'frame'
  const t = film ? clamp(time / duration) * 15 : time
  const open = film ? smooth(t, 0.22, 2.25) * (1 - smooth(t, 13.35, 14.92)) : 1
  const gather = film ? smooth(t, 0.6, 3.35) * (1 - smooth(t, 12.85, 14.8)) : 1
  const layers = film ? smooth(t, 7.8, 10.35) * (1 - smooth(t, 12.85, 14.6)) : calm ? 0.34 : 0.48
  const travel = film ? t + smooth(t, 1, 3) * 1.65 + smooth(t, 8, 10) * 1.68 : t * (calm ? 0.22 : 0.7)
  const pulse = film ? Math.exp(-((t - 2.8) ** 2) * 3) + 0.72 * Math.exp(-((t - 9.5) ** 2) * 3) : 0
  return { t, open, gather, layers, travel: travel * speed, pulse, film, calm }
}

// Each row follows its own cylindrical orbit. Project all four corners of each
// tangent plane so distant photos and their reflections share a vanishing point.
export function wall(a, count, seq, options, drag = 0, zoom = 1) {
  const { gather, layers, travel, pulse, calm } = seq
  const items = [],
    rows = options.rows
  const narrow = clamp((1.28 - a) / 0.8)
  const cellHeight = (0.417 - 0.058 * narrow) / rows
  const radius = Math.max(0.36, a * 0.49)
  const columns = Math.max(12, Math.round((tau * radius) / (cellHeight * 0.94)))
  const step = tau / columns
  const halfWidth = radius * Math.tan(step * 0.5) * 1.04
  const roll =
    (0.067 + 0.035 * Math.sin(travel * 0.4) - 0.145 * layers) * (1 - narrow * 0.38) * options.tilt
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
      const angle = i * step + spin
      if (Math.cos(angle) < 0.04) continue
      const r1 = noise(key * 6.3),
        r2 = noise(key * 5.3 + 1),
        r3 = noise(key * 4)
      const settled = smooth(gather, r3 * 0.26, 0.77 + r1 * 0.23)
      const burst = 1 - settled
      const spread = (1 - gather) * (0.17 + 0.95 * seq.open)
      const theta = angle + burst * (r2 - 0.5) * 0.74
      const s = Math.sin(theta),
        c = Math.cos(theta)
      const x = radius * s * radial
      const z = (1 - c) * 0.85 + layers * (r1 - 0.5) * 0.042 + burst * (r1 - 0.54) * 0.5
      const y = shift - 0.057 * (1 - c) + layers * (r2 - 0.5) * 0.027 + (r1 - 0.5) * spread * 0.92
      const halfHeight = cellHeight * 0.527
      const scale = 0.25 + settled * 0.75 + burst * seq.open * (0.3 + 0.74 * r2)
      const phi = theta + burst * (r3 - 0.5) * 3
      const tilt = (r1 - 0.5) * (burst * 1.7 + layers * 0.095)
      const sinT = Math.sin(tilt),
        cosT = Math.cos(tilt)
      const cosP = Math.cos(phi),
        sinP = Math.sin(phi)
      function project(u, v) {
        const dx = (u * halfWidth * cosT - v * halfHeight * sinT) * scale
        const dy = (v * halfHeight * cosT + u * halfWidth * sinT) * scale
        const distance = Math.max(0.16, 1 - z - (dx * sinP * 0.85) / radius)
        const px = ((x + dx * cosP) * magnification) / distance
        const py = ((y + dy) * magnification) / distance
        return [a / 2 + px * cr - py * sr, focus + py * cr + px * sr, distance]
      }
      const points = [project(-1, -1), project(1, -1), project(1, 1), project(-1, 1)]
      if (
        points.every((p) => p[0] < 0) ||
        points.every((p) => p[0] > a) ||
        points.every((p) => p[1] < 0) ||
        points.every((p) => p[1] > 1)
      )
        continue
      const center = 1 - smooth(Math.abs(x), 0.055, 0.3)
      const alpha = clamp(
        smooth(seq.open, 0.015, 0.62) *
          (0.75 + 0.19 * noise(key * 31) + pulse * 0.08) *
          (1 - center * 0.55),
      )
      // Replace slots only behind the camera, so long albums also get a turn.
      const turn = Math.floor((angle + Math.PI) / tau)
      const slot = i - turn * columns + row * Math.ceil(count / rows)
      const index = ((slot % count) + count) % count
      // Floor reflection: mirrored across the card's foot, compressed in depth
      // and only present while the card stands on the floor. It fades as the
      // card lifts off, so the reflection never travels with a flying photo.
      const floor = settled > 0.78 ? smooth(settled, 0.78, 0.99) * grounded : 0
      let mirror
      if (row === rows - 1 && floor > 0.004 && alpha > 0) {
        const [tl, tr, br, bl] = points
        const lift = 0.003
        const footL = [bl[0], bl[1] + lift, bl[2]],
          footR = [br[0], br[1] + lift, br[2]]
        const kx = 0.42,
          ky = 0.5
        mirror = [
          [footL[0] + (footL[0] - tl[0]) * kx, footL[1] + (footL[1] - tl[1]) * ky, footL[2]],
          [footR[0] + (footR[0] - tr[0]) * kx, footR[1] + (footR[1] - tr[1]) * ky, footR[2]],
          footR,
          footL,
        ]
      }
      items.push({
        points,
        index,
        z,
        alpha,
        floor: alpha * floor * 0.74,
        mirror,
        brightness: (calm ? 0.88 : 0.97) + pulse * 0.14,
      })
    }
  }
  return items.sort((a, b) => a.z - b.z)
}

export function heroSize(a, photo, seq, options) {
  const { open, travel, calm } = seq
  const { ratio, pad } = photo
  const [cx, base, sw, sh] = photo.bounds || [ratio / 2, 1, ratio, 1]
  const size = photo.cut ? 0.512 : 0.375
  const goal = Math.min((size * options.scale) / sh, (a * (photo.cut ? 0.72 : 0.6)) / sw)
  const initial = Math.min(0.735, a / ratio)
  const bob = calm ? 0.014 * Math.sin(0.7 * travel) : 0
  const height = mix(initial, goal, open)
  const top = mix(0.5 - initial * 0.5, (photo.cut ? 0.754 : 0.485 + goal / 2) - goal * base, open)
  const subjectX = a / 2 + open * (options.offset * 0.15 * Math.min(1, a) + bob)
  return {
    height,
    top,
    x: subjectX + open * (ratio * 0.5 - cx) * goal,
    w: ratio * height,
    bleed: height * pad,
    foot: top + base * height,
  }
}

export function inside([a, b, c, d], x, y) {
  const side = (u, v) => (x - u[0]) * (v[1] - u[1]) - (y - u[1]) * (v[0] - u[0])
  const test = [side(a, b), side(b, c), side(c, d), side(d, a)]
  return test.every((n) => n <= 0) || test.every((n) => n >= 0)
}
