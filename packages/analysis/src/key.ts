import { pitchClass, type MusicalKey } from '@cadence/music'
import { forEachSpectrum } from '@cadence/dsp'

/**
 * Classic key detection, used as the fallback when the Keysh model can't
 * run (see keysh/detect.ts for the default). A chromagram (energy per pitch class, summed over the song)
 * correlated against the 24 rotated major/minor key profiles of Krumhansl &
 * Kessler (1982). The classic approach; roughly 70–80% right on pop music,
 * with most misses being the relative or a closely related key.
 */

// Krumhansl–Kessler probe-tone ratings, indexed from the tonic.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

const MIN_HZ = 65 // C2
const MAX_HZ = 2100 // ~C7

export interface KeyCandidate {
  key: MusicalKey
  /** Keysh: probability (0–1). Profile method: correlation with the key profile (−1…1). */
  score: number
}

export interface KeyEstimate {
  key: MusicalKey
  /**
   * 0–1. Keysh: the model's calibrated probability for `key`. Profile
   * method: how clearly the best key beats the runner-up. Either way, below
   * 0.5 treat the answer as a guess between the top candidates.
   */
  confidence: number
  /** All 24 keys, best first. */
  candidates: KeyCandidate[]
  /** Share of the music on each pitch class (C … B), summing to 1. */
  chroma: number[]
  /** 'keysh' (neural, default) or 'profile' (classic fallback). */
  method: 'keysh' | 'profile'
}

/**
 * Sums energy per pitch class over the whole signal. Only spectral peaks are
 * counted (harmonics and notes, not broadband noise), and each frame is
 * normalized so loud sections don't outvote quiet ones.
 */
export function chromagram(signal: Float32Array, sampleRate: number, fftSize = 4096): number[] {
  const chroma = new Float64Array(12)
  const binHz = sampleRate / fftSize
  const firstBin = Math.max(1, Math.ceil(MIN_HZ / binHz))
  const lastBin = Math.min(fftSize / 2 - 1, Math.floor(MAX_HZ / binHz))
  // Pitch class of every bin, and how close it sits to that semitone (1 = on it).
  const binClass = new Int8Array(lastBin + 1)
  const binWeight = new Float64Array(lastBin + 1)
  for (let k = firstBin; k <= lastBin; k++) {
    const midi = 69 + 12 * Math.log2((k * binHz) / 440)
    const nearest = Math.round(midi)
    binClass[k] = pitchClass(nearest)
    binWeight[k] = Math.cos(Math.PI * (midi - nearest)) ** 2
  }

  const frame = new Float64Array(12)
  forEachSpectrum(signal, fftSize, fftSize / 2, (mags) => {
    frame.fill(0)
    let total = 0
    for (let k = firstBin; k <= lastBin; k++) {
      const m = mags[k]
      if (m <= mags[k - 1] || m < mags[k + 1]) continue // local peaks only
      const energy = Math.log1p(100 * m) * binWeight[k]
      frame[binClass[k]] += energy
      total += energy
    }
    if (total < 1e-6) return // silence
    for (let p = 0; p < 12; p++) chroma[p] += frame[p] / total
  })

  const sum = chroma.reduce((a, b) => a + b, 0) || 1
  return Array.from(chroma, (v) => v / sum)
}

function correlation(a: number[], b: number[]): number {
  const n = a.length
  const ma = a.reduce((s, v) => s + v, 0) / n
  const mb = b.reduce((s, v) => s + v, 0) / n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return da && db ? num / Math.sqrt(da * db) : 0
}

/** Ranks all 24 keys against a chroma vector. */
export function keyFromChroma(chroma: number[]): KeyEstimate {
  const candidates: KeyCandidate[] = []
  for (let tonic = 0; tonic < 12; tonic++) {
    // Rotate the chroma so the candidate tonic is index 0.
    const rotated = Array.from({ length: 12 }, (_, i) => chroma[(tonic + i) % 12])
    candidates.push({ key: { tonic, mode: 'major' }, score: correlation(rotated, MAJOR_PROFILE) })
    candidates.push({ key: { tonic, mode: 'minor' }, score: correlation(rotated, MINOR_PROFILE) })
  }
  candidates.sort((a, b) => b.score - a.score)
  const [best, second] = candidates
  const confidence = Math.max(0, Math.min(1, ((best.score - second.score) / Math.max(best.score, 1e-6)) * 5))
  return { key: best.key, confidence, candidates, chroma, method: 'profile' }
}

/** Estimates the key of a mono signal (ideally ~11 kHz; see analyze.ts). */
export function detectKey(signal: Float32Array, sampleRate: number): KeyEstimate {
  return keyFromChroma(chromagram(signal, sampleRate))
}
