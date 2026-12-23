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
  const license = readFileSync('node_modules/three/LICENSE', 'utf8') + '\nQyin Liquid Glass 3.0.0\n' + readFileSync('src/vendor/qyin-glass/LICENSE-MIT','utf8')
  const glass = ['src/vendor/qyin-glass/glass.css','src/glass-ui.css'].map(path => readFileSync(path, 'utf8')).join('\n')
  const template = readFileSync('src/viewer.html', 'utf8').replace('</head>', () => '<style>' + glass + '</style></head>')
  return template.replace(
    '<!-- player -->',
    () => `<!-- Three.js\n${license} -->\n<script>${result.outputFiles[0].text}</script>`,
  )
}
