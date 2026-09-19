// Vite doesn't bundle onnxruntime-web's .wasm/.mjs runtime files, so we copy
// them into public/ort/ (served at /ort/) at install time. onnxSession.ts
// points ort.env.wasm.wasmPaths at that directory.
import { cp, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const sourceDir = join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist')
const targetDir = join(__dirname, '..', 'public', 'ort')

if (!existsSync(sourceDir)) {
  console.warn('[copy-onnx-wasm] onnxruntime-web dist not found, skipping copy')
  process.exit(0)
}

await mkdir(targetDir, { recursive: true })
await cp(sourceDir, targetDir, { recursive: true })
console.log(`[copy-onnx-wasm] copied onnxruntime-web runtime files to ${targetDir}`)
