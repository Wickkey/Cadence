import type { ChordAnalysis } from './detect'

export interface ChordRequest {
  channels: Float32Array[]
  sampleRate: number
}

export type ChordResponse = { type: 'result'; analysis: ChordAnalysis } | { type: 'error'; message: string }
