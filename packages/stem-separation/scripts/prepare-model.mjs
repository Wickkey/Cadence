// Downloads the htdemucs ONNX model and makes it loadable by onnxruntime-web.
//
// Why a patch is needed: the published export computes the inverse-STFT's
// window-normalization buffer in float64 (`/real_istft/*`: ConstantOfShape →
// ScatterND/Add → Clip → Cast to float32). onnxruntime-web's WASM build omits
// float64 kernels, so session creation fails with "Could not find an
// implementation for ConstantOfShape(9)". That region holds only window sums
// (values ~1), so computing it in float32 is numerically harmless. This script
// converts every float64 constant/cast/tensor type in the graph to float32.
//
// Output: the path given by --out, resolved against the directory npm was run
// from (the repo root's `npm run prepare-model` writes the web app's
// apps/web/public/models/htdemucs-web.onnx). Defaults to ./htdemucs-web.onnx.
// Usage: npm run prepare-model [-- --input path/to/htdemucs.onnx] [--force]
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import onnxProto from 'onnx-proto'

const { onnx } = onnxProto
const DataType = onnx.TensorProto.DataType

const SOURCE_URL =
  'https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx'
const SOURCE_BYTES = 316_446_953

// npm runs workspace scripts inside the package; INIT_CWD is where it was invoked.
const invokedFrom = process.env.INIT_CWD ?? process.cwd()
const outFlag = process.argv.indexOf('--out')
const outputPath = resolve(invokedFrom, outFlag > 0 ? process.argv[outFlag + 1] : 'htdemucs-web.onnx')

async function loadSource() {
  const flag = process.argv.indexOf('--input')
  const localPath = flag > 0 ? process.argv[flag + 1] : null
  if (localPath) {
    console.log(`[prepare-model] reading ${localPath}`)
    return readFileSync(localPath)
  }
  console.log('[prepare-model] downloading htdemucs.onnx (316 MB)…')
  const response = await fetch(SOURCE_URL)
  if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length !== SOURCE_BYTES) {
    throw new Error(`size mismatch: got ${bytes.length} bytes, expected ${SOURCE_BYTES}`)
  }
  return bytes
}

/** Rewrites a float64 TensorProto in place as float32. Returns true if changed. */
function tensorToFloat32(tensor) {
  if (!tensor || tensor.dataType !== DataType.DOUBLE) return false
  let values
  if (tensor.rawData?.length) {
    const raw = tensor.rawData
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
    values = Array.from({ length: raw.byteLength / 8 }, (_, i) => view.getFloat64(i * 8, true))
  } else {
    values = Array.from(tensor.doubleData ?? [])
  }
  const floats = new Float32Array(values)
  tensor.dataType = DataType.FLOAT
  tensor.rawData = new Uint8Array(floats.buffer)
  tensor.doubleData = []
  tensor.floatData = []
  return true
}

function patchGraph(graph, stats) {
  for (const tensor of graph.initializer) if (tensorToFloat32(tensor)) stats.initializers++

  for (const info of [...graph.input, ...graph.output, ...graph.valueInfo]) {
    const tensorType = info.type?.tensorType
    if (tensorType?.elemType === DataType.DOUBLE) {
      tensorType.elemType = DataType.FLOAT
      stats.valueInfos++
    }
  }

  for (const node of graph.node) {
    for (const attr of node.attribute) {
      if (tensorToFloat32(attr.t)) stats.constants++
      if (node.opType === 'Cast' && attr.name === 'to' && Number(attr.i) === DataType.DOUBLE) {
        attr.i = DataType.FLOAT
        stats.casts++
      }
      if (attr.g) patchGraph(attr.g, stats)
      for (const sub of attr.graphs ?? []) patchGraph(sub, stats)
    }
  }
}

if (existsSync(outputPath) && statSync(outputPath).size > 0 && !process.argv.includes('--force')) {
  console.log(`[prepare-model] already present: ${outputPath} (use --force to rebuild)`)
  process.exit(0)
}

const model = onnx.ModelProto.decode(await loadSource())
const stats = { constants: 0, casts: 0, initializers: 0, valueInfos: 0 }
patchGraph(model.graph, stats)
console.log('[prepare-model] float64 → float32:', stats)

mkdirSync(dirname(outputPath), { recursive: true })
writeFileSync(outputPath, onnx.ModelProto.encode(model).finish())
console.log(`[prepare-model] wrote ${outputPath}`)
