/**
 * Key detection with Keysh (github.com/dmckean44/keysh, model
 * keysh-162k-20261207): a 162k-weight pitch-equivariant CNN over a
 * constant-Q spectrogram. Published score on GiantSteps+ (club music, never
 * trained on): 78.3% exact, 83.2 MIREX-weighted, on par with Mixed In Key 11.
 *
 * Licences: Keysh's code is MIT; this is a port of its preprocessing. The
 * model weights (keysh-162k.onnx) are CC BY-NC-SA 4.0 — non-commercial use,
 * with attribution, share-alike. See MODEL-LICENSE.txt and the package README.
 */
import type { MusicalKey } from '@cadence/music'
import type { KeyCandidate, KeyEstimate } from '../key'
import { resample } from '@cadence/dsp'
import { KEYSH_CQT, keyshFrames } from './frames'
import { excerpts } from './excerpts'

export const KEYSH_MODEL_ID = 'keysh-162k-20261207'
/** The bundled model's calibration: key logits are divided by this before softmax. */
const TEMPERATURE = 0.9

type Ort = typeof import('onnxruntime-web/webgpu')
type Session = import('onnxruntime-web/webgpu').InferenceSession

let session: Promise<{ ort: Ort; session: Session }> | null = null

/** Loads onnxruntime-web and the 0.7 MB model once per worker. */
function loadModel(): Promise<{ ort: Ort; session: Session }> {
  session ??= (async () => {
    const ort = await import('onnxruntime-web/webgpu')
    // A tiny model: one thread avoids spawning helper workers.
    ort.env.wasm.numThreads = 1
    const response = await fetch(new URL('./keysh-162k.onnx', import.meta.url))
    if (!response.ok) throw new Error(`Keysh model: HTTP ${response.status}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    return { ort, session: await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }) }
  })()
  session.catch(() => (session = null))
  return session
}

function softmax(values: ArrayLike<number>, temperature = 1): number[] {
  const scaled = Array.from(values, (v) => v / temperature)
  const max = Math.max(...scaled)
  const exps = scaled.map((v) => Math.exp(v - max))
  const sum = exps.reduce((a, b) => a + b, 0)
  return exps.map((v) => v / sum)
}

/** Keysh's 24 outputs: C major … B major, then C minor … B minor. */
function keyAt(index: number): MusicalKey {
  return { tonic: index % 12, mode: index < 12 ? 'major' : 'minor' }
}

/**
 * Estimates the key of a mono signal with Keysh. Confidence is the model's
 * (calibrated) probability for the chosen key.
 */
export async function detectKeyKeysh(mono: Float32Array, sampleRate: number): Promise<KeyEstimate> {
  // Spectrograms per excerpt (each ≥ 1 s), joined back to back in time.
  const parts = excerpts(mono, sampleRate)
    .map((x) => resample(x, sampleRate, KEYSH_CQT.sampleRate))
    .filter((x) => x.length >= KEYSH_CQT.sampleRate)
    .map((x) => keyshFrames(x))
  if (parts.length === 0) throw new Error('Keysh needs at least 1 s of audio')
  const total = parts.reduce((n, p) => n + p.frames, 0)
  const bins = KEYSH_CQT.bins
  const input = new Float32Array(bins * total)
  let offset = 0
  for (const { data, frames } of parts) {
    for (let k = 0; k < bins; k++) input.set(data.subarray(k * frames, (k + 1) * frames), k * total + offset)
    offset += frames
  }

  const { ort, session: model } = await loadModel()
  const outputs = await model.run({ x: new ort.Tensor('float32', input, [1, 1, bins, total]) })
  const probabilities = softmax(outputs.key24.data as Float32Array, TEMPERATURE)
  const chroma = outputs.amount12 ? softmax(outputs.amount12.data as Float32Array) : new Array(12).fill(1 / 12)

  const candidates: KeyCandidate[] = probabilities
    .map((score, i) => ({ key: keyAt(i), score }))
    .sort((a, b) => b.score - a.score)
  return { key: candidates[0].key, confidence: candidates[0].score, candidates, chroma, method: 'keysh' }
}
