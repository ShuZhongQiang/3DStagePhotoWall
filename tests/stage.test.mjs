import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wall, sequence, heroSize, inside, marqueeMotion, galleryLayout } from '../src/animation.mjs'
import { BEATS, SFX, marqueeIndices, GOODBYE, bgmTiming, sfxCueGain } from '../src/cues.mjs'
import { defaults as options, LOOKS, HERO_MODES } from '../src/options.mjs'
import { paletteById, stagePalette } from '../src/palettes.mjs'
import { embedAlbum } from '../src/portable.mjs'

test('The first verse starts at the explosion for both durations and seeks stay in sync', () => {
  for (const duration of [15, 30]) {
    const p = { music: GOODBYE, options: { start: 0 } }
    const entry = duration / 4
    assert.deepEqual(bgmTiming(p, duration, 0, 22.5), { entry, delay: entry, offset: 0, fade: 0.012 })
    assert.equal(bgmTiming(p, duration, entry, 22.5).offset, 0)
    assert.equal(bgmTiming(p, duration, entry + 2, 22.5).offset, 2)
    const albumLength = 200.6
    assert.equal(bgmTiming(p, duration, 1, albumLength, false).offset, 1)
    const shifted = { ...p, options: { start: 3 } }
    assert.equal(bgmTiming(shifted, duration, entry, 22.5).offset, 0)
    assert.equal(bgmTiming(shifted, duration, entry + 2, 22.5).offset, 2)
    assert.equal(bgmTiming(shifted, duration, 0, albumLength, false).offset, 0)
    assert.ok(Math.abs(bgmTiming(shifted, duration, albumLength + 9.5, albumLength, false).offset - 9.5) < 1e-7)
    assert.equal(bgmTiming({ music: { src: 'piano' }, options: { start: 0 } }, duration, 0, 15).offset, entry)
    assert.ok(sfxCueGain(p, SFX.find(c => c.cue === 'snap')) < 0.5)
    assert.equal(sfxCueGain(p, SFX.find(c => c.cue === 'shutter')), SFX[0].gain)
  }
})

