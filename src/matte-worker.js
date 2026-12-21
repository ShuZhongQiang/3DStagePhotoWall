import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import first from '@rmbg/model-modnet/modnet-1.onnx?url'
import second from '@rmbg/model-modnet/modnet-2.onnx?url'
import third from '@rmbg/model-modnet/modnet-3.onnx?url'
import wasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import mjs from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url'

env.wasm.numThreads = 1
env.wasm.wasmPaths = {
  wasm: new URL(wasm, self.location.href).href,
  mjs: new URL(mjs, self.location.href).href,
}
self.onmessage = async ({ data: { rgba, width, height } }) => {
  try {
    const parts = await Promise.all(
      [first, second, third].map(async (path) => {
        const r = await fetch(new URL(path, self.location.href))
        if (!r.ok) throw Error('Missing model data')
        return r.blob()
      }),
    )
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
    const session = await InferenceSession.create(bytes, { executionProviders: ['wasm'] })
    const n = width * height
    const input = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) {
      input[i] = rgba[i * 4] / 127.5 - 1
      input[i + n] = rgba[i * 4 + 1] / 127.5 - 1
      input[i + 2 * n] = rgba[i * 4 + 2] / 127.5 - 1
    }
    const result = await session.run({ input: new Tensor('float32', input, [1, 3, height, width]) })
    const output = result.output.data
    const mask = new Uint8ClampedArray(n)
    let coverage = 0
    for (let i = 0; i < n; i++) {
      const alpha = Math.max(0, Math.min(1, (output[i] - 0.07) / 0.9))
      mask[i] = alpha * 255
      coverage += alpha
    }
    await session.release()
    self.postMessage({ mask, coverage: coverage / n }, [mask.buffer])
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
