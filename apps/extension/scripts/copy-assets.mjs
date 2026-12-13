// Copies files the extension serves as-is into dist/:
// - vendor/SignalsmithStretch.mjs: loaded untouched by the content script and
//   used as its AudioWorklet module (the library can't be bundled; see
//   packages/audio-engine/src/pitchShifter.ts);
// - models/htdemucs-web.onnx: the separation model (from the web app's
//   public/models, created by `npm run prepare-model`), if present.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = resolve(here, '../dist')
const require = createRequire(import.meta.url)

mkdirSync(resolve(dist, 'vendor'), { recursive: true })
// The ES module build (require.resolve would pick the CommonJS one).
const stretchDir = dirname(require.resolve('signalsmith-stretch'))
copyFileSync(resolve(stretchDir, 'SignalsmithStretch.mjs'), resolve(dist, 'vendor/SignalsmithStretch.mjs'))

const model = resolve(here, '../../web/public/models/htdemucs-web.onnx')
if (existsSync(model)) {
  mkdirSync(resolve(dist, 'models'), { recursive: true })
  const target = resolve(dist, 'models/htdemucs-web.onnx')
  if (!existsSync(target) || statSync(target).size !== statSync(model).size) copyFileSync(model, target)
  console.log('[extension] copied the separation model')
} else {
  console.warn('[extension] no separation model: run `npm run prepare-model` first (stems will be unavailable)')
}
