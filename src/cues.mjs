// Single source of truth for the 15-unit film timeline and its sound cues.
// Pure data (no DOM) so the animation, audio mixer and tests all agree.
export const BAR_LEN = 3.75
export const EIGHTH = 0.46875
export const SIXTEENTH = 0.234375

export const BEATS = {
  marquee: [0, 0.46875, 0.9375, 1.171875],
  suck: 1.40625,
  charge: 2.578125,
  burst: 2.8125,
  landStart: 3.3,
  landEnd: 4.1,
  bgm: 3.75,
  layersStart: 7.5,
  accent2: 10.3125,
  returnStart: 12.85,
  accent4: 14.0625,
}

// Snapping cards land in this order; the 3.75 cue lands on the BGM downbeat.
export const SNAP_CUES = [3.4, 3.55, 3.65, 3.75, 3.9, 4.05]

// U2 (default): SFX bus sits at unity against options.volume.
export const SFX_BUS_GAIN = 1.0

const snapGain = (i) => 1 - (i * 0.55) / (SNAP_CUES.length - 1)
const snapRate = [0, -0.03, 0.04, -0.02, 0.02, -0.04]

// Preview and export both walk this table. Entries stay sorted by `at`.
export const SFX = [
  { cue: 'shutter', at: 0.46875, file: 'shutter.mp3', gain: 0.35, rate: 1 },
  { cue: 'shutter', at: 0.9375, file: 'shutter.mp3', gain: 0.35, rate: 1.06 },
  { cue: 'shutter', at: 1.171875, file: 'shutter.mp3', gain: 0.35, rate: 1.12 },
  { cue: 'riser', at: 1.40625, file: 'suck-riser.mp3', gain: 0.6, rate: 1 },
  { cue: 'charge', at: 2.578125, file: 'charge.mp3', gain: 0.5, rate: 1, optional: true },
  { cue: 'boom', at: 2.8125, file: 'boom.mp3', gain: 1, rate: 1 },
  ...SNAP_CUES.map((at, i) => ({
    cue: 'snap',
    at,
    file: 'snap.mp3',
    gain: snapGain(i),
    rate: 1 + snapRate[i],
  })),
  { cue: 'shimmer', at: 3.75, file: 'shimmer.mp3', gain: 0.3, rate: 1, optional: true },
].sort((a, b) => a.at - b.at)

// SFX follows the film only; frame mode is silent, album mode has no opening.
export const sfxEnabled = (project) => project?.options?.sfx !== false
// Only the built-in music box skips bar 1 so its bar 2 downbeat lands at 3.75.
export const bgmGated = (project) => project?.music?.src === 'piano'

// U1 (default A): 30s uses the same 15-unit beats at half speed. A dedicated
// BEATS_30 table is intentionally left for a later pass if accent phase matters.
export const marqueeIndices = (count, main = 0) => {
  const n = Math.max(1, count)
  const step = Math.max(1, Math.floor(n / 4))
  const m = ((main % n) + n) % n
  return [m, (m + step) % n, (m + 2 * step) % n, m]
}
