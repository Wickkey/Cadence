import type { StemName } from '../../lib/constants'

export type SeparationPhase =
  | 'idle'
  | 'decoding'
  | 'downloading-model'
  | 'loading-model'
  | 'separating'
  | 'done'
  | 'error'

export interface SeparationProgress {
  phase: SeparationPhase
  /** 0-1 progress within the current phase. */
  fraction: number
  message: string
}

export type StemBuffers = Record<StemName, AudioBuffer>

/** A single fixed-length, channels-first chunk of PCM ready for the model. */
export interface AudioChunk {
  index: number
  /** [channel][sample] */
  samples: Float32Array[]
  startSample: number
  length: number
}

/** The model's output for one chunk: one Float32Array[channel][sample] per stem. */
export type ChunkStemResult = Record<StemName, Float32Array[]>

export type WorkerRequest =
  | { type: 'load-model'; modelBytes: ArrayBuffer }
  | { type: 'separate-chunk'; chunk: AudioChunk }

export type WorkerResponse =
  | { type: 'model-loaded'; backend: 'webgpu' | 'wasm' }
  | { type: 'chunk-result'; index: number; result: ChunkStemResult }
  | { type: 'error'; message: string }
