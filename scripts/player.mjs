import { buildSync } from 'esbuild'
import { readFileSync } from 'node:fs'

export function bundlePlayer() {
  const result = buildSync({
    entryPoints: ['src/viewer.js'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2019',
    legalComments: 'inline',
  })
  const license = readFileSync('node_modules/three/LICENSE', 'utf8')
  const template = readFileSync('src/viewer.html', 'utf8')
  return template.replace(
    '<!-- player -->',
    () => `<!-- Three.js\n${license} -->\n<script>${result.outputFiles[0].text}</script>`,
  )
}