test('Both ends of the movie retain matching hero geometry and no wall cards', () => {
  for (const duration of [15, 30]) {
    const states = [0, duration].map((t) => sequence(t, 'film', { ...options, duration }))
    const frames = states.map((seq) => heroSize(9 / 16, { ratio: 1, pad: 0.08, cut: true }, seq, options))
    assert.deepEqual(frames[0], frames[1])
    for (const seq of states) {
      assert.equal(seq.open, 0)
      assert.ok(wall(9 / 16, 16, seq, options).every((card) => card.alpha === 0))
    }
    assert.equal(sequence((BEATS.landEnd / 15) * duration, 'film', { ...options, duration }).gather, 1)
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
    assert.ok(Math.abs(frame.foot - galleryLayout(aspect).foot) < 1e-8)
    assert.ok(frame.foot > 0.78)
    const layout=galleryLayout(aspect)
    assert.ok(layout.foot+layout.depth+layout.thickness < 0.89)
    assert.ok(center - 0.325 * frame.height > 0)
    const uncut=heroSize(aspect,{cut:false,ratio:1,pad:0.08},sequence(5,'film',options),options)
    assert.ok(Math.abs(uncut.foot-(layout.foot-0.005))<1e-8)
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
  const mid = sequence(BEATS.suck + 0.15, 'film', options)
  assert.equal(mid.marquee, 0)
  assert.ok(mid.open > 0)
  const pre = sequence(BEATS.burst - 0.01, 'film', options)
  assert.equal(pre.suck, 1)
  assert.ok(pre.charge > 0.9 && pre.charge <= 1)
  const after = sequence(BEATS.burst + 0.05, 'film', options)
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
  const before = wall(a, 16, sequence(BEATS.burst - 0.1, 'film', options), options)
  assert.ok(before.every((card) => card.alpha === 0))
  const during = wall(a, 16, sequence(BEATS.burst + 0.0175, 'film', options), options)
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
  assert.equal(BEATS.burst, BEATS.bgm)
  assert.ok(BEATS.landEnd < BEATS.layersStart && BEATS.marquee.length >= 9)
  for (const count of [1, 2, 3, 16, 120]) {
    const shots = marqueeIndices(count, 0)
    assert.equal(shots.length, BEATS.marquee.length)
    assert.ok(shots.every((i) => count === 1 ? i === -1 : i > 0 && i < count))
    if (count >= 16) assert.equal(new Set(shots).size, shots.length)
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
  assert.ok(SFX.some((cue) => cue.cue === 'snap' && cue.at >= BEATS.landStart))
})

test('Cold open accelerates, alternates entry direction, hides hero and syncs blast', () => {
  const durations=BEATS.marquee.slice(1).map((t,i)=>t-BEATS.marquee[i])
  assert.ok(durations[0] > durations.at(-1)*2)
  for(const aspect of [9/16,16/9]){
    const a=marqueeMotion(BEATS.marquee[1],1,aspect,1)
    const b=marqueeMotion(BEATS.marquee[2],2,aspect,1)
    assert.ok(a.x<0&&b.x>aspect)
    assert.ok(marqueeMotion(BEATS.marquee[1]+durations[1]*0.55,1,aspect,1).x>aspect*0.525)
  }
  for(const duration of [15,30]){
    const o={...options,duration}, s=(t)=>sequence(t*duration/15,'film',o)
    assert.equal(s(BEATS.burst-.01).heroReveal,0)
    assert.ok(s(BEATS.burst-.01).warp>.8)
    assert.ok(s(BEATS.burst+.12).wave>0)
    assert.equal(s(BEATS.heroEnd).heroReveal,1)
    assert.equal(s(6).wave,0)
    assert.equal(sequence(0,'film',o,true).heroReveal,1)
  }
})

test('The updated cinematic materials are isolated to the default darkroom look', () => {
  const base = paletteById('darkroom')
  const cinematic = stagePalette(base, 'darkroom')
  assert.equal(cinematic.id, base.id)
  assert.equal(cinematic.cinematic, true)
  assert.notEqual(cinematic.backdrop.base, base.backdrop.base)
  assert.notEqual(cinematic.frame.paper, base.frame.paper)
  assert.equal(stagePalette(base, 'gallery'), base)
  for (const id of ['bluehour','soda','sunset','daylight']) {
    const p = paletteById(id)
    assert.equal(stagePalette(p, 'darkroom'), p)
    assert.equal(stagePalette(p, 'gallery'), p)
  }
})

test('Stage look and hero placement are closed sets with a darkroom default', () => {
  assert.deepEqual(LOOKS, ['darkroom', 'gallery'])
  assert.deepEqual(HERO_MODES, ['stage', 'front'])
  assert.equal(options.look, 'darkroom')
  assert.equal(options.heroMode, 'stage')
})

test('Foreground placement anchors the portrait to the bottom edge for half-body photos', () => {
  const front = { ...options, heroMode: 'front' }
  for (const aspect of [390 / 844, 9 / 16, 1, 16 / 9]) {
    for (const photo of [
      { cut: true, ratio: 1.4, pad: 0.08, bounds: [0.83, 0.89, 0.65, 0.84] },
      { cut: false, ratio: 0.75, pad: 0.08 },
    ]) {
      const frame = heroSize(aspect, photo, sequence(5, 'film', front), front)
      // The lower edge runs off the screen, so no feet or floor are required.
      assert.ok(Math.abs(frame.foot - 1.03) < 1e-8)
      assert.ok(frame.top > 0 && frame.top < 0.9)
      assert.ok(frame.height > 0.3 && frame.w > 0)
      // The same photo on the stage still stands on the turntable.
      const staged = heroSize(aspect, photo, sequence(5, 'film', options), options)
      assert.ok(staged.foot < 0.9)
    }
  }
})

test('Mixed card shapes keep their own proportions and stay finite', () => {
  const shapes = Array.from({ length: 16 }, (_, i) =>
    i % 3 === 0 ? [1, 0.7] : i % 3 === 1 ? [0.7, 1] : [1, 1],
  )
  for (const look of LOOKS) {
    const o = { ...options, look }
    const cells = wall(16 / 9, 16, sequence(3, 'album', o), o, 0, 1, null, shapes)
    assert.ok(cells.length >= 6)
    for (const cell of cells) {
      assert.ok(cell.alpha > 0.5, 'prints stay opaque enough to keep their contrast')
      for (const p of cell.points) assert.ok(p.every(Number.isFinite) && p[2] > 0)
    }
  }
})
