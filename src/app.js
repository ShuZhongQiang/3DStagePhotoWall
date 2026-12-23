import { Stage } from './stage.mjs'
import { $, $$, icon, initIcons, say, timeText, progress, applyTheme } from './ui.js'
import { paletteById } from './palettes.mjs'
import { wallImages } from './light.mjs'
import { demo, image, store, loadProject, resolve } from './library.js'
import { interactions } from './interactions.js'
import { editor } from './editor.js'
import { Sound, musicPanel } from './music.js'
import { exportPanel } from './export.js'

import { initLiquidGlass } from './glass-ui.js'

initIcons()
const stage = new Stage($('#screen'))
const seek = $('#seek')
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
let reduced = motionQuery.matches
// Reduced motion parks on the settled wall (the ~t=5s state in 15-unit time)
// instead of autoplaying the flash-cut opening. Everyone else starts at 0 and
// sees the complete cold open on every visit.
const stableFilmTime = (duration) => (5 / 15) * duration
const demoProject = demo()
let app = {
  stage,
  project: demoProject,
  time: reduced ? stableFilmTime(demoProject.options.duration) : 0,
  mode: 'film',
  playing: !reduced,
  images: [],
  paused: false,
  reduced,
}
let last = performance.now(),
  lastPaint = 0,
  saveTimer
let dirty = true

function save(immediate = false) {
  clearTimeout(saveTimer)
  const commit = () => {
    saveTimer = null
    store(app.project).catch(() => say('本机空间不足或存储不可用，请备份相册'))
  }
  if (immediate) commit()
  else saveTimer = setTimeout(commit, 350)
}
function resize() {
  const eco = app.mode === 'frame' && app.project.options.eco
  const w = innerWidth,
    h = innerHeight
  const ratio = Math.min(devicePixelRatio, eco ? 1 : 2, Math.sqrt((eco ? 980000 : 3100000) / (w * h)))
  stage.resize(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)))
  dirty = true
}
function syncTheme(id) {
  const palette = paletteById(id)
  stage.setTheme(palette.id)
  applyTheme(palette)
  dirty = true
}
function setTheme(id) {
  app.project.options.theme = paletteById(id).id
  syncTheme(id)
}
// The stage atmosphere changes the print materials, so it rebuilds them once.
function setLook(id) {
  app.project.options.look = id === 'gallery' ? 'gallery' : 'darkroom'
  stage.setLook(app.project.options.look)
  dirty = true
}
async function updatePhotos(project = app.project) {
  const { photos, main } = project
  syncTheme(project.options.theme)
  stage.setLook(project.options.look)
  const images = await wallImages(
    photos.map((item) => item.src),
    image,
  )
  const hero = photos[main].cut ? await image(photos[main].cut) : null
  stage.setPhotos(images, main, hero, await image(photos[main].src))
  app.images = images
  app.project = project
  $('#stack').replaceChildren(
    ...photos
      .slice(0, 3)
      .reverse()
      .map((item) => {
        const img = new Image()
        img.src = resolve(item.src)
        return img
      }),
  )
  $('#count').textContent = photos.length + ' 张照片'
  dirty = true
  syncControls()
}
async function updateHero() {
  const { main, photos } = app.project
  const current = photos[main]
  const hero = current.cut ? await image(current.cut) : null
  if (current === app.project.photos[app.project.main]) {
    stage.setPhotos(app.images, main, hero, await image(current.src))
    dirty = true
  }
}

