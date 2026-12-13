/**
 * Chord recognition with ChordMini's BTC model (Bi-directional Transformer
 * for Chord recognition, continual-learning checkpoint; github.com/ptnghia-j/
 * ChordMini, DAFx 2026), exported to ONNX. 170 chords: 12 roots × 14
 * qualities, plus "no chord" and "unknown". Code and checkpoint: MIT.
 */
import { mixToMono, resample } from '@cadence/dsp'
import { decodeChords, toSegments, type ChordSegment } from './decode'
import { CHORDMINI_CQT, chordFeatures, FRAME_SECONDS } from './features'

export const CHORD_MODEL_ID = 'chordmini-btc-cl@aa6e3a8'

type Ort = typeof import('onnxruntime-web/webgpu')
type Session = import('onnxruntime-web/webgpu').InferenceSession

let model: Promise<{ ort: Ort; session: Session }> | null = null

function loadModel(): Promise<{ ort: Ort; session: Session }> {
  model ??= (async () => {
    const ort = await import('onnxruntime-web/webgpu')
    ort.env.wasm.numThreads = 1 // small model; avoids spawning helper workers
    const response = await fetch(new URL('./model/chordmini-btc.onnx', import.meta.url))
    if (!response.ok) throw new Error(`Chord model: HTTP ${response.status}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    return { ort, session: await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }) }
  })()
  model.catch(() => (model = null))
  return model
}

export interface ChordAnalysis {
  /** Chord changes, no gaps, covering the song. */
  segments: ChordSegment[]
  /** Class index (0–169) per frame, before segmenting. */
  frames: Int16Array
  frameSeconds: number
}

/** Recognizes chords in PCM channels at any sample rate. */
export async function recognizeChords(channels: Float32Array[], sampleRate: number): Promise<ChordAnalysis> {
  const mono = mixToMono(channels)
  const y = resample(mono, sampleRate, CHORDMINI_CQT.sampleRate)
  const { data, frames } = chordFeatures(y)
  const { ort, session } = await loadModel()
  let labels = await decodeChords(data, frames, CHORDMINI_CQT.bins, async (batch, size) => {
    const out = await session.run({ features: new ort.Tensor('float32', batch, [size, 108, CHORDMINI_CQT.bins]) })
    return out.logits.data as Float32Array
  })
  // Like ChordMini: no frames past the end of the audio.
  const maxFrames = Math.floor(y.length / CHORDMINI_CQT.sampleRate / FRAME_SECONDS)
  if (maxFrames > 0 && labels.length > maxFrames) labels = labels.slice(0, maxFrames)
  return { segments: toSegments(labels, FRAME_SECONDS), frames: labels, frameSeconds: FRAME_SECONDS }
}
