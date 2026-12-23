// Single source of truth for the 15-unit film timeline and its sound cues.
// Pure data (no DOM) so the animation, audio mixer and tests all agree.
export const BAR_LEN = 3.75
export const EIGHTH = 0.46875
export const SIXTEENTH = 0.234375

export const BEATS = {
  marquee: [0, 0.42, 0.80, 1.14, 1.45, 1.72, 1.96, 2.17, 2.36, 2.53, 2.68],
  suck: 2.82,
  charge: 3.46,
  burst: 3.75,
  heroEnd: 4.52,
  landStart: 4.52,
  landEnd: 5.5,
  bgm: 3.75,
  layersStart: 7.5,
  accent2: 10.3125,
  returnStart: 12.85,
  accent4: 14.0625,
}

// Snaps follow the staggered landing, after the main reveal on the downbeat.
export const SNAP_CUES = [4.55, 4.68, 4.81, 4.94, 5.07, 5.22]

// U2 (default): SFX bus sits at unity against options.volume.
export const SFX_BUS_GAIN = 1.0

const snapGain = (i) => 1 - (i * 0.55) / (SNAP_CUES.length - 1)
const snapRate = [0, -0.03, 0.04, -0.02, 0.02, -0.04]

// Preview and export both walk this table. Entries stay sorted by `at`.
export const SFX = [
  ...BEATS.marquee.slice(1).map((at, i) => ({
    cue: 'shutter', at, file: 'shutter.mp3', gain: 0.26 - i * 0.008, rate: 1 + i * 0.045,
  })),
  { cue: 'riser', at: BEATS.suck, file: 'suck-riser.mp3', gain: 0.65, rate: 1, until: BEATS.charge + 0.13, fit: true },
  { cue: 'charge', at: BEATS.charge, file: 'charge.mp3', gain: 0.3, rate: 1, until: BEATS.burst - 0.08, optional: true },
  { cue: 'boom', at: BEATS.burst, file: 'boom.mp3', gain: 1, rate: 1 },
  ...SNAP_CUES.map((at, i) => ({
    cue: 'snap',
    at,
    file: 'snap.mp3',
    gain: snapGain(i),
    rate: 1 + snapRate[i],
  })),
  { cue: 'shimmer', at: BEATS.heroEnd, file: 'shimmer.mp3', gain: 0.3, rate: 1, optional: true },
].sort((a, b) => a.at - b.at)

// SFX follows the film only; frame mode is silent, album mode has no opening.
export const sfxEnabled = (project) => project?.options?.sfx !== false
export const GOODBYE = { name: '再见 · 钢琴配乐（整曲 / 电影）', src: 'goodbye-chorus' }
export const isChorus = (project) => project?.music?.src === GOODBYE.src
// Both presets wait for the explosion in film mode. The music box follows
// video time; the dedicated film track starts with the first verse at the burst.
export const bgmGated = (project) => project?.music?.src === 'piano' || isChorus(project)
export function bgmTiming(project, duration, time, bufferDuration, film = true) {
  const entry = film && bgmGated(project) ? BEATS.bgm * duration / 15 : 0
  const delay = Math.max(0, entry - time)
  const sourceTime = time + delay - (film && isChorus(project) ? entry : 0)
  // The dedicated arrangement opens with the musical hook on the explosion;
  // ignore legacy slider values so existing projects cannot skip that phrase.
  // Album mode still plays its own full arrangement from the beginning.
  const start = isChorus(project) ? 0 : (project.options.start || 0)
  const offset = ((sourceTime + start) % bufferDuration + bufferDuration) % bufferDuration
  return { entry, delay, offset, fade: isChorus(project) ? 0.012 : 0.06 }
}
export const soundtrackGain = (project) => isChorus(project) ? 0.86 : 1
export function sfxCueGain(project, cue) {
  // Keep the opening intact, but let the piano lead after the burst.
  if (!isChorus(project)) return cue.gain
  if (cue.cue === 'boom') return cue.gain * 0.60
  if (cue.cue === 'snap') return cue.gain * 0.47
  if (cue.cue === 'shimmer') return cue.gain * 0.62
  return cue.gain
}

// U1 (default A): 30s uses the same 15-unit beats at half speed. A dedicated
// BEATS_30 table is intentionally left for a later pass if accent phase matters.
export const marqueeIndices = (count, main = 0) => {
  const n = Math.max(1, count)
  if (n === 1) return BEATS.marquee.map(() => -1)
  const m = ((main % n) + n) % n
  const other = Array.from({ length: n - 1 }, (_, i) => (m + 1 + i) % n)
  return BEATS.marquee.map((_, i) => other[Math.floor(i * Math.max(1, other.length / BEATS.marquee.length)) % other.length])
}
