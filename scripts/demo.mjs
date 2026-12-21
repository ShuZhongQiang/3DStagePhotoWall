import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { bundlePlayer } from './player.mjs'
import { embedAlbum } from '../src/portable.mjs'
import { defaults } from '../src/options.mjs'

const img = (name) =>
  'data:image/' +
  (name.endsWith('png') ? 'png' : 'jpeg') +
  ';base64,' +
  readFileSync('img/' + name).toString('base64')
const photos = Array.from({ length: 16 }, (_, i) => img(i + 1 + '.jpg'))
mkdirSync('release', { recursive: true })
writeFileSync(
  'release/时光环廊-离线摆台.html',
  embedAlbum(bundlePlayer(), { photos, main: 0, cut: img('one.png'), options: defaults }),
)
