import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { bundlePlayer } from './scripts/player.mjs'

function playerTemplate() {
  return {
    name: 'standalone-player',
    resolveId(id) {
      if (id === 'virtual:album-player') return '\0album-player'
    },
    load(id) {
      if (id === '\0album-player') {
        for (const file of [
          'viewer.js',
          'viewer.html',
          'glass-ui.js',
          'glass-ui.css',
          'vendor/qyin-glass/core.js',
          'vendor/qyin-glass/surface.js',
          'vendor/qyin-glass/button.js',
          'vendor/qyin-glass/tabs.js',
          'vendor/qyin-glass/glass.css',
          'stage.mjs',
          'animation.mjs',
          'cues.mjs',
          'render.mjs',
          'light.mjs',
        ])
          this.addWatchFile('src/' + file)
        return 'export default ' + JSON.stringify(bundlePlayer())
      }
    },
  }
}

// Cache the viewer on first visit. Optional codecs and AI weights are cached on first use.
function offlineViewer() {
  return {
    name: 'album-cache',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle)
      const read = (path) => readFileSync(path, 'utf8')
      const mit = read('LICENSE')
      const notices = [
        '3DStagePhotoWall',
        mit,
        'Three.js',
        read('node_modules/three/LICENSE'),
        'ONNX Runtime Web 1.20.1 | https://github.com/microsoft/onnxruntime',
        mit.replace(/Copyright[^\n]+/, 'Copyright (c) Microsoft Corporation. All rights reserved.'),
        'MODNet | https://github.com/ZHKKKe/MODNet | ONNX weights via @rmbg/model-modnet 0.0.1',
        read('node_modules/flatbuffers/LICENSE.txt'),
        'Mediabunny 1.45.0 | https://github.com/Vanilagy/mediabunny/tree/v1.45.0',
        read('node_modules/mediabunny/LICENSE'),
        'Opening & landing SFX | src/sfx (original procedural synthesis)',
        read('src/sfx/CREDITS.md'),
        read('src/music/CREDITS.md'),
        'Qyin Liquid Glass 3.0.0 | https://github.com/Qyin24/qyin-liquid-glass/tree/v3.0.0',
        read('src/vendor/qyin-glass/LICENSE-MIT'),
      ]
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: notices.join('\n\n') })
      const core = files.filter((name) => !/onnx|ort-|matte|encoder|mediabunny|\.wasm/.test(name))
      const worker = readFileSync('src/offline.js', 'utf8')
      const id = createHash('sha256')
        .update(files.join() + worker + bundle['index.html']?.source)
        .digest('hex')
        .slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source:
          'const VERSION = "orbit-' +
          id +
          '", CORE = ' +
          JSON.stringify(core) +
          ', ASSETS = ' +
          JSON.stringify(files) +
          ';\n' +
          worker,
      })
    },
  }
}

export default defineConfig({
  base: './',
  optimizeDeps: { include: ['onnxruntime-web/wasm', 'mediabunny'] },
  build: { outDir: 'build', target: 'es2020', assetsInlineLimit: 0 },
  worker: { format: 'es' },
  plugins: [playerTemplate(), offlineViewer()],
})
