import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Cross-origin isolation (COOP/COEP) is required for onnxruntime-web's
// multi-threaded WASM backend (SharedArrayBuffer). Without these headers
// inference silently falls back to single-threaded and is much slower.
const crossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  plugins: [react()],
  // Pre-bundling would move onnxruntime-web into node_modules/.vite/deps,
  // where its `new URL('*.wasm', import.meta.url)` lookups can't find the
  // .wasm files that sit next to it in node_modules/onnxruntime-web/dist.
  //
  // signalsmith-stretch stringifies its own functions to build its
  // AudioWorklet module; esbuild's CommonJS wrapping breaks that code, and
  // node creation then hangs forever.
  optimizeDeps: {
    exclude: ['onnxruntime-web', 'signalsmith-stretch'],
  },
  worker: {
    format: 'es',
  },
  server: {
    headers: crossOriginIsolationHeaders,
  },
  preview: {
    headers: crossOriginIsolationHeaders,
  },
})
