import { $, icon, say, timeText } from './ui.js'
import { dataURL } from './library.js'
import { BEATS, SFX, SFX_BUS_GAIN, sfxEnabled, GOODBYE, bgmTiming, isChorus, soundtrackGain, sfxCueGain } from './cues.mjs'

const GOODBYE_URL = new URL('./music/goodbye-chorus.wav', import.meta.url).href
const GOODBYE_ALBUM_URL = new URL('./music/goodbye-album.m4a', import.meta.url).href

// Vite fingerprints each file; keep the map explicit so every cue is emitted
// into the build and listed in the offline service-worker manifest.
const SFX_URL = {
  'shutter.mp3': new URL('./sfx/shutter.mp3', import.meta.url).href,
  'suck-riser.mp3': new URL('./sfx/suck-riser.mp3', import.meta.url).href,
  'charge.mp3': new URL('./sfx/charge.mp3', import.meta.url).href,
  'boom.mp3': new URL('./sfx/boom.mp3', import.meta.url).href,
  'snap.mp3': new URL('./sfx/snap.mp3', import.meta.url).href,
  'shimmer.mp3': new URL('./sfx/shimmer.mp3', import.meta.url).href,
}

// A short, original music-box loop. Render it once so previews and exports use
// exactly the same attack, release, echo and timing.
// Bar 1 (0–3.75) is skipped by the opening gate when this track is selected:
// the film's SFX cold open fills bar 1, and bar 2 lands on the 3.75 downbeat.
function chimes(ctx) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(2, 15 * rate, rate)
  const chords = [
    [45, 52, 59, 60, 64, 71],
    [41, 48, 55, 60, 64, 69],
    [48, 55, 60, 64, 67, 74],
    [43, 50, 57, 59, 62, 67],
  ]
  for (let c = 0; c < 2; c++) {
    const samples = buffer.getChannelData(c)
    function note(time, midi, gain, length) {
      const w = 2 * Math.PI * 440 * Math.pow(2, (midi - 69) / 12)
      const offset = Math.round(time * rate)
      for (let i = 0; i < length * rate; i++) {
        const t = i / rate
        const envelope = (1 - Math.exp(-t * 94)) * Math.exp((-6 * t) / length)
        const f = w * t
        const wave =
          Math.sin(f) +
          0.42 * Math.sin(f * (c ? 1.002 : 0.998)) +
          0.3 * Math.sin(2 * f) * Math.exp(-4 * t) +
          0.1 * Math.sin(3.01 * f)
        samples[(i + offset) % samples.length] += wave * envelope * gain
      }
    }
    for (let bar = 0; bar < 4; bar++) {
      const keys = chords[bar]
      const start = 3.75 * bar
      note(start, keys[0] - 12, 0.15, 5)
      note(start, keys[1], 0.075, 5.5)
      const phrase = bar % 2 ? [2, 4, 5, 3, 1, 3, 4, 2] : [1, 2, 4, 3, 5, 4, 2, 3]
      phrase.forEach((k, i) => {
        const t = start + i * 0.46875
        const gain = c === i % 2 ? 0.115 : 0.082
        note(t, keys[k], gain, 2.3)
        note(t + 0.32, keys[k], gain * 0.25, 3.25)
      })
      note(start + 2.8125, keys[4] + 12, 0.055, 3.5)
    }
  }
  return buffer
}

