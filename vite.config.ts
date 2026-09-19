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
