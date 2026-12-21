import { $, icon, say, timeText } from './ui.js'
import { dataURL } from './library.js'

// A short, original music-box loop. Render it once so previews and exports use
// exactly the same attack, release, echo and timing.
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
  audio() {
    if (!this.ctx) this.ctx = new AudioContext({ sampleRate: 44100 })
    return this.ctx
  }
  async load(music) {
    if (!music) return null
    const ctx = this.audio()
    if (music.src === this.key) return this.buffer
    const buffer =
      music.src === 'piano'
        ? chimes(ctx)
        : await ctx.decodeAudioData(await (await fetch(music.src)).arrayBuffer())
    this.buffer = buffer
    this.key = music.src
    return buffer
  }
  stop() {
    if (this.node) {
      this.node.stop()
      this.node.disconnect()
      this.node = null
    }
    this.gain?.disconnect()
  }
  async sync(app) {
    const token = (this.token = Symbol())
    this.stop()
    const { music, options } = app.project
    if (!app.playing || !music || app.paused || document.hidden || app.mode === 'frame') return
    try {
      const ctx = this.audio()
      if (ctx.state === 'suspended') await ctx.resume()
      const buf = await this.load(music)
      if (token !== this.token) return
      this.node = ctx.createBufferSource()
      this.node.buffer = buf
      this.node.loop = true
      this.gain = ctx.createGain()
      this.gain.gain.value = options.volume
      this.node.connect(this.gain).connect(ctx.destination)
      this.node.start(0, (app.time + options.start) % buf.duration)
    } catch {
      if (token === this.token) say('无法播放这段音乐，请重新选择音频文件')
    }
  }
  async mix(project, duration) {
    const input = await this.load(project.music)
    if (!input) return null
    const out = new OfflineAudioContext(2, 44100 * duration, 44100)
    const source = out.createBufferSource()
    source.buffer = input
    source.loop = true
    const gain = out.createGain()
    gain.gain.setValueAtTime(0, 0)
    gain.gain.linearRampToValueAtTime(project.options.volume, 0.07)
    gain.gain.setValueAtTime(project.options.volume, duration - 0.5)
    gain.gain.linearRampToValueAtTime(0, duration)
    source.connect(gain).connect(out.destination)
    source.start(0, project.options.start % input.duration)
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
    <input id="local" type="file" accept="audio/*">
    ${submit(icon('plus') + '导入本地音乐', 'choose', 'wide gap')}
    <p id="track"></p></section>
    <section id="audio-options">
      <h3>音乐片段</h3>
      <div id="mix"></div>
      ${submit(icon('replay') + '从片头试听', 'listen', 'wide')}
      <p id="sync-point"></p>
    </section>
    <p>摆台默认静音。也可以导出无声视频，在短视频平台添加配乐。</p>`
  $('#silence').setAttribute('aria-pressed', !p.music)
  $('#piano').setAttribute('aria-pressed', p.music?.src === 'piano')
  $('#track').textContent = p.music?.name || '当前无配乐'
  async function change(music) {
    const tag = $('#track')
    tag.textContent = '正在读取音乐…'
    try {
      await sound.load(music)
      if (!tag.isConnected) return
      p.music = music
      o.start = 0
      refresh()
      app.syncAudio()
      musicPanel({ app, submit, range, refresh, body })
    } catch {
      tag.textContent = '音频无法解码，请选择有效的 MP3 或 WAV 文件'
    }
  }
  $('#silence').onclick = () => change(null)
  $('#piano').onclick = () => change({ name: '星夜八音盒 · 原创配乐', src: 'piano' })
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
      const start = range(
        'start',
        '音乐起点',
        0,
        Math.max(0.05, buffer.duration - 0.1),
        0.05,
        (s) => timeText(s) + ' · ' + s.toFixed(2) + ' 秒',
      )
      const marker = () => {
        const t = (o.start + (o.duration * 2.8) / 15) % buffer.duration
        $('#sync-point').textContent =
          `巨幕亮起时对应音乐第 ${t.toFixed(2)} 秒。移动起点可以对齐重拍，短音频将循环。`
      }
      marker()
      volume.addEventListener('input', () => {
        if (sound.gain) sound.gain.gain.value = o.volume
      })
      start.addEventListener('input', marker)
      start.onchange = () => app.syncAudio()
      mix.append(volume, start)
    })
    .catch(() => say('无法打开音乐'))
}
