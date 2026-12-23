const paths = {
  film: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>',
  layers:
    '<rect x="6" y="3" width="15" height="15" rx="3"/><path d="M3 7v11a3 3 0 0 0 3 3h11M7 14l4-4 4 4 2-2 4 4"/><circle cx="16.5" cy="7.5" r=".9"/>',
  monitor: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M12 18v3m-5 0h10"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  contract: '<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  replay: '<path d="M3 11a9 9 0 1 1 2.3 7M3 4v7h7"/>',
  play: '<path d="M6.8 4.2a1 1 0 0 1 1.5-.85l12 7.8a1 1 0 0 1 0 1.7l-12 7.8a1 1 0 0 1-1.5-.85z" fill="currentColor" stroke="none"/>',
  pause:
    '<g fill="currentColor" stroke="none"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></g>',
  repeat: '<path d="m16 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h14M8 22l-4-4 4-4m13-1v2a3 3 0 0 1-3 3H4"/>',
  tune: '<path d="M3 6h4m4 0h10M3 18h4m4 0h10M3 12h10m4 0h4"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  music:
    '<path d="M9 18V6l11-3v12M9 10l11-3"/><ellipse cx="6" cy="18.5" rx="3" ry="2.5"/><ellipse cx="17" cy="15.5" rx="3" ry="2.5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>',
  magic: '<path d="M3 18 16 5l3 3L6 21zM12 9l3 3M6 3v5M3.5 5.5h5M18 14v6m-3-3h6"/>',
  check: '<path d="m4 12 5 5 11-11"/>',
}
export const $ = (selector) => document.querySelector(selector)
export const $$ = (selector) => [...document.querySelectorAll(selector)]
export const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">${paths[name]}</svg>`
export function initIcons() {
  for (const i of $$('[data-icon]')) i.outerHTML = icon(i.dataset.icon)
}
let toastTimer
export function say(text) {
  const el = $('#toast')
  const host = $('dialog[open]') || document.body
  host.append(el)
  el.textContent = text
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200)
}
export const timeText = (sec) =>
  [Math.floor(sec / 60), Math.floor(sec % 60)].map((x) => String(x).padStart(2, '0')).join(':')
export const progress = (el) =>
  el.style.setProperty('--value', ((+el.value - el.min) / (el.max - el.min)) * 100 + '%')
export function applyTheme(palette) {
  document.documentElement.dataset.theme = palette.id
  const style = document.documentElement.style
  // Drop theme-only overrides (e.g. daylight's --stage-ink) before applying the next palette.
  for (let i = style.length - 1; i >= 0; i--) {
    const key = style[i]
    if (key.startsWith('--')) style.removeProperty(key)
  }
  for (const [key, value] of Object.entries(palette.css)) style.setProperty(key, value)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.css['--ink'])
}
