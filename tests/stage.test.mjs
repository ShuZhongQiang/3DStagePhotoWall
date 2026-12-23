import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wall, sequence, heroSize, inside } from '../src/animation.mjs'
import { BEATS, SFX, marqueeIndices } from '../src/cues.mjs'
import { defaults as options } from '../src/options.mjs'
import { embedAlbum } from '../src/portable.mjs'

test('Both ends of the movie have the same original photo, with no cards', () => {
  for (const duration of [15, 30]) {
    const states = [0, duration].map((t) => sequence(t, 'film', { ...options, duration }))
    const frames = states.map((seq) => heroSize(9 / 16, { ratio: 1, pad: 0.08, cut: true }, seq, options))
    assert.deepEqual(frames[0], frames[1])
    for (const seq of states) {
      assert.equal(seq.open, 0)
      assert.ok(wall(9 / 16, 16, seq, options).every((card) => card.alpha === 0))
    }
    assert.equal(sequence(duration * 0.3, 'film', { ...options, duration }).gather, 1)
    assert.equal(sequence(duration * 0.8, 'film', { ...options, duration }).layers, 1)
  }
})

test('Every second of a full turn has photos across portrait, square and desktop layouts', () => {
  for (const aspect of [390 / 844, 9 / 16, 1, 16 / 9, 2.4])
    for (const n of [1, 3, 16, 120]) {
      for (let second = 0; second <= 75; second++) {
        const seq = sequence(second, 'album', options)
        const cells = wall(aspect, n, seq, options)
        assert.ok(cells.length >= 6)
        for (const cell of cells) {
          assert.ok(cell.index >= 0 && cell.index < n)
          for (const p of cell.points) assert.ok(p.every(Number.isFinite) && p[2] > 0)
        }
      }
    }
})

test('A long album eventually shows all photos even on a narrow two-row screen', () => {
  const seen = new Set()
  for (let i = 0; i < 660; i++) {
    const o = { ...options, rows: 2 }
    const seq = sequence(i, 'album', o)
    for (const c of wall(0.46, 120, seq, o)) seen.add(c.index)
  }
  assert.equal(seen.size, 120)
})

test('Motion is deterministic while scrubbing and rendering at different frame rates', () => {
  const frame = (t) => wall(16 / 9, 16, sequence(t, 'film', options), options)
  const sample = frame(4.5)
  for (let t = 0; t < 14; t += 1 / 30) frame(t)
  assert.deepEqual(frame(4.5), sample)
  assert.notDeepEqual(frame(11), sample)
})

test('Keep opaque subject inside the frame and feet on the platform', () => {
  for (const aspect of [390 / 844, 9 / 16, 1, 16 / 9]) {
    const photo = { cut: true, ratio: 1.4, pad: 0.08, bounds: [0.83, 0.89, 0.65, 0.84] }
    const frame = heroSize(aspect, photo, sequence(5, 'film', options), options)
    const center = frame.x + (0.83 - 0.7) * frame.height
    assert.ok(Math.abs(center - aspect / 2) < 1e-8)
    assert.ok(Math.abs(frame.foot - 0.754) < 1e-8)
    assert.ok(center - 0.325 * frame.height > 0)
  }
})
test('Hit testing uses the projected trapezoid', () => {
  const p = [
    [1, 1],
    [3, 2],
    [3, 4],
    [1, 5],
  ]
  assert.ok(inside(p, 2, 3))
  assert.ok(!inside(p, 2.4, 1.3))
})
test('Portable viewer does not interpret album text as HTML', () => {
  const value = { text: '</script>示例' }
  const out = embedAlbum('ALBUM_CONTENT', value)
  assert.ok(!out.includes('<'))
  assert.deepEqual(JSON.parse(out), value)
})

test('Opening channels follow the cue sheet', () => {
  const at0 = sequence(0, 'film', options)
  assert.equal(at0.marquee, 1)
  assert.equal(at0.marqueeIndex, 0)
  const mid = sequence(1.5, 'film', options)
  assert.equal(mid.marquee, 0)
  assert.ok(mid.open > 0)
  const pre = sequence(BEATS.burst - 0.01, 'film', options)
  assert.equal(pre.suck, 1)
  assert.ok(pre.charge > 0.9 && pre.charge <= 1)
  const after = sequence(2.9, 'film', options)
  assert.ok(after.flash > 0)
  assert.ok(after.punch > 0)
  assert.ok(after.gather < 1)
})

test('Settled wall window holds gather at 1 and layers rise to the second accent', () => {
  for (const duration of [15, 30]) {
    const o = { ...options, duration }
    let prev = -1
    for (let unit = BEATS.landEnd; unit <= BEATS.returnStart + 0.001; unit += 0.05) {
      const seq = sequence((unit / 15) * duration, 'film', o)
      assert.equal(seq.gather, 1)
      if (unit <= BEATS.accent2) {
        assert.ok(seq.layers >= prev - 1e-12)
        prev = seq.layers
      }
    }
    assert.equal(sequence((12 / 15) * duration, 'film', o).layers, 1)
  }
})

test('Burst cards stay hidden before the hit and launch from the centre', () => {
  const a = 16 / 9
  const before = wall(a, 16, sequence(2.7, 'film', options), options)
  assert.ok(before.every((card) => card.alpha === 0))
  const during = wall(a, 16, sequence(2.83, 'film', options), options)
  assert.ok(during.length > 0)
  const cx = a / 2
  const cy = 0.44 - 0.012 * Math.max(0, Math.min(1, (1.28 - a) / 0.8))
  for (const card of during) {
    assert.ok(card.alpha > 0)
    for (const p of card.points) assert.ok(Math.hypot(p[0] - cx, p[1] - cy) <= 0.12)
  }
})

test('Beat sheet keeps the gate, burst and landing inside the timeline', () => {
  assert.equal(BEATS.bgm, 3.75)
  assert.equal(BEATS.burst, 2.8125)
  for (const duration of [15, 30]) assert.ok(BEATS.landEnd <= duration * 0.3)
  for (const count of [1, 2, 3, 16, 120]) {
    const shots = marqueeIndices(count, 0)
    assert.equal(shots.length, 4)
    assert.equal(shots[0], 0)
    assert.equal(shots[3], shots[0])
    assert.ok(shots.every((i) => i >= 0 && i < count))
  }
})

test('SFX cue table is ordered inside the 15-unit timeline', () => {
  assert.ok(SFX.length >= 10)
  for (const cue of SFX) {
    assert.ok(cue.at >= 0 && cue.at < 15)
    assert.ok(cue.gain > 0 && cue.rate > 0)
  }
  for (let i = 1; i < SFX.length; i++) assert.ok(SFX[i].at >= SFX[i - 1].at)
  assert.ok(SFX.some((cue) => cue.cue === 'boom' && cue.at === BEATS.burst))
  assert.ok(SFX.some((cue) => cue.cue === 'snap' && cue.at === BEATS.bgm))
})