export class Sound {
  constructor() {
    this.live = []
  }
  audio() {
    if (!this.ctx) this.ctx = new AudioContext({ sampleRate: 44100 })
    return this.ctx
  }
  track(node) {
    this.live.push(node)
    return node
  }
  loadSfx() {
    const ctx = this.audio()
    if (!this.sfx) {
      const files = [...new Set(SFX.map((cue) => cue.file))]
      this.sfx = Promise.all(
        files.map(async (file) => {
          try {
            const url = SFX_URL[file]
            if (!url) return [file, null]
            const response = await fetch(url)
            if (!response.ok) return [file, null]
            return [file, await ctx.decodeAudioData(await response.arrayBuffer())]
          } catch {
            return [file, null]
          }
        }),
      ).then((entries) => new Map(entries.filter(([, buffer]) => buffer)))
    }
    return this.sfx
  }
  async load(music, film = true) {
    const sfx = this.loadSfx()
    if (!music) {
      await sfx
      return null
    }
    const ctx = this.audio()
    if (music.src === GOODBYE.src) {
      // Two independent masters: short, tightly synchronized first-verse film master;
      // longer, gentle piano arrangement for continuous album playback.
      const url = film ? GOODBYE_URL : GOODBYE_ALBUM_URL
      this.goodbyeBuffers ||= new Map()
      if (!this.goodbyeBuffers.has(url)) {
        const loading = fetch(url).then(response => {
          if (!response.ok) throw Error('Music could not be loaded')
          return response.arrayBuffer()
        }).then(data => ctx.decodeAudioData(data)).catch(error => {
          this.goodbyeBuffers.delete(url)
          throw error
        })
        this.goodbyeBuffers.set(url, loading)
      }
      const buffer = await this.goodbyeBuffers.get(url)
      await sfx
      return buffer
    }
    if (music.src === this.key) {
      await sfx
      return this.buffer
    }
    const buffer =
      music.src === 'piano'
        ? chimes(ctx)
        : await ctx.decodeAudioData(await (await fetch(music.src)).arrayBuffer())
    this.buffer = buffer
    this.key = music.src
    await sfx
    return buffer
  }
  stop() {
    for (const node of this.live) {
      if (node.stop) {
        try {
          node.stop()
        } catch {
          /* already stopped */
        }
      }
      try {
        node.disconnect()
      } catch {
        /* already disconnected */
      }
    }
    this.live = []
    this.node = null
    this.gain = null
    this.sfxBus = null
  }
  // Preview timeline: stop everything, then reschedule BGM and the cue table
  // from app.time. Seeks, pauses and loops simply re-enter here, so a cue that
  // is already sounding resumes mid-tail and finished cues never re-fire.
  async sync(app) {
    const token = (this.token = Symbol())
    this.stop()
    const { music, options } = app.project
    const film = app.mode === 'film'
    const wantSfx = !app.reduced && film && sfxEnabled(app.project)
    if (!app.playing || app.paused || document.hidden || app.mode === 'frame' || (!music && !wantSfx)) return
    try {
      const ctx = this.audio()
      if (ctx.state === 'suspended') await ctx.resume()
      const [buf, sfx] = await Promise.all([
        music ? this.load(music, film) : null,
        wantSfx ? this.loadSfx() : Promise.resolve(null),
      ])
      if (token !== this.token) return
      const scale = options.duration / 15
      const volume = options.volume
      const now = ctx.currentTime
      if (music && buf) {
        const timing = bgmTiming(app.project, options.duration, app.time, buf.duration, film)
        const node = ctx.createBufferSource()
        node.buffer = buf
        node.loop = true
        const gain = ctx.createGain()
        const startAt = now + timing.delay
        const level = volume * soundtrackGain(app.project)
        const remaining = options.duration - app.time - timing.delay
        const tail = 0.32
        const timedTail = film && isChorus(app.project) && remaining > 0
        const currentLevel = timedTail ? level * Math.min(1, remaining / tail) : level
        gain.gain.setValueAtTime(0, now)
        gain.gain.setValueAtTime(0, startAt)
        gain.gain.linearRampToValueAtTime(currentLevel, startAt + timing.fade)
        if (timedTail && remaining > timing.fade) {
          gain.gain.setValueAtTime(currentLevel, startAt + Math.max(timing.fade, remaining - tail))
          gain.gain.linearRampToValueAtTime(0, startAt + remaining)
        }
        node.connect(gain).connect(ctx.destination)
        node.start(startAt, timing.offset)
        this.node = this.track(node)
        this.gain = this.track(gain)
      }
      if (wantSfx && sfx?.size) {
        const bus = ctx.createGain()
        bus.gain.value = volume * SFX_BUS_GAIN
        bus.connect(ctx.destination)
        this.sfxBus = this.track(bus)
        for (const cue of SFX) {
          const buffer = sfx.get(cue.file)
          if (!buffer) continue
          const realAt = cue.at * scale
          const limit = cue.until ? (cue.until - cue.at) * scale : Infinity
          const rate = cue.fit ? buffer.duration / Math.min(limit,buffer.duration) : cue.rate
          const length = Math.min(limit, buffer.duration / rate)
          let when, offset
          if (realAt > app.time) {
            when = now + (realAt - app.time)
            offset = 0
          } else if (app.time < realAt + length) {
            when = now
            offset = (app.time - realAt) * rate
          } else continue
          const node = ctx.createBufferSource()
          node.buffer = buffer
          node.playbackRate.value = rate
          const gain = ctx.createGain()
          const cueLevel = sfxCueGain(app.project, cue)
          gain.gain.value = cueLevel
          node.connect(gain).connect(bus)
          this.track(node)
          this.track(gain)
          const remaining = length - offset / rate
          if (remaining <= 0) continue
          if(cue.until){
            gain.gain.setValueAtTime(cueLevel,when)
            gain.gain.setValueAtTime(cueLevel,when+Math.max(0,remaining-0.06))
            gain.gain.linearRampToValueAtTime(0,when+remaining)
          }
          node.start(when,Math.max(0,offset),remaining*rate)
        }
      }
    } catch {
      if (token === this.token && music) say('无法播放这段音乐，请重新选择音频文件')
    }
  }
  // Offline render for export. `bgm: false` keeps the SFX cold open and landing
  // snaps only (so platform music can be added after 3.75s).
  async mix(project, duration, { bgm = true } = {}) {
    const wantSfx = sfxEnabled(project)
    const [input, sfx] = await Promise.all([
      bgm && project.music ? this.load(project.music) : Promise.resolve(null),
      wantSfx ? this.loadSfx() : Promise.resolve(null),
    ])
    if (!input && !(sfx && sfx.size)) return null
    const out = new OfflineAudioContext(2, Math.round(44100 * duration), 44100)
    const { options } = project
    const volume = options.volume
    const scale = duration / 15
    if (input) {
      const node = out.createBufferSource()
      node.buffer = input
      node.loop = true
      const gain = out.createGain()
      const timing = bgmTiming(project, duration, 0, input.duration)
      const level = volume * soundtrackGain(project)
      gain.gain.setValueAtTime(0, 0)
      gain.gain.setValueAtTime(0, timing.delay)
      gain.gain.linearRampToValueAtTime(level, timing.delay + timing.fade)
      gain.gain.setValueAtTime(level, duration - (isChorus(project) ? 0.32 : 0.5))
      gain.gain.linearRampToValueAtTime(0, duration)
      node.connect(gain).connect(out.destination)
      node.start(timing.delay, timing.offset)
    }
    if (wantSfx && sfx?.size) {
      const bus = out.createGain()
      bus.gain.value = volume * SFX_BUS_GAIN
      bus.connect(out.destination)
      for (const cue of SFX) {
        const buffer = sfx.get(cue.file)
        if (!buffer) continue
        const at = cue.at * scale
        if (at >= duration) continue
        const node = out.createBufferSource()
        node.buffer = buffer
        const limit = cue.until ? (cue.until-cue.at)*scale : Infinity
        const rate = cue.fit ? buffer.duration / Math.min(limit,buffer.duration) : cue.rate
        const length = Math.min(limit,buffer.duration/rate,duration-at)
        if(length<=0) continue
        node.playbackRate.value = rate
        const gain = out.createGain()
        const cueLevel = sfxCueGain(project, cue)
        gain.gain.value = cueLevel
        node.connect(gain).connect(bus)
        if(cue.until){
          gain.gain.setValueAtTime(cueLevel,at)
          gain.gain.setValueAtTime(cueLevel,at+Math.max(0,length-0.06))
          gain.gain.linearRampToValueAtTime(0,at+length)
        }
        node.start(at,0,length*rate)
      }
    }
    return out.startRendering()
  }
}

