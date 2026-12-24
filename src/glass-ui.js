// Qyin Liquid Glass 3.0.0 (MIT), project-local balanced integration.
// The stage is a WebGL final framebuffer; never read it after presentation or
// capture successive screenshots. Qyin supplies layered clear optics and springs
// over the live composited scene, with no extra backdrop blur pass.
import './vendor/qyin-glass/core.js'
import './vendor/qyin-glass/surface.js'
import './vendor/qyin-glass/button.js'
import './vendor/qyin-glass/tabs.js'

export function initLiquidGlass({ standalone = false } = {}) {
  const q = window.QyinGlass
  const media = matchMedia('(max-width: 780px) and (min-height: 551px)')
  const accessibility = [
    matchMedia('(prefers-contrast: more)'),
    matchMedia('(prefers-reduced-transparency: reduce)'),
    matchMedia('(forced-colors: active)'),
  ]
  const bindings = new Map()
  const bind = (el, type, options) => {
    if (!el || bindings.has(el)) return
    const handle = q[type](el, options)
    bindings.set(el, handle)
  }
  const unbind = el => {
    bindings.get(el)?.destroy()
    bindings.delete(el)
  }
  // One Workbench schema-3 material for every glass lens, including the
  // surface behind the buttons. Different gestures do not imply different glass.
  const material = { material: 0, opacity: .38, clarity: .94, reflection: 'subtle', frost: 0 }
  const surface = { ...material, shine: .82, smoothing: .50,
    interactive: false, glint: false, nesting: 'through' }
  const crystal = { ...material, shine: .82, contentMotion: 'subtle',
    isolatePress: true, nesting: 'through', stretch: .72, elasticity: .75 }
  const nav = document.querySelector('nav')
  const footer = document.querySelector('footer.chrome')
  const groups = [...document.querySelectorAll('footer .player,footer .tools')]
  const panel = document.getElementById('panel')
  const selected = () => [...nav.querySelectorAll('[data-mode]')].findIndex(b => b.getAttribute('aria-pressed') === 'true')
  function theme() {
    q.configure({ theme: document.documentElement.dataset.theme === 'daylight' ? 'light' : 'dark',
      quality: 'auto', backdrop: null, ...material, damping: 1.08,
      release: .9, follow: .9, shine: .85 })
  }
  function syncButtons() {
    if (accessibility.some(m => m.matches)) return
    // Photo thumbnails remain actual unfiltered photographs (their glass
    // frame is CSS only). Binding every thumbnail would allocate a canvas
    // per image. Every real action button uses QyinGlass.
    for (const [el, handle] of [...bindings]) {
      if (handle.type === 'button' && !el.isConnected) unbind(el)
    }
    for (const el of document.querySelectorAll('button:not(.thumb)')) {
      if (!standalone && nav.contains(el)) continue
      const decorated = el.classList.contains('format')
      bind(el, 'button', { ...crystal, wrapText: true, play: el.id === 'play',
        // Aspect ratio glyph is an actual CSS pseudo-element; preserve it.
        ...(decorated ? { isolatePress: false, keepHostPaint: true } : {}),
        ...(el.classList.contains('swatch') ? { contentMotion: 'fixed' } : {}) })
    }
  }
  function sync() {
    if (accessibility.some(m => m.matches)) {
      for (const el of [...bindings.keys()]) unbind(el)
      document.documentElement.classList.remove('liquid-glass')
      return
    }
    document.documentElement.classList.add('liquid-glass')
    theme()
    if (standalone) {
      bind(nav, 'surface', surface)
    } else {
      // A critically damped selection lens tracks the committed navigation
      // intent immediately, while only the stage cross-fades asynchronously.
      bind(nav, 'tabs', { ...crystal, shine: .75, damping: 1.18,
        items: '[data-mode]', getSelected: selected,
        keyboard: true, tabMode: 'original', highlight: false, inset: 4 })
      if (media.matches) {
        groups.forEach(unbind)
        bind(footer, 'surface', surface)
      } else {
        unbind(footer)
        groups.forEach(el => bind(el, 'surface', surface))
      }
      if (panel) bind(panel, 'surface', surface)
      bind(document.getElementById('lightbox'), 'surface', surface)
      bind(document.getElementById('toast'), 'surface', surface)
    }
    syncButtons()
    q.refresh()
  }
  const themeObserver = new MutationObserver(theme)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const stateObserver = new MutationObserver(() => {
    q.get(nav)?.sync?.()
    q.refresh()
  })
  if (!standalone) stateObserver.observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] })
  // Bind late-created music/photo/export/settings buttons and dispose detached ones.
  const buttonObserver = new MutationObserver(records => {
    const hasButton = n => n.nodeType === 1 && (n.matches('button') || n.querySelector('button'))
    if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(hasButton))) syncButtons()
  })
  buttonObserver.observe(document.body, { childList: true, subtree: true })
  const panelObserver = new MutationObserver(() => { syncButtons(); q.refresh() })
  if (panel) panelObserver.observe(panel, { attributes: true, attributeFilter: ['open'] })
  for (const mq of [media, ...accessibility]) mq.addEventListener?.('change', sync)
  addEventListener('pagehide', e => {
    if (e.persisted) return
    themeObserver.disconnect();stateObserver.disconnect();panelObserver.disconnect();buttonObserver.disconnect()
    for (const mq of [media, ...accessibility]) mq.removeEventListener?.('change', sync)
    for (const el of [...bindings.keys()]) unbind(el)
  })
  sync()
}