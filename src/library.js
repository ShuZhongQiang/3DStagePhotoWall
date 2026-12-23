import cut from '../img/one.png'
import { clamp } from './animation.mjs'
import { surface } from './light.mjs'
import { defaults, LOOKS, HERO_MODES } from './options.mjs'
import { palettes } from './palettes.mjs'
import { GOODBYE } from './cues.mjs'
export { defaults }

const urls = import.meta.glob('../img/*.jpg', { query: '?url', import: 'default', eager: true })
const samples = Array.from({ length: 16 }, (_, i) => urls['../img/' + (i + 1) + '.jpg'])
export const LIMIT = 120
export function demo() {
  return {
    version: 1,
    photos: samples.map((_, i) => ({ src: i, cut: i === 0 ? 'demo' : null })),
    main: 0,
    options: { ...defaults },
    music: { ...GOODBYE },
  }
}
export const resolve = (src) => (Number.isInteger(src) ? samples[src] : src === 'demo' ? cut : src)
export async function image(src) {
  const img = new Image()
  img.src = resolve(src)
  await img.decode()
  return img
}

export async function compress(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = await image(url)
    const factor = Math.min(1, 1600 / Math.max(img.width, img.height))
    const c = surface(Math.max(1, img.width * factor), Math.max(1, img.height * factor))
    c.imageSmoothingQuality = 'high'
    c.drawImage(img, 0, 0, c.canvas.width, c.canvas.height)
    const transparent = file.type === 'image/png' && c.getImageData(0, 0, 1, 1).data[3] === 0
    const src = c.canvas.toDataURL('image/webp', 0.9)
    return { src, cut: transparent ? src : null }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function loadProject(p) {
  const valid = (s) =>
    typeof s === 'string' && /^data:image\/(?:webp|jpeg|png);base64,[a-zA-Z0-9+/=]+$/.test(s)
  if (
    p.version !== 1 ||
    !Array.isArray(p.photos) ||
    !p.photos.length ||
    p.photos.length > LIMIT ||
    !Number.isInteger(p.main) ||
    !p.photos[p.main]
  )
    throw Error('无法识别相册')
  const photos = p.photos.map(({ src, cut }) => {
    if (!((Number.isInteger(src) && samples[src]) || valid(src)) || (cut && cut !== 'demo' && !valid(cut)))
      throw Error('照片格式错误')
    return { src, cut }
  })
  const options = { ...defaults }
  for (const [key, value] of Object.entries(defaults)) {
    const v = p.options?.[key]
    if (typeof value === 'boolean' && typeof v === 'boolean') options[key] = v
  }
  for (const [k, l, h] of [
    ['speed', 0, 2],
    ['tilt', -1.6, 1.6],
    ['rows', 2, 5],
    ['scale', 0.5, 1.3],
    ['offset', -1, 1],
    ['glow', 0, 1.5],
    ['volume', 0, 1],
    ['start', 0, 36000],
  ]) {
    if (Number.isFinite(p.options?.[k])) options[k] = clamp(p.options[k], l, h)
  }
  options.rows = Math.round(options.rows)
  if (palettes.some((item) => item.id === p.options?.theme)) options.theme = p.options.theme
  if (LOOKS.includes(p.options?.look)) options.look = p.options.look
  if (HERO_MODES.includes(p.options?.heroMode)) options.heroMode = p.options.heroMode
  if ([15, 30].includes(p.options?.duration)) options.duration = p.options.duration
  let music = null
  if (
    typeof p.music?.src === 'string' &&
    (p.music.src === 'piano' || p.music.src === GOODBYE.src || /^data:audio\/[\w.+-]+;base64,[a-zA-Z0-9+/=]+$/.test(p.music.src))
  ) {
    music = p.music.src === GOODBYE.src ? { ...GOODBYE } : { src: p.music.src, name: String(p.music.name).slice(0, 120) }
  }
  return { version: 1, main: p.main, photos, options, music }
}

let connection
export async function store(value, key = 'current') {
  connection ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('time-orbit', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('local')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const db = await connection
  return new Promise((resolve, reject) => {
    const tx = db.transaction('local', value ? 'readwrite' : 'readonly')
    const table = tx.objectStore('local')
    const req = value ? table.put(value, key) : table.get(key)
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error)
  })
}

export function download(blob, name) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function dataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
