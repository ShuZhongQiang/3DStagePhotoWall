import {
  WebGLRenderer,
  Scene,
  Camera,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  RawShaderMaterial,
  CanvasTexture,
  DoubleSide,
  DynamicDrawUsage,
  LinearFilter,
} from 'three'

// Both renderers consume the same projected quads. Points are in viewport-height
// units, with positive depth used for perspective-correct UV interpolation.
export function quad(x, y, w, h) {
  return [
    [x, y, 1],
    [x + w, y, 1],
    [x + w, y + h, 1],
    [x, y + h, 1],
  ]
}
const full = [0, 0, 1, 1]
const corners = [0, 1, 2, 0, 2, 3]

function batch(image) {
  let capacity = 0
  const geometry = new BufferGeometry()
  const map = new CanvasTexture(image)
  map.flipY = false
  if (image.width & (image.width - 1) || image.height & (image.height - 1)) {
    map.generateMipmaps = false
    map.minFilter = LinearFilter
  }
  const material = new RawShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { aspect: { value: 1 }, tex: { value: map } },
    vertexShader: `
    precision highp float;
    uniform float aspect;
    attribute vec3 position;
    attribute vec2 uv;
    attribute vec2 light;
    varying vec2 vUv;
    varying vec2 vLight;
    void main(){
      gl_Position=vec4((position.x*2./aspect-1.)*position.z, (1.-position.y*2.)*position.z, 0., position.z);
      vUv=uv;
      vLight=light;
    }`,
    fragmentShader: `
    precision mediump float;
    uniform sampler2D tex;
    varying vec2 vUv;
    varying vec2 vLight;
    void main(){
      vec4 c=texture2D(tex,vUv);
      gl_FragColor=vec4(c.rgb*vLight.y,c.a*vLight.x);
    }`,
  })
  material.forceSinglePass = true
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  return {
    image,
    mesh,
    update(items, aspect) {
      material.uniforms.aspect.value = aspect
      const count = items.length * 6
      if (count > capacity) {
        if (capacity) geometry.dispose()
        capacity = count > 6 ? Math.max(512, count * 2) : 6
        for (const [key, dim] of [
          ['position', 3],
          ['uv', 2],
          ['light', 2],
        ]) {
          geometry.setAttribute(
            key,
            new BufferAttribute(new Float32Array(capacity * dim), dim).setUsage(DynamicDrawUsage),
          )
        }
      }
      const { position, uv, light } = geometry.attributes
      let n = 0
      for (const { points, rect = full, alpha = 1, bottom = alpha, brightness = 1 } of items) {
        const [u, v, w, h] = rect
        for (const i of corners) {
          const [x, y, z] = points[i]
          position.setXYZ(n, x, y, z)
          uv.setXY(n, i === 0 || i === 3 ? u : u + w, i < 2 ? v : v + h)
          light.setXY(n, i < 2 ? alpha : bottom, brightness)
          n++
        }
      }
      geometry.setDrawRange(0, count)
      position.needsUpdate = uv.needsUpdate = light.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}

class GPU {
  constructor(canvas, gl) {
    this.renderer = new WebGLRenderer({ canvas, context: gl, alpha: false, antialias: true })
    this.scene = new Scene()
    this.camera = new Camera()
    this.batches = new Map()
  }
  resize(w, h) {
    this.renderer.setSize(w, h, false)
    this.aspect = w / h
  }
  render(layers) {
    const live = new Set()
    for (const [name, image, items] of layers) {
      if (!items.length) continue
      live.add(name)
      let b = this.batches.get(name)
      if (b && b.image !== image) {
        this.remove(name)
        b = null
      }
      if (!b) {
        b = batch(image)
        this.batches.set(name, b)
        this.scene.add(b.mesh)
      }
      b.mesh.renderOrder = live.size
      b.update(items, this.aspect)
    }
    for (const name of this.batches.keys()) if (!live.has(name)) this.remove(name)
    this.renderer.render(this.scene, this.camera)
  }
  remove(name) {
    const b = this.batches.get(name)
    this.scene.remove(b.mesh)
    b.dispose()
    this.batches.delete(name)
  }
  dispose() {
    for (const name of this.batches.keys()) this.remove(name)
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

// An affine approximation for browsers with GPU rendering disabled.
class Flat {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d', { alpha: false })
  }
  resize(w, h) {
    this.ctx.canvas.width = w
    this.ctx.canvas.height = h
  }
  render(layers) {
    const ctx = this.ctx,
      H = ctx.canvas.height
    for (const [, image, items] of layers) {
      for (const {
        points: [a, b, c, d],
        rect: [u, v, w, h] = full,
        alpha = 1,
        bottom = alpha,
        brightness = 1,
      } of items) {
        ctx.globalAlpha = Math.min(1, Math.max(0, (alpha + bottom) * 0.5 * brightness))
        ctx.setTransform(
          ((b[0] - a[0] + c[0] - d[0]) * H) / 2,
          ((b[1] - a[1] + c[1] - d[1]) * H) / 2,
          ((d[0] - a[0] + c[0] - b[0]) * H) / 2,
          ((d[1] - a[1] + c[1] - b[1]) * H) / 2,
          ((3 * a[0] + d[0] + b[0] - c[0]) * H) / 4,
          ((3 * a[1] + d[1] + b[1] - c[1]) * H) / 4,
        )
        ctx.drawImage(
          image,
          u * image.width,
          v * image.height,
          w * image.width,
          h * image.height,
          0,
          0,
          1,
          1,
        )
      }
    }
  }
  dispose() {}
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' })
  return gl ? new GPU(canvas, gl) : new Flat(canvas)
}
