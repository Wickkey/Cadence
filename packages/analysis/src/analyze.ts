import { detectKey, type KeyEstimate } from './key'
import { detectKeyKeysh } from './keysh/detect'
import { decimate, decimationFactor } from '@cadence/dsp'
import { detectTempo, type TempoEstimate } from './tempo'

export interface SongAnalysis {
  key: KeyEstimate
  tempo: TempoEstimate
}

/** Working rate for analysis: plenty for chroma (≤2 kHz) and onsets. */
export const ANALYSIS_SAMPLE_RATE = 11025

/**
 * Key (classic profile method) and tempo of a mono signal, synchronously.
 * Pure and DOM-free; used by tests and as the fallback. Apps should use
 * analyzeSong, which detects the key with Keysh.
 */
export function analyzeSamples(mono: Float32Array, sampleRate: number): SongAnalysis {
  const factor = decimationFactor(sampleRate, ANALYSIS_SAMPLE_RATE)
  const signal = decimate(mono, factor)
  const rate = sampleRate / factor
  return { key: detectKey(signal, rate), tempo: detectTempo(signal, rate) }
}

/**
 * Key with Keysh (falling back to the profile method if the model can't
 * load or run) and tempo. Runs inside the analysis worker.
 */
export async function analyzeSamplesWithModel(mono: Float32Array, sampleRate: number): Promise<SongAnalysis> {
  const factor = decimationFactor(sampleRate, ANALYSIS_SAMPLE_RATE)
  const signal = decimate(mono, factor)
  const rate = sampleRate / factor
  const tempo = detectTempo(signal, rate)
  try {
    return { key: await detectKeyKeysh(mono, sampleRate), tempo }
  } catch (error) {
    console.warn('[analysis] Keysh unavailable, using the profile method', error)
    return { key: detectKey(signal, rate), tempo }
  }
}
