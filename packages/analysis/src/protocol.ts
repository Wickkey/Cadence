import type { SongAnalysis } from './analyze'

export interface AnalysisRequest {
  mono: Float32Array
  sampleRate: number
}

export type AnalysisResponse =
  | { type: 'result'; analysis: SongAnalysis }
  | { type: 'error'; message: string }
