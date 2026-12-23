import { $, icon, say } from './ui.js'
import { download } from './library.js'

export function exportPanel({ app, body, submit, select, refresh }) {
  let aspect = 'portrait',
    quality = 1080
  const {
    project: { options, music },
  } = app
  const ac = new AbortController()
  let url, blob
  app.cancelExport = () => {
    ac.abort()
    if (url) URL.revokeObjectURL(url)
    app.cancelExport = null
  }
  body.innerHTML = `<section><h3>视频画幅</h3><div class="row" id="ratios"></div></section>
    <section><h3>清晰度</h3><div class="row" id="quality"></div></section>
    <section><h3>电影时长</h3><div class="row" id="duration"></div>
      <label class="switch gap">包含音乐与音效<input id="with-audio" type="checkbox" role="switch" ${music ? 'checked' : 'disabled'}></label>
      <small id="sound-label"></small></section>
    <section>${submit(icon('download') + '生成视频', 'encode', 'wide primary')}
    <p id="size"></p><p>将从电影片头开始，无界面、无水印。优先生成 MP4，部分浏览器使用 WebM。</p></section>`
  const dims = () => {
    const long = Math.round((quality * 16) / 9)
    return aspect === 'portrait'
      ? [quality, long]
      : aspect === 'landscape'
        ? [long, quality]
        : [quality, quality]
  }
  const describe = () =>
    ($('#size').textContent = dims().join(' × ') + ' 像素 · ' + options.duration + ' 秒 · 30 帧/秒')
  select(
    $('#ratios'),
    [
      ['portrait', '9:16 竖屏'],
      ['landscape', '16:9 横屏'],
      ['square', '1:1 方形'],
    ],
    aspect,
    (v) => {
      aspect = v
      describe()
    },
  )
  for (const b of $('#ratios').children) b.className = 'format'
  select(
    $('#quality'),
    [
      [720, '720p 高清'],
      [1080, '1080p 全高清'],
    ],
    quality,
    (v) => {
      quality = v
      describe()
    },
  )
  select(
    $('#duration'),
    [
      [15, '15 秒'],
      [30, '30 秒'],
    ],
    options.duration,
    (v) => {
      if (app.mode === 'film') app.time = (app.time / options.duration) * v
      options.duration = v
      refresh()
      describe()
    },
  )
  describe()
  $('#sound-label').textContent = music
    ? music.name + ' · 取消勾选仅保留片头与落位音效'
    : '当前无配乐 · 导出仍含片头与落位音效'
  $('#encode').onclick = async () => {
    const withMusic = $('#with-audio').checked
    body.innerHTML = `<section><h3 id="status">正在准备画面…</h3><progress value="0" max="1"></progress>
    <p>请保持页面在前台，完成后可以预览并下载。</p>${submit('取消生成', 'cancel', 'wide gap')}</section>`
    $('#cancel').onclick = () => $('#panel').close()
    const update = (n) => {
      if (ac.signal.aborted) return
      $('#status').textContent = '正在生成视频  ' + Math.floor(n * 100) + '%'
      $('#body progress').value = n
    }
    try {
      const { encode } = await import('./encoder.js')
      const track = await app.sound.mix(app.project, options.duration, { bgm: withMusic })
      if (ac.signal.aborted) return
      blob = await encode(app, ...dims(), track, ac.signal, update)
      if (ac.signal.aborted) return
      url = URL.createObjectURL(blob)
      const suffix = blob.type.includes('mp4') ? 'mp4' : 'webm'
      const name = '时光环廊-' + options.duration + 's.' + suffix
      body.innerHTML = `<h3>视频已生成</h3><video controls loop playsinline></video>
       <p>${suffix.toUpperCase()} · ${dims().join(' × ')} · ${(blob.size / 1048576).toFixed(1)} MB</p>
       ${submit(icon('download') + '保存视频', 'save-movie', 'wide primary gap')}
       ${submit('重新设置', 'again', 'wide gap')}`
      $('#body video').src = url
      $('#save-movie').onclick = () => download(blob, name)
      $('#again').onclick = () => {
        app.cancelExport()
        exportPanel({ app, body, submit, select, refresh })
      }
    } catch (e) {
      if (ac.signal.aborted) return
      console.error(e)
      app.cancelExport()
      exportPanel({ app, body, submit, select, refresh })
      say('生成失败，请尝试 720p 或在桌面 Chrome 中导出')
    }
  }
}
