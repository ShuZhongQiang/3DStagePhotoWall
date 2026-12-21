import { $, $$, say } from './ui.js'
import { clamp } from './animation.mjs'
import { resolve } from './library.js'

export function interactions(app) {
  const { stage } = app,
    canvas = stage.canvas
  const viewer = $('#lightbox'),
    panel = $('#panel'),
    leave = $('#leave')
  let shown = 0,
    wake = null,
    idle,
    hide,
    immersive = false
  const quiet = () => document.body.classList.contains('quiet')

  function display(index) {
    const photos = app.project.photos
    shown = (index + photos.length) % photos.length
    $('#lightbox img').src = resolve(photos[shown].src)
    $('#lightbox span').textContent = shown + 1 + ' / ' + photos.length
    if (!viewer.open) {
      app.pauseUI(true)
      viewer.showModal()
    }
  }
  viewer.onclose = () => {
    app.pauseUI(false)
    schedule()
  }
  $('#prev').onclick = () => display(shown - 1)
  $('#next').onclick = () => display(shown + 1)
  let downX = 0
  viewer.onpointerdown = (e) => (downX = e.clientX)
  viewer.onpointerup = (e) => {
    const d = e.clientX - downX
    if (Math.abs(d) > 55) display(shown - Math.sign(d))
  }
  for (const modal of [viewer, panel]) {
    modal.querySelector('.close').onclick = () => modal.close()
    modal.onclick = (e) => {
      if (e.target !== modal) return
      const r = modal.getBoundingClientRect()
      if (
        modal === viewer ||
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        modal.close()
    }
  }

  function schedule() {
    clearTimeout(idle)
    if (app.mode === 'frame' && !immersive && !panel.open && !viewer.open && app.playing)
      idle = setTimeout(() => {
        if (!panel.open && !viewer.open) document.body.classList.add('quiet')
      }, 3800)
  }
  function reveal() {
    clearTimeout(hide)
    if (immersive) {
      leave.hidden = false
      hide = setTimeout(() => (leave.hidden = true), 2200)
    } else {
      document.body.classList.remove('quiet')
      schedule()
    }
  }
  async function full(on) {
    immersive = on
    document.body.classList.toggle('quiet', on)
    leave.hidden = !on
    reveal()
    try {
      if (on) await document.documentElement.requestFullscreen?.()
      else if (document.fullscreenElement) await document.exitFullscreen()
    } catch {
      if (on) say('已隐藏控件，轻触屏幕可退出')
    }
  }
  $('#fullscreen').onclick = () => full(true)
  leave.onclick = () => full(false)
  document.onfullscreenchange = () => {
    if (!document.fullscreenElement && immersive) full(false)
  }
  function clock() {
    const now = new Date()
    $('#clock time').textContent = now.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    $('#clock span').textContent = now.toLocaleDateString('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    })
    $('#clock').style.transform =
      `translate(${(now.getMinutes() % 7) * 2}px,${(now.getMinutes() % 5) * 3}px)`
  }
  clock()
  setInterval(clock, 15000)
  async function wakeScreen() {
    if (app.mode !== 'frame' || document.hidden) {
      await wake?.release().catch(() => {})
      wake = null
      return
    }
    if (wake && !wake.released) return
    try {
      wake = await navigator.wakeLock.request('screen')
      if (app.mode !== 'frame') await wake.release()
    } catch {
      say('浏览器未能保持常亮，可在设备中延长锁屏时间')
    }
  }
  document.addEventListener('visibilitychange', () => {
    wakeScreen()
    app.syncAudio()
    app.resetTimer()
  })
  for (const b of $$('[data-mode]'))
    b.onclick = () => {
      if (app.mode !== b.dataset.mode) {
        app.mode = b.dataset.mode
        app.time = app.mode === 'film' ? 0 : 3
        stage.zoom = 1
        stage.drag = 0
        app.play(true)
        app.resize()
        wakeScreen()
        if (app.mode === 'frame') say('摆台播放中，轻触画面可唤出控制栏')
      }
      schedule()
    }
  document.addEventListener('pointerdown', schedule)
  document.addEventListener('pointermove', () => {
    if (immersive) reveal()
    else schedule()
  })
  panel.addEventListener('close', schedule)
  addEventListener('keydown', (e) => {
    if (viewer.open) {
      if (['ArrowRight', 'ArrowLeft'].includes(e.key)) display(shown + (e.key === 'ArrowRight' ? 1 : -1))
      return
    }
    if (panel.open) return
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault()
      app.play(!app.playing)
      schedule()
    }
    if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey) full(!immersive)
    if (e.code === 'Escape' && quiet()) full(false)
    if (e.code === 'Home') app.replay()
    if (e.target.tagName !== 'INPUT' && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      const dir = e.key === 'ArrowRight' ? 1 : -1
      if (app.mode === 'film') {
        app.time = clamp(app.time + dir, 0, app.project.options.duration)
        app.syncAudio()
      } else stage.drag += dir * 0.18
      app.invalidate()
    }
  })
  const touches = new Map()
  let moved, startX, startY, oldDistance, startedQuiet
  const distance = () => {
    const [a, b] = touches.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  canvas.onpointerdown = (e) => {
    if (!touches.size) {
      startX = e.clientX
      startY = e.clientY
      moved = false
      startedQuiet = quiet()
    }
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size > 1) {
      oldDistance = distance()
      moved = true
    }
  }
  canvas.onpointermove = (e) => {
    const pos = touches.get(e.pointerId)
    if (!pos) return
    const dx = e.clientX - pos.x
    pos.x = e.clientX
    pos.y = e.clientY
    moved ||= Math.hypot(e.clientX - startX, e.clientY - startY) > 5
    if (!moved) return
    if (touches.size > 1) {
      const d = distance()
      if (oldDistance > 0) stage.zoom = clamp((stage.zoom * d) / oldDistance, 0.72, 1.48)
      oldDistance = d
    } else stage.drag += (dx / innerWidth) * 1.95
    app.invalidate()
  }
  canvas.onpointercancel = (e) => touches.delete(e.pointerId)
  canvas.onpointerup = (e) => {
    touches.delete(e.pointerId)
    if (moved || touches.size) return
    if (startedQuiet || app.mode === 'frame') return reveal()
    const index = stage.hit(e.clientX / innerHeight, e.clientY / innerHeight)
    if (index !== undefined) display(index)
    else app.play(!app.playing)
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    stage.zoom = clamp(stage.zoom * Math.exp(-e.deltaY * 0.00085), 0.72, 1.48)
    app.invalidate()
  }
}
