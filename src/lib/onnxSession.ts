import type * as Ort from 'onnxruntime-web/webgpu'

export type OrtModule = typeof Ort

/**
 * Loads onnxruntime-web on demand.
 *
 * It must stay a dynamic import so production builds put it in its own chunk.
 * Its WASM backend starts helper threads by re-launching *its own file* as a
 * worker (`new Worker(import.meta.url)`); if it were bundled into
 * demucs.worker.ts, each thread would boot our worker instead and session
 * creation would hang.
 *
 * No `ort.env.wasm.wasmPaths`: this build bundles its JS glue and locates its
 * .wasm via `new URL(..., import.meta.url)`, which Vite serves in dev and
 * emits as an asset in production. (Pointing wasmPaths at a /public folder
 * breaks in dev: Vite refuses to `import()` files from /public.) Requires
 * onnxruntime-web to be excluded from dep pre-bundling — see vite.config.ts.
 */
export async function loadOrt(): Promise<OrtModule> {
  const ort = await import('onnxruntime-web/webgpu')
  // The default caps WASM at 4 threads; separation is CPU-bound and runs in
  // its own worker, so use every core (needs cross-origin isolation, set in
  // vite.config.ts / vercel.json / public/_headers).
  if (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) {
    ort.env.wasm.numThreads = navigator.hardwareConcurrency
  }
  return ort
}

export interface DemucsSession {
  ort: OrtModule
  session: Ort.InferenceSession
  backend: 'webgpu' | 'wasm'
}

/**
 * Creates an onnxruntime-web inference session for the htdemucs model,
 * preferring the WebGPU execution provider and falling back to WASM (which
 * itself uses SIMD + multi-threading when cross-origin isolation is active).
 */
export async function createDemucsSession(modelBytes: ArrayBuffer): Promise<DemucsSession> {
  const ort = await loadOrt()
  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['webgpu'],
      })
      return { ort, session, backend: 'webgpu' }
    } catch (error) {
      console.warn('[onnxSession] WebGPU unavailable, falling back to WASM', error)
    }
  }

  const session = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
  })
  return { ort, session, backend: 'wasm' }
}
