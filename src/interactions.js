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

  // Dialogs enter with a keyframe and leave with a matching exit animation.
  // Wrapping close() routes backdrop, Escape, cancel and lightbox closers
  // through the same exit, and reopening cancels a close still in flight.
  for (const modal of [viewer, panel]) {
    const nativeClose = modal.close.bind(modal)
    let timer = 0,
      onEnd = null
    const cancel = () => {
      clearTimeout(timer)
      timer = 0
      if (onEnd) {
        modal.removeEventListener('animationend', onEnd)
        onEnd = null
      }
      modal.classList.remove('closing')
    }
    const finish = () => {
      cancel()
      nativeClose()
    }
    const closeAnimated = () => {
      if (!modal.open || modal.classList.contains('closing')) return
      modal.classList.add('closing')
      if (app.reduced) return finish()
      onEnd = (e) => {
        if (e.target === modal) finish()
      }
      modal.addEventListener('animationend', onEnd)
      timer = setTimeout(finish, 320)
    }
    modal._cancelClose = cancel
    modal.close = closeAnimated
    modal.addEventListener('cancel', (e) => {
      e.preventDefault()
      closeAnimated()
    })
  }

  function display(index) {
    const photos = app.project.photos
    shown = (index + photos.length) % photos.length
    $('#lightbox img').src = resolve(photos[shown].src)
    $('#lightbox span').textContent = shown + 1 + ' / ' + photos.length
    viewer._cancelClose?.()
    if (!viewer.open) {
      app.pauseUI(true)
      viewer.showModal()
    }
    document.body.classList.remove('quiet')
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
    const auto =
      (app.mode === 'frame' || app.mode === 'film') &&
      !immersive &&
      !panel.open &&
      !viewer.open &&
      app.playing
    if (auto) idle = setTimeout(hideChrome, app.mode === 'film' ? 2800 : 3800)
  }
  function hideChrome() {
    if (app.playing && !panel.open && !viewer.open && !immersive)
      document.body.classList.add('quiet')
  }
  function reveal() {
    clearTimeout(hide)
    if (immersive) {
      leave.hidden = false
      hide = setTimeout(() => (leave.hidden = true), 2200)
    } else {
      clearTimeout(idle)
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
  function applyMode(next) {
    app.mode = next
    app.time = next === 'frame' ? 3 : 0
    stage.resetMotion()
    app.play(true)
    app.resize()
    wakeScreen()
    if (next === 'frame') say('摆台播放中，轻触画面可唤出控制栏')
  }
  let switchToken = 0
  const modeButtons = $$('nav button[data-mode]')
  function reflectMode(next) {
    for (const button of modeButtons)
      button.setAttribute('aria-pressed', button.dataset.mode === next)
  }
  for (const b of modeButtons)
    b.onclick = async () => {
      const next = b.dataset.mode
      if (app.pendingMode === next) return schedule()
      const token = ++switchToken
      const curtain = $('#curtain')
      // In-flight requests are navigation intent, not the rendered mode.
      // Qyin reads aria-pressed synchronously after dispatching this click.
      // A second click back to the currently visible mode cancels the fade.
      if (app.mode === next) {
        app.pendingMode = undefined
        reflectMode(next)
        curtain?.classList.remove('on')
        return schedule()
      }
      app.pendingMode = next
      reflectMode(next)
      if (app.reduced || !curtain) {
        app.pendingMode = undefined
        applyMode(next)
        return schedule()
      }
      curtain.classList.add('on')
      await new Promise((resolve) => setTimeout(resolve, 230))
      if (token !== switchToken) return
      app.pendingMode = undefined
      applyMode(next)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (token === switchToken) curtain.classList.remove('on')
        }),
      )
      schedule()
    }
  document.addEventListener('pointerdown', () => {
    if (quiet()) document.body.classList.remove('quiet')
    schedule()
  })
  document.addEventListener('pointermove', () => {
    if (immersive) reveal()
    else if (quiet()) reveal()
    else schedule()
  })
  panel.addEventListener('close', schedule)
  addEventListener('keydown', (e) => {
    // A segmented navigation key already handled by Qyin must not also seek the stage.
    if (e.defaultPrevented) return
    if (quiet() && e.key !== 'Escape') reveal()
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
    if (e.code === 'Home') {
      app.replay()
      schedule()
    }
    if (e.target.tagName !== 'INPUT' && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      const dir = e.key === 'ArrowRight' ? 1 : -1
      if (app.mode === 'film') {
        app.time = clamp(app.time + dir, 0, app.project.options.duration)
        app.syncAudio()
      } else {
        // Keyboard steps are deliberate: drop any glide instead of inheriting it.
        stage.dragVel = 0
        stage.drag += dir * 0.18
      }
      app.invalidate()
    }
  })
  const touches = new Map()
  let moved, startX, startY, oldDistance, startedQuiet, lastMoveAt = 0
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
      stage.dragging = true
      stage.dragVel = 0
      lastMoveAt = performance.now()
    }
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size > 1) {
      oldDistance = distance()
      stage.dragVel = 0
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
      if (oldDistance > 0) {
        const next = clamp((stage.zoomTarget * d) / oldDistance, 0.72, 1.48)
        stage.zoomTarget = next
        if (app.reduced) stage.zoom = next
      }
      oldDistance = d
    } else {
      const delta = (dx / innerWidth) * 1.95
      stage.drag += delta
      if (!app.reduced && delta) {
        const now = performance.now()
        const elapsed = Math.max(8, now - lastMoveAt) / 1000
        // Light smoothing so a single jittery sample does not define the glide.
        stage.dragVel = clamp(stage.dragVel * 0.35 + (delta / elapsed) * 0.65, -14, 14)
        lastMoveAt = now
      }
    }
    app.invalidate()
  }
  function release(e, cancelled = false) {
    touches.delete(e.pointerId)
    if (touches.size) {
      oldDistance = 0
      return
    }
    stage.dragging = false
    if (cancelled || app.reduced || performance.now() - lastMoveAt > 90) stage.dragVel = 0
  }
  canvas.onpointercancel = (e) => release(e, true)
  canvas.onpointerup = (e) => {
    release(e)
    if (moved || touches.size) return
    stage.dragVel = 0
    if (startedQuiet || app.mode === 'frame') return reveal()
    const index = stage.hit(e.clientX / innerHeight, e.clientY / innerHeight)
    if (index !== undefined) display(index)
    else {
      app.play(!app.playing)
      schedule()
    }
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    const next = clamp(stage.zoomTarget * Math.exp(-e.deltaY * 0.00085), 0.72, 1.48)
    stage.zoomTarget = next
    if (app.reduced) stage.zoom = next
    app.invalidate()
  }
  for (const id of ['#play', '#replay']) $(id).addEventListener('click', schedule)
  schedule()
}
