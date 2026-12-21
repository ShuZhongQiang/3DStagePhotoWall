import { surface } from './light.mjs'

export async function cutPortrait(source) {
  const w = source.width,
    h = source.height
  const ratio = Math.min(416 / Math.min(w, h), 704 / Math.max(w, h))
  const aligned = (x) => Math.max(32, Math.round((x * ratio) / 32) * 32)
  const width = aligned(w),
    height = aligned(h)
  const ctx = surface(width, height)
  ctx.drawImage(source, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height)
  const rgba = pixels.data
  const worker = new Worker(new URL('./matte-worker.js', import.meta.url), { type: 'module' })
  let timer
  try {
    const { mask, coverage } = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('处理超时，请换用较新的设备')), 60000)
      worker.onerror = () => reject(Error('此浏览器暂不支持本地抠图'))
      worker.onmessage = ({ data }) => {
        if (data.error) {
          console.warn(data.error)
          reject(Error('模型加载失败，请联网重试或使用原图'))
        } else resolve(data)
      }
      worker.postMessage({ rgba, width, height }, [rgba.buffer])
    })
    if (coverage < 0.015 || coverage > 0.985) throw Error('未能分离人物，建议换一张主体清晰的照片')
    const alpha = ctx.createImageData(width, height)
    for (let i = 0; i < mask.length; i++) alpha.data[4 * i + 3] = mask[i]
    ctx.putImageData(alpha, 0, 0)
    const result = surface(w, h)
    result.drawImage(source, 0, 0)
    result.imageSmoothingQuality = 'high'
    result.globalCompositeOperation = 'destination-in'
    result.drawImage(ctx.canvas, 0, 0, w, h)
    return result.canvas.toDataURL('image/webp', 0.96)
  } finally {
    clearTimeout(timer)
    worker.terminate()
  }
}
