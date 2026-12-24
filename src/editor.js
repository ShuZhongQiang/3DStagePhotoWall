import './editor.css'
import { $, $$, icon, progress, say } from './ui.js'
import {
  demo,
  resolve,
  defaults,
  loadProject,
  image,
  compress,
  LIMIT,
  download,
  dataURL,
} from './library.js'
import { cutPortrait } from './matte.js'
import { embedAlbum } from './portable.mjs'
import { palettes } from './palettes.mjs'

export function editor(app) {
  const panel = $('#panel'),
    body = $('#body')
  const submit = (label, id, kind = '') => `<button id="${id}" class="${kind}">${label}</button>`
  const tools = { app, body, range, submit, refresh, switcher, open, select }
  let active,
    editing = 0,
    busy = false
  function refresh() {
    app.syncControls()
    app.resize()
    app.save()
  }
  function range(key, title, min, max, step, format = (v) => Math.round(v * 100) + '%') {
    const el = document.createElement('label')
    el.className = 'range'
    el.innerHTML = `<div class="pair"><span>${title}</span><output></output></div><input type="range" aria-label="${title}" min="${min}" max="${max}" step="${step}">`
    const input = el.querySelector('input')
    const o = app.project.options
    input.value = o[key]
    function update() {
      el.querySelector('output').textContent = format(+input.value)
      progress(input)
    }
    update()
    input.oninput = () => {
      o[key] = +input.value
      update()
      app.invalidate()
      app.save()
    }
    return el
  }
  function switcher(k, label) {
    const el = document.createElement('label')
    el.className = 'switch'
    el.innerHTML = `${label}<input type="checkbox" role="switch" ${app.project.options[k] ? 'checked' : ''}>`
    el.onchange = (e) => {
      app.project.options[k] = e.target.checked
      refresh()
    }
    return el
  }
  function select(parent, values, current, change) {
    for (const [val, label] of values) {
      const b = document.createElement('button')
      b.textContent = label
      b.setAttribute('aria-pressed', val === current)
      b.onclick = () => {
        for (const item of parent.children) item.setAttribute('aria-pressed', item === b)
        change(val)
      }
      parent.append(b)
    }
  }
  function swatches() {
    const current = app.project.options.theme
    const group = document.createElement('div')
    group.className = 'swatches'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', '舞台配色')
    for (const palette of palettes) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'swatch'
      b.title = palette.note
      b.setAttribute('aria-pressed', palette.id === current)
      b.innerHTML = `<span class="chips">${palette.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="name">${palette.name}</span>`
      b.onclick = () => {
        if (app.project.options.theme === palette.id) return
        app.setTheme(palette.id)
        for (const item of group.children) item.setAttribute('aria-pressed', item === b)
        refresh()
      }
      group.append(b)
    }
    return group
  }
  function settings() {
    body.innerHTML = `<section id="look"><h3>舞台氛围</h3><div class="row" id="looks"></div>
      <p>暗房环绕是带空间光、薄雾与动态微尘的电影舞台；极简展厅是安静的美术馆挂画。</p></section>
      <section id="placing"><h3>主角站位</h3><div class="row" id="hero-modes"></div>
      <p>前景特写让半身照也能当主角，照片下缘会延伸出画面，不落在地面上。</p></section>
      <section id="palette"><h3>舞台配色</h3></section>
      <section id="wall"><h3>环绕舞台</h3></section>
      <section id="center"><h3>中心主角</h3></section>
      <section id="stand"><h3>摆台模式</h3></section>
      <section>${submit('恢复默认参数', 'reset', 'wide')}</section>`
    select(
      $('#looks'),
      [
        ['darkroom', '暗房环绕'],
        ['gallery', '极简展厅'],
      ],
      app.project.options.look,
      (v) => {
        app.setLook(v)
        refresh()
      },
    )
    select(
      $('#hero-modes'),
      [
        ['stage', '舞台站立'],
        ['front', '前景特写'],
      ],
      app.project.options.heroMode,
      (v) => {
        app.project.options.heroMode = v
        app.invalidate()
        app.save()
      },
    )
    $('#palette').append(
      swatches(),
      Object.assign(document.createElement('p'), {
        textContent: '换色同步作用于舞台、片头片尾、摆台模式和导出视频。',
      }),
    )
    $('#wall').append(
      range('speed', '旋转速度', 0, 2, 0.05, (x) => x.toFixed(2) + '×'),
      range('rows', '照片层数', 2, 5, 1, (x) => x + ' 层'),
      range('tilt', '倾斜幅度', -1.6, 1.6, 0.05),
      range('glow', '空间光效', 0, 1.5, 0.05),
    )
    $('#center').append(
      range('scale', '主角大小', 0.5, 1.3, 0.01),
      range('offset', '左右位置', -1, 1, 0.01),
    )
    $('#stand').append(
      switcher('cycle', '每 18 秒切换主图'),
      switcher('clock', '日期与时钟'),
      switcher('night', '夜间柔光'),
      switcher('eco', '省电播放'),
    )
    $('#reset').onclick = () => {
      Object.assign(app.project.options, defaults)
      app.setTheme(defaults.theme)
      app.setLook(defaults.look)
      app.stage.resetMotion()
      refresh()
      settings()
    }
  }

  async function task(message, fn, ready) {
    if (busy) return
    busy = true
    const scroll = $('.grid')?.scrollTop || 0
    body.innerHTML = '<p id="message"></p><progress class="gap"></progress>'
    $('#message').textContent = message
    let feedback
    try {
      feedback = await fn()
    } catch (e) {
      feedback = e.message || '处理失败，请换一张照片重试'
    } finally {
      busy = false
    }
    if (active === 'photos' && panel.open) {
      if (ready && !feedback) ready()
      else {
        photos()
        $('.grid').scrollTop = scroll
      }
    }
    if (feedback) say(feedback)
  }
  async function install(p, index = p.main) {
    await app.updatePhotos(p)
    editing = index
    app.save(true)
    if (app.mode === 'film') app.time = app.project.options.duration * 0.32
    app.invalidate()
  }
  function add(files) {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) return say('请选择图片文件')
    return task('正在导入照片…', async () => {
      const p = app.project
      const photos = p.photos.filter((i) => typeof i.src !== 'number')
      const main = photos.indexOf(p.photos[p.main])
      const start = photos.length
      for (const file of list) {
        if (photos.length >= LIMIT) break
        $('#message').textContent = `正在整理照片  ${photos.length - start + 1} / ${list.length}`
        try {
          photos.push(await compress(file))
        } catch {
          /* Skip unsupported images without losing the selection. */
        }
      }
      const added = photos.length - start
      if (!added)
        throw Error(start >= LIMIT ? '相册已满，请先移除部分照片' : '暂不支持这些图片，请试试 JPG 或 PNG')
      await install({ ...p, photos, main: Math.max(0, main) }, start)
      return `已添加 ${added} 张照片` + (added < list.length ? `，跳过 ${list.length - added} 张` : '')
    })
  }
  async function setMain(cut) {
    const photo = app.project.photos[editing]
    if (cut !== undefined) photo.cut = cut
    app.project.main = editing
    await app.updateHero()
    app.save(true)
    if (app.mode === 'frame') app.time = 1
  }

  async function retouch(item) {
    const original = await image(item.src)
    body.innerHTML = `<canvas id="brush"></canvas>
      <p>在图上涂抹，擦除多余背景或恢复原图细节。</p>
      <div class="row gap" id="paint"></div>
      <div class="row gap">${submit('取消', 'back')}${submit('保存修补', 'done', 'primary')}</div>`
    const canvas = $('#brush'),
      ctx = canvas.getContext('2d')
    const w = (canvas.width = original.width),
      h = (canvas.height = original.height)
    canvas.style.width = `min(100%, ${(46 * w) / h}vh)`
    canvas.style.maxHeight = 'none'
    let erase = true
    select(
      $('#paint'),
      [
        [true, '擦除'],
        [false, '恢复'],
      ],
      erase,
      (v) => (erase = v),
    )
    $('#back').onclick = photos
    $('#done').disabled = true
    image(item.cut).then((img) => {
      if (canvas.isConnected) {
        ctx.drawImage(img, 0, 0, w, h)
        $('#done').disabled = false
      }
    })
    let last = null
    function draw(e) {
      const r = canvas.getBoundingClientRect()
      const pos = [((e.clientX - r.x) * w) / r.width, ((e.clientY - r.y) * h) / r.height]
      ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
      ctx.strokeStyle = erase ? 'black' : ctx.createPattern(original, 'no-repeat')
      ctx.lineWidth = (18 * w) / r.width
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(...(last || pos))
      ctx.lineTo(...pos)
      ctx.stroke()
      last = pos
    }
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId)
      last = null
      draw(e)
    }
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) draw(e)
    }
    $('#done').onclick = () => task('保存主图', () => setMain(canvas.toDataURL('image/webp', 0.96)))
  }

  function photos() {
    const { photos: items, main } = app.project
    const item = items[editing]
    const sample = items.every((i) => Number.isInteger(i.src))
    const existing = $('.grid')?.scrollTop || 0
    body.innerHTML = `<section>
      ${submit(icon('plus') + '添加照片', 'add', 'primary wide')}
      <input id="files" type="file" accept="image/*" multiple>
      <p>${sample ? '首次添加会替换示例。' : ''}照片仅保存在本机，最多 ${LIMIT} 张。</p>
      <div class="grid"></div>
      <div id="chosen">
        <img alt="所选照片">
        <div><div class="row">${submit(editing === main ? '当前主图' : '设为主图', 'main')}${submit(icon('trash'), 'delete', 'danger')}</div>
        <div class="row gap">${submit(icon('magic') + (item.cut ? '重新抠图' : '智能抠图'), 'cut')}</div>
        </div>
      </div>
      <div class="row gap">${submit('前移', 'before')}${submit('后移', 'after')}
       ${item.cut ? submit('修补', 'retouch') + submit('用原图', 'clearCut') : ''}</div>
      <p>智能抠图会将所选照片设为主图，在浏览器内完成人物分离。</p>
      </section>
      <section><h3>离线播放</h3>
      ${submit(icon('monitor') + '导出单文件摆台网页', 'standalone', 'wide')}
      <p>HTML 文件含相册照片，传到旧手机用浏览器打开即可静音播放。</p>
      </section>
      <section><h3>相册备份</h3><div class="row">
      ${submit('保存相册文件', 'backup')}${submit('打开相册文件', 'load')}</div>
      <input id="albumFile" type="file" accept=".orbit,.json">
      <p>将 .orbit 文件传到另一台设备，再用此网页打开即可继续播放。</p>
      ${submit('恢复示例相册', 'demo', 'wide gap')}</section>`
    $('#chosen img').src = resolve(item.cut || item.src)
    const grid = $('.grid')
    items.forEach((entry, i) => {
      const b = document.createElement('button')
      b.className = 'thumb'
      b.setAttribute('aria-pressed', editing === i)
      const img = new Image()
      img.alt = '照片 ' + (i + 1)
      img.loading = 'lazy'
      img.src = resolve(entry.src)
      b.append(img)
      if (i === main) b.insertAdjacentHTML('beforeend', '<b>主图</b>')
      b.onclick = () => {
        editing = i
        photos()
      }
      grid.append(b)
    })
    grid.scrollTop = existing
    $('#files').onchange = (e) => add(e.target.files)
    $('#add').onclick = () => $('#files').click()
    $('#main').disabled = editing === main
    $('#main').onclick = () => task('更新主图', () => setMain())
    $('#delete').title = '移除这张照片'
    $('#delete').setAttribute('aria-label', '移除这张照片')
    $('#delete').disabled = items.length === 1
    $('#delete').onclick = () =>
      task('移除照片', () => {
        const photos = items.filter((e) => e !== item)
        return install(
          { ...app.project, photos, main: Math.max(0, photos.indexOf(items[main])) },
          Math.min(editing, photos.length - 1),
        )
      })
    for (const [id, d] of [
      ['#before', -1],
      ['#after', 1],
    ]) {
      $(id).disabled = !items[editing + d]
      $(id).onclick = () =>
        task('调整顺序', () => {
          const photos = items.slice()
          photos.splice(editing, 1)
          photos.splice(editing + d, 0, item)
          return install({ ...app.project, photos, main: photos.indexOf(items[main]) }, editing + d)
        })
    }
    $('#cut').onclick = () => {
      let result
      task(
        '正在本机分离人物，首次使用需加载约 37 MB 的模型和运行库…',
        async () => {
          result = await cutPortrait(await image(item.src))
        },
        () => {
          body.innerHTML = `<img id="matte-preview" alt="抠图预览"><p>确认人物完整后再应用。保存后还可以用画笔修补细节。</p>
          <div class="row gap">${submit('取消', 'reject')}${submit('应用为主图', 'accept', 'primary')}</div>`
          $('#matte-preview').src = result
          $('#reject').onclick = photos
          $('#accept').onclick = () => task('更新主图', () => setMain(result))
        },
      )
    }
    if (item.cut) {
      $('#clearCut').onclick = () => task('恢复原照片', () => setMain(null))
      $('#retouch').onclick = () => retouch(item)
    }
    $('#backup').onclick = () =>
      download(new Blob([JSON.stringify(app.project)], { type: 'application/json' }), '时光环廊.orbit')
    $('#standalone').onclick = () =>
      task('正在打包离线网页…', async () => {
        const player = await import('virtual:album-player')
        const embed = async (src) =>
          typeof src === 'string' && src.startsWith('data:')
            ? src
            : dataURL(await (await fetch(resolve(src))).blob())
        const photos = await Promise.all(items.map((entry) => embed(entry.src)))
        const cut = items[main].cut ? await embed(items[main].cut) : null
        const html = embedAlbum(player.default, { photos, main, cut, options: app.project.options })
        download(new Blob([html], { type: 'text/html;charset=utf-8' }), '时光环廊-离线摆台.html')
      })
    const replace = async (p) => {
      if (
        (!sample || app.project.music || items.some((item) => item.cut && item.cut !== 'demo')) &&
        !confirm('打开新相册将替换本机当前作品。已保存备份并继续吗？')
      )
        return
      await install(p)
      app.syncAudio()
    }
    $('#demo').onclick = () => task('加载示例', () => replace(demo()))
    $('#load').onclick = () => $('#albumFile').click()
    $('#albumFile').onchange = (e) => {
      const f = e.target.files[0]
      if (f)
        task('读取相册…', async () => {
          let p
          try {
            p = loadProject(JSON.parse(await f.text()))
          } catch {
            throw Error('文件无效，请选择时光环廊相册')
          }
          await replace(p)
        })
    }
  }

  function open(tab) {
    if (busy || !app.images.length) return
    active = panel.dataset.tab = tab
    editing = app.project.main
    $('#panel-title').textContent = {
      photos: '照片管理',
      settings: '舞台调节',
      music: '背景音乐',
      export: '导出视频',
    }[tab]
    if (!panel.open) panel.showModal()
    panel._cancelClose?.()
    document.body.classList.remove('quiet')
    body.replaceChildren()
    body.scrollTop = 0
    if (tab === 'photos') photos()
    if (tab === 'settings') settings()
    if (tab === 'music') app.musicPanel(tools)
    if (tab === 'export') app.exportPanel(tools)
    app.pauseUI(tab !== 'settings' && tab !== 'music')
  }
  panel.addEventListener('close', () => {
    app.cancelExport?.()
    app.pauseUI(false)
  })
  for (const button of $$('[data-open]')) button.onclick = () => open(button.dataset.open)
  document.addEventListener('dragover', (e) => {
    e.preventDefault()
    if (!panel.open) $('#drop').hidden = false
  })
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('#drop').hidden = true
  })
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    $('#drop').hidden = true
    if ((panel.open && active !== 'photos') || $('#lightbox').open || busy) return
    open('photos')
    add(e.dataTransfer.files)
  })
}
