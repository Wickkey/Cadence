import { forEachSpectrum } from '@cadence/dsp'

/**
 * Tempo (BPM) detection: an onset-strength envelope (how much new energy
 * appears in each ~6 ms frame) whose autocorrelation peaks at the beat
 * period. A log-Gaussian preference around 120 BPM (Ellis 2007) and harmonic
 * reinforcement reduce the classic double/half-tempo errors, and the result
 * is folded into 80–160 BPM, where most pop sits. Whether a song "is" 70 or
 * 140 is often genuinely ambiguous, so apps should offer a ½× / 2× fix.
 */
export const MIN_BPM = 60
export const MAX_BPM = 200
/** Results are doubled/halved into [FOLD_MIN_BPM, 2 × FOLD_MIN_BPM). */
export const FOLD_MIN_BPM = 80
const PRIOR_CENTER_BPM = 120
const PRIOR_WIDTH_OCTAVES = 1

export interface TempoEstimate {
  /** Beats per minute, to 0.1. */
  bpm: number
  /** 0–1: how much the winning period stands out. */
  confidence: number
}

/**
 * Spectral-flux onset envelope: the sum of increases in log-magnitude
 * across frequency, frame to frame, with the local average removed.
 * Returns the envelope and its frame rate.
 */
export function onsetEnvelope(
  signal: Float32Array,
  sampleRate: number,
  fftSize = 512,
  hop = 64,
): { envelope: Float64Array; frameRate: number } {
  const frames = Math.max(0, Math.floor((signal.length - fftSize) / hop) + 1)
  const envelope = new Float64Array(frames)
  let previous: Float64Array | null = null
  forEachSpectrum(signal, fftSize, hop, (mags, frame) => {
    const logMags = new Float64Array(mags.length)
    for (let k = 0; k < mags.length; k++) logMags[k] = Math.log1p(1000 * mags[k])
    if (previous) {
      let flux = 0
      for (let k = 1; k < mags.length; k++) {
        const rise = logMags[k] - previous[k]
        if (rise > 0) flux += rise
      }
      envelope[frame] = flux
    }
    previous = logMags
  })

  // Remove the slowly varying level (≈1 s moving average), keep the rises.
  const frameRate = sampleRate / hop
  const half = Math.round(frameRate / 2)
  const prefix = new Float64Array(frames + 1)
  for (let i = 0; i < frames; i++) prefix[i + 1] = prefix[i] + envelope[i]
  const out = new Float64Array(frames)
  for (let i = 0; i < frames; i++) {
    const a = Math.max(0, i - half)
    const b = Math.min(frames, i + half + 1)
    out[i] = Math.max(0, envelope[i] - (prefix[b] - prefix[a]) / (b - a))
  }
  return { envelope: out, frameRate }
}

function autocorrelation(x: Float64Array, maxLag: number): Float64Array {
  const ac = new Float64Array(maxLag + 1)
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = lag; i < x.length; i++) sum += x[i] * x[i - lag]
    ac[lag] = sum / (x.length - lag)
  }
  return ac
}

/** Linear interpolation into an array at a fractional index. */
function at(ac: Float64Array, index: number): number {
  const i = Math.floor(index)
  if (i < 0 || i + 1 >= ac.length) return 0
  const f = index - i
  return ac[i] * (1 - f) + ac[i + 1] * f
}

/** Estimates tempo from an onset envelope. */
export function tempoFromEnvelope(envelope: Float64Array, frameRate: number): TempoEstimate {
  const minLag = Math.floor((60 * frameRate) / MAX_BPM)
  const maxLag = Math.ceil((60 * frameRate) / MIN_BPM)
  const ac = autocorrelation(envelope, maxLag * 4 + 2)
  if (ac[0] <= 0) return { bpm: 0, confidence: 0 }

  // Score each candidate period by its own peak plus its multiples (a true
  // beat period also repeats at 2× and 4×), weighted by the tempo prior.
  const scores = new Float64Array(maxLag + 2)
  let bestLag = minLag
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * frameRate) / lag
    const prior = Math.exp(-0.5 * (Math.log2(bpm / PRIOR_CENTER_BPM) / PRIOR_WIDTH_OCTAVES) ** 2)
    scores[lag] = prior * (ac[lag] + 0.5 * at(ac, 2 * lag) + 0.25 * at(ac, 4 * lag))
    if (scores[lag] > scores[bestLag]) bestLag = lag
  }

  // Parabolic interpolation around the winning lag for sub-frame precision.
  let lag = bestLag
  if (bestLag > minLag && bestLag < maxLag) {
    const [a, b, c] = [scores[bestLag - 1], scores[bestLag], scores[bestLag + 1]]
    const denom = a - 2 * b + c
    if (denom < 0) lag = bestLag + (0.5 * (a - c)) / denom
  }

  let mean = 0
  for (let l = minLag; l <= maxLag; l++) mean += scores[l]
  mean /= maxLag - minLag + 1
  const confidence = Math.max(0, Math.min(1, 1 - mean / scores[bestLag]))
  let bpm = (60 * frameRate) / lag
  while (bpm < FOLD_MIN_BPM) bpm *= 2
  while (bpm >= 2 * FOLD_MIN_BPM) bpm /= 2
  return { bpm: Math.round(bpm * 10) / 10, confidence }
}

/** Estimates the tempo of a mono signal (ideally ~11 kHz; see analyze.ts). */
export function detectTempo(signal: Float32Array, sampleRate: number): TempoEstimate {
  const { envelope, frameRate } = onsetEnvelope(signal, sampleRate)
  return tempoFromEnvelope(envelope, frameRate)
}
