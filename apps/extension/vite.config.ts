import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// The panel: an extension page (panel.html) shown in an iframe on YouTube.
// Relative asset URLs, because it's served from chrome-extension://<id>/.
export default defineConfig({
  plugins: [react()],
  base: './',
  root: resolve(__dirname, 'src/panel'),
  publicDir: resolve(__dirname, 'public'),
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    // No inlined data: URLs: extension pages' security policy blocks some.
    assetsInlineLimit: 0,
    rollupOptions: { input: resolve(__dirname, 'src/panel/panel.html') },
  },
  worker: { format: 'es' },
})
