export function embedAlbum(template, album) {
  const data = JSON.stringify(album).replace(/</g, '\\u003c')
  return template.replace('ALBUM_CONTENT', () => data)
}
