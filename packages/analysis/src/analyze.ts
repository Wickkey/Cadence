import { detectKey, type KeyEstimate } from './key'
import { decimate, decimationFactor } from './resample'
import { detectTempo, type TempoEstimate } from './tempo'

export interface SongAnalysis {
  key: KeyEstimate
  tempo: TempoEstimate
}

/** Working rate for analysis: plenty for chroma (≤2 kHz) and onsets. */
export const ANALYSIS_SAMPLE_RATE = 11025

/**
 * Runs key and tempo detection on a mono signal, synchronously. Pure and
 * DOM-free, so it runs in a Worker (see analyzeSong) or in tests. About a
 * second of CPU for a 3-minute song.
 */
export function analyzeSamples(mono: Float32Array, sampleRate: number): SongAnalysis {
  const factor = decimationFactor(sampleRate, ANALYSIS_SAMPLE_RATE)
  const signal = decimate(mono, factor)
  const rate = sampleRate / factor
  return { key: detectKey(signal, rate), tempo: detectTempo(signal, rate) }
}
