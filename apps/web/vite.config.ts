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
  // @huggingface/transformers (Whisper) ships onnxruntime-web inside it and
  // is loaded lazily from a worker; pre-bundling it on first use would also
  // force a page reload mid-session.
  //
  // signalsmith-stretch stringifies its own functions to build its
  // AudioWorklet module; esbuild's CommonJS wrapping breaks that code, and
  // node creation then hangs forever.
  optimizeDeps: {
    exclude: ['onnxruntime-web', 'signalsmith-stretch', '@huggingface/transformers'],
  },
  worker: {
    format: 'es',
  },
  server: {
    headers: crossOriginIsolationHeaders,
    // NO_HMR=1 turns off live reload, e.g. for long automated browser tests
    // that would otherwise restart when files change.
    hmr: process.env.NO_HMR ? false : undefined,
  },
  preview: {
    headers: crossOriginIsolationHeaders,
  },
})