function syncControls() {
  const {
    mode,
    playing,
    project: { options: o },
  } = app
  document.body.dataset.mode = mode
  for (const b of $$('nav button[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === (app.pendingMode ?? mode))
  const film = mode === 'film'
  $('#loop').hidden = seek.parentNode.hidden = !film
  $('#loop').setAttribute('aria-pressed', o.loop)
  $('#hint').hidden = film
  $('#hint').textContent = mode === 'frame' ? '轻触屏幕显示控制栏' : '拖动旋转 · 点按查看'
  $('#play').innerHTML = icon(playing ? 'pause' : 'play')
  $('#play').classList.toggle('is-playing', playing)
  $('#play').title = (playing ? '暂停' : '播放') + ' (空格)'
  $('#play').setAttribute('aria-label', playing ? '暂停' : '播放')
  $('#total').textContent = timeText(o.duration)
  seek.max = o.duration
  $('#clock').hidden = mode !== 'frame' || !o.clock
  $('#screen').style.filter = mode === 'frame' && o.night ? 'brightness(.52)' : ''
  $('[data-open="music"]').classList.toggle('active', !!app.project.music)
  dirty = true
}
function play(flag) {
  if (flag && app.mode === 'film' && app.time >= app.project.options.duration) app.time = 0
  app.playing = flag
  syncControls()
  syncAudio()
}
function replay() {
  app.time = 0
  stage.resetMotion()
  play(true)
}

function animate(now) {
  requestAnimationFrame(animate)
  const dt = Math.min(0.5, (now - last) * 0.001)
  last = now
  const {
    mode,
    playing,
    paused,
    project: { options: o },
  } = app
  const calm = mode === 'frame'
  if (document.hidden || !app.images.length) return
  if (reduced) {
    // No glide, no easing between zoom steps: jump straight to the target.
    stage.dragVel = 0
    stage.zoom = stage.zoomTarget
  } else {
    if (!stage.dragging && Math.abs(stage.dragVel) > 0.0005) {
      stage.drag += stage.dragVel * dt
      stage.dragVel *= Math.exp(-6 * dt)
      if (Math.abs(stage.dragVel) < 0.001) stage.dragVel = 0
      dirty = true
    }
    if (Math.abs(stage.zoomTarget - stage.zoom) > 0.0005) {
      stage.zoom += (stage.zoomTarget - stage.zoom) * (1 - Math.exp(-12 * dt))
      dirty = true
    } else stage.zoom = stage.zoomTarget
  }
  if (playing && !paused) {
    app.time += dt
    if (mode === 'film' && app.time >= o.duration) {
      if (o.loop) {
        app.time %= o.duration
        syncAudio()
      } else {
        app.time = o.duration
        play(false)
      }
    }
    // 30 fps divides evenly into 60 Hz frames; the small slack keeps the
    // two-frame cadence from slipping to three on timestamp jitter.
    if (now - lastPaint >= (calm && o.eco ? 1000 / 30 - 1.5 : 1000 / 65)) dirty = true
  }
  if (!dirty) return
  dirty = false
  lastPaint = now
  stage.render(app.time, mode, o, reduced)
  if (mode === 'film') {
    seek.value = app.time
    progress(seek)
    $('#now').textContent = timeText(app.time)
  }
}
function pauseUI(v) {
  app.paused = v
  last = performance.now()
  syncAudio()
}
function scrub() {
  app.time = +seek.value
  dirty = true
}
seek.onpointerdown = () => pauseUI(true)
seek.oninput = scrub
seek.onchange = seek.onpointercancel = seek.onpointerup = () => pauseUI(false)
$('#replay').onclick = replay
$('#play').onclick = () => play(!app.playing)
$('#loop').onclick = () => {
  app.project.options.loop = !app.project.options.loop
  syncControls()
  save()
}
addEventListener('resize', resize)
addEventListener('pagehide', () => {
  if (saveTimer) save(true)
})
function syncAudio() {
  app.sound?.sync(app)
}

function dismissLoading() {
  const loading = $('#loading')
  if (!loading || loading.hidden) return
  let done = false
  const finish = () => {
    if (done) return
    done = true
    loading.hidden = true
  }
  loading.addEventListener('transitionend', (e) => {
    if (e.target === loading) finish()
  })
  setTimeout(finish, 520)
  loading.classList.add('leaving')
}
function onMotionChange() {
  reduced = motionQuery.matches
  app.reduced = reduced
  if (reduced) {
    app.playing = false
    stage.dragging = false
    stage.dragVel = 0
    stage.zoom = stage.zoomTarget
    if (app.mode === 'film') app.time = stableFilmTime(app.project.options.duration)
    document.body.classList.remove('quiet')
  } else {
    app.playing = true
    if (app.mode === 'film' && app.time >= app.project.options.duration) app.time = 0
  }
  dirty = true
  syncControls()
  syncAudio()
}
motionQuery.addEventListener?.('change', onMotionChange)

async function boot() {
  let project = demo()
  try {
    const p = await store()
    if (p) project = loadProject(p)
  } catch {
    say('暂未能读取本机相册')
  }
  try {
    await updatePhotos(project)
  } catch {
    await updatePhotos(demo())
    say('相册载入失败，已打开示例')
  }
  if (reduced && app.mode === 'film') app.time = stableFilmTime(app.project.options.duration)
  resize()
  Object.assign(app, {
    save,
    resize,
    setTheme,
    setLook,
    updatePhotos,
    updateHero,
    syncControls,
    play,
    replay,
    pauseUI,
    syncAudio,
    sound: new Sound(),
    musicPanel,
    exportPanel,
    invalidate: () => (dirty = true),
    resetTimer: () => (last = performance.now()),
  })
  interactions(app)
  editor(app)
  initLiquidGlass()
  last = performance.now()
  animate(last)
  dismissLoading()
  document.addEventListener(
    'pointerdown',
    () => {
      syncAudio()
    },
    { once: true },
  )
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('./sw.js').catch(() => say('未能开启离线播放'))
}
boot().catch((e) => {
  console.error(e)
  $('#loading span').textContent = '未能加载相册，请刷新重试'
})
