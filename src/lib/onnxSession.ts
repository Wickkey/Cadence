import * as ort from 'onnxruntime-web/webgpu'

// onnxruntime-web's runtime files (.wasm/.mjs) are copied into public/ort/
// by scripts/copy-onnx-wasm.mjs (run on postinstall) since Vite doesn't
// bundle them automatically.
ort.env.wasm.wasmPaths = '/ort/'

export interface DemucsSession {
  session: ort.InferenceSession
  backend: 'webgpu' | 'wasm'
}

/**
 * Creates an onnxruntime-web inference session for the htdemucs model,
 * preferring the WebGPU execution provider and falling back to WASM (which
 * itself uses SIMD + multi-threading when cross-origin isolation is active).
 */
export async function createDemucsSession(
  modelBytes: ArrayBuffer,
): Promise<DemucsSession> {
  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['webgpu'],
      })
      return { session, backend: 'webgpu' }
    } catch {
      // Fall through to WASM.
    }
  }

  const session = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
  })
  return { session, backend: 'wasm' }
}