export function musicPanel({ app, submit, range, refresh, body }) {
  const { project: p, sound } = app
  const { options: o } = p
  body.innerHTML = `<section>
    <h3>选择配乐</h3>
    <div class="row">
      ${submit('无音乐', 'silence')}
      ${submit(icon('music') + '星夜八音盒', 'piano')}
    </div>
    ${submit(icon('music') + GOODBYE.name, 'goodbye', 'wide gap')}
    <input id="local" type="file" accept="audio/*">
    ${submit(icon('plus') + '导入本地音乐', 'choose', 'wide gap')}
    <p id="track"></p></section>
    <section id="audio-options">
      <h3>音乐片段</h3>
      <div id="mix"></div>
      ${submit(icon('replay') + '从片头试听', 'listen', 'wide')}
      <p id="sync-point"></p>
    </section>
    <p>片头与落位音效始终随影片播放（静音摆台除外）。导出时可取消包含配乐，只保留音效，方便在短视频平台添加音乐。</p>`
  $('#silence').setAttribute('aria-pressed', !p.music)
  $('#piano').setAttribute('aria-pressed', p.music?.src === 'piano')
  $('#goodbye').setAttribute('aria-pressed', isChorus(p))
  $('#track').textContent = isChorus(p) ? GOODBYE.name : p.music?.name || '当前无配乐'
  async function change(music) {
    const tag = $('#track')
    tag.textContent = '正在读取音乐…'
    try {
      await sound.load(music, app.mode !== 'album')
      if (!tag.isConnected) return
      p.music = music
      o.start = 0
      if (app.mode === 'album' && isChorus(p)) app.time = 0
      refresh()
      app.syncAudio()
      musicPanel({ app, submit, range, refresh, body })
    } catch {
      tag.textContent = '音频无法解码，请选择有效的 MP3 或 WAV 文件'
    }
  }
  $('#silence').onclick = () => change(null)
  $('#piano').onclick = () => change({ name: '星夜八音盒 · 原创配乐', src: 'piano' })
  $('#goodbye').onclick = () => change({ ...GOODBYE })
  $('#choose').onclick = () => $('#local').click()
  $('#local').onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 25 * 1024 * 1024) return say('请选择小于 25 MB 的音乐文件')
    if (!file.type.startsWith('audio/')) return say('请选择音频文件')
    await change({ name: file.name, src: await dataURL(file) })
  }
  $('#audio-options').hidden = !p.music
  if (!p.music) return
  const mix = $('#mix')
  $('#listen').onclick = () => {
    if (app.mode !== 'film') $('[data-mode=film]').click()
    app.replay()
  }
  sound
    .load(p.music)
    .then((buffer) => {
      if (!mix.isConnected) return
      const volume = range('volume', '音量', 0, 1, 0.01)
      const start = isChorus(p) ? null : range(
        'start',
        '音乐起点',
        0,
        Math.max(0.05, buffer.duration - 0.1),
        0.05,
        (s) => timeText(s) + ' · ' + s.toFixed(2) + ' 秒',
      )
      const marker = () => {
        const entry = (o.duration * BEATS.bgm) / 15
        const timing = bgmTiming(p, o.duration, entry, buffer.duration)
        $('#sync-point').textContent = isChorus(p)
          ? `相册模式自动循环整曲（约 3 分 20 秒）；电影模式在第 ${entry.toFixed(2)} 秒直接切入主歌第一句，跳过前奏。`
          : `电影爆炸点 ${entry.toFixed(2)} 秒对应音乐第 ${timing.offset.toFixed(2)} 秒。移动滑块可调整起点，短音频会循环。`
      }
      marker()
      volume.addEventListener('input', () => {
        if (sound.gain) sound.gain.gain.value = o.volume * soundtrackGain(p)
      })
      mix.append(volume)
      if (start) {
        start.addEventListener('input', marker)
        start.onchange = () => app.syncAudio()
        mix.append(start)
      }
    })
    .catch(() => say('无法打开音乐'))
}
