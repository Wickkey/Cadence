import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// The content script: one classic (IIFE) file injected into youtube.com.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/content/index.ts'),
      formats: ['iife'],
      name: 'CadenceContent',
      fileName: () => 'content.js',
    },
  },
})
