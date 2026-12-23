import { Stage } from './stage.mjs'
import { initLiquidGlass } from './glass-ui.js'
import { wallImages } from './light.mjs'
import { paletteById } from './palettes.mjs'

async function start() {
  const { photos, main, cut, options } = JSON.parse(document.getElementById('data').textContent)
  const canvas = document.querySelector('canvas'),
    nav = document.querySelector('nav'),
    clock = document.querySelector('time')
  const palette = paletteById(options.theme)
  document.documentElement.dataset.theme = palette.id
  for (const [key, value] of Object.entries(palette.css))
    document.documentElement.style.setProperty(key, value)
  const view = new Stage(canvas)
  view.setTheme(palette.id)
  view.setLook(options.look)
  async function decode(src) {
    const img = new Image()
    img.src = src
    await img.decode()
    return img
  }
  view.setPhotos(
    await wallImages(photos, decode),
    main,
    cut ? await decode(cut) : null,
    await decode(photos[main]),
  )
  let time = 2,
    mode = 'frame',
    running = true,
    last = performance.now(),
    paint = 0,
    dirty = true,
    timer,
    wake
  function resize() {
    const scale = Math.min(
      devicePixelRatio,
      mode === 'frame' && options.eco ? 1 : 2,
      Math.sqrt(2400000 / (innerWidth * innerHeight)),
    )
    view.resize(Math.round(innerWidth * scale), Math.round(innerHeight * scale))
    canvas.style.filter = mode === 'frame' && options.night ? 'brightness(.52)' : ''
    dirty = true
  }
  function animate(now) {
    requestAnimationFrame(animate)
    const dt = Math.min(0.5, (now - last) * 0.001)
    last = now
    if (document.hidden) return
    if (running) {
      time += dt
      if (mode === 'film') time %= options.duration
      if (now - paint >= (mode === 'frame' && options.eco ? 1000 / 30 - 1.5 : 15)) dirty = true
    }
    if (!dirty) return
    dirty = false
    paint = now
    view.render(time, mode, options)
  }
  function tick() {
    const d = new Date()
    clock.innerHTML =
      d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) +
      '<small>' +
      d.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }) +
      '</small>'
    clock.style.transform = `translateX(${d.getMinutes() % 8}px)`
  }
  async function stayOn() {
    if (document.hidden || (wake && !wake.released)) return
    try {
      wake = await navigator.wakeLock.request('screen')
    } catch {
      /* Optional on file URLs. */
    }
  }
  const get = (id) => document.getElementById(id)
  function show() {
    clearTimeout(timer)
    nav.hidden = false
    for (const id of ['frame', 'film']) get(id).setAttribute('aria-pressed', id === mode)
    get('play').textContent = running ? '暂停' : '播放'
    clock.hidden = mode !== 'frame' || !options.clock
    timer = setTimeout(() => (nav.hidden = true), 3200)
  }
  for (const id of ['film', 'frame'])
    get(id).onclick = () => {
      mode = id
      time = mode === 'frame' ? 1 : 0
      running = true
      resize()
      show()
    }
  get('play').onclick = () => {
    running = !running
    show()
  }
  get('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      nav.hidden = true
    }
    stayOn()
  }
  canvas.onclick = () => (nav.hidden ? show() : (nav.hidden = true))
  document.onvisibilitychange = stayOn
  window.onresize = resize
  document.querySelector('p').remove()
  resize()
  show()
  initLiquidGlass({ standalone: true })
  tick()
  setInterval(tick, 15000)
  stayOn()
  animate(last)
}
start().catch(() => {
  document.querySelector('p').textContent = '相册打开失败，请在新版浏览器中打开'
})
