import {
  Output,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  Mp4OutputFormat,
  WebMOutputFormat,
  canEncodeVideo,
  canEncodeAudio,
} from 'mediabunny'
import { Stage } from './stage.mjs'

const fps = 30
const nextPaint = () => new Promise((r) => requestAnimationFrame(r))

async function offline(canvas, render, audio, duration, bitrate, signal, progress) {
  const { width, height } = canvas
  const audioOptions = { numberOfChannels: 2, sampleRate: 44100, bitrate: 160000 }
  for (const [v, a, Format] of [
    ['avc', 'aac', Mp4OutputFormat],
    ['vp9', 'opus', WebMOutputFormat],
    ['vp8', 'opus', WebMOutputFormat],
  ]) {
    if (!(await canEncodeVideo(v, { width, height, bitrate }))) continue
    if (audio && !(await canEncodeAudio(a, audioOptions))) continue
    const target = new BufferTarget()
    const format = new Format()
    const output = new Output({ format, target })
    const video = new CanvasSource(canvas, { codec: v, bitrate, keyFrameInterval: 2 })
    output.addVideoTrack(video, { frameRate: fps })
    const track = audio ? new AudioBufferSource({ codec: a, bitrate: audioOptions.bitrate }) : null
    if (track) output.addAudioTrack(track)
    try {
      await output.start()
      const frames = duration * fps
      let last = performance.now()
      for (let i = 0; i < frames; i++) {
        if (signal.aborted) throw new DOMException('取消', 'AbortError')
        render(i / fps)
        await video.add(i / fps, 1 / fps)
        if (performance.now() - last > 90) {
          progress((i / frames) * 0.96)
          await nextPaint()
          last = performance.now()
        }
      }
      if (track) await track.add(audio)
      await output.finalize()
      return new Blob([target.buffer], { type: format.mimeType })
    } catch (error) {
      if (output.state === 'started') await output.cancel().catch(() => {})
      throw error
    }
  }
  return null
}

// Older browsers can record in real time even if WebCodecs is unavailable.
async function realtime(canvas, render, audio, duration, bitrate, signal, progress) {
  if (!window.MediaRecorder || !canvas.captureStream)
    throw Error('当前浏览器不能导出视频，建议使用新版 Chrome 或 Edge')
  const stream = canvas.captureStream(fps)
  let ctx
  try {
    let node
    if (audio) {
      ctx = new AudioContext()
      await ctx.resume()
      const dest = ctx.createMediaStreamDestination()
      node = ctx.createBufferSource()
      node.buffer = audio
      node.connect(dest)
      stream.addTrack(dest.stream.getAudioTracks()[0])
    }
    const mimeType = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    )
    const recorder = new MediaRecorder(stream, { mimeType: mimeType || '', videoBitsPerSecond: bitrate })
    const chunks = []
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onerror = (e) => reject(e.error)
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType.split(';')[0] }))
    })
    const begin = performance.now()
    recorder.start()
    node?.start()
    let t = 0
    while (t < duration && !signal.aborted && recorder.state === 'recording') {
      t = (performance.now() - begin) * 0.001
      render(t)
      progress(t / duration)
      await nextPaint()
    }
    if (recorder.state === 'recording') recorder.stop()
    return await done
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    if (ctx) await ctx.close()
  }
}

export async function encode(app, width, height, audio, signal, progress) {
  const canvas = document.createElement('canvas')
  const view = new Stage(canvas)
  try {
    const { images, project, stage } = app
    const { options: o, main } = project
    const quality = Math.min(width, height) >= 1080 ? 10000000 : 5200000
    // Scenery is rebuilt on resize, so the palette has to be in place first;
    // the print materials are shared with the live stage.
    view.setTheme(o.theme)
    view.look = stage.look
    view.images = images
    view.main = main
    view.cutout = stage.cutout
    view.hasCut = stage.hasCut
    view.original = stage.original
    view.blurred = stage.blurred
    view.tiles = stage.tiles
    view.photo = stage.photo
    view.resize(width, height)
    const render = (t) => view.render(t, 'film', o)
    const params = [canvas, render, audio, o.duration, quality, signal, progress]
    let blob
    try {
      blob = await offline(...params)
    } catch (error) {
      if (signal.aborted) throw error
      console.warn('逐帧编码不可用，改用实时录制', error)
    }
    if (!blob && !signal.aborted) blob = await realtime(...params)
    if (!signal.aborted && !blob?.size) throw Error('视频内容为空，请尝试降低分辨率')
    return blob
  } finally {
    view.dispose()
  }
}
