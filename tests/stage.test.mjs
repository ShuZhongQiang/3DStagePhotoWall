import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wall, sequence, heroSize, inside } from '../src/animation.mjs'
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
