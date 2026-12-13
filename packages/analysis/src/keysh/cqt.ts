/**
 * Constant-Q spectrogram, numerically equivalent to
 *   librosa.cqt(y, sr=22050, hop_length=4096, fmin=41.2, n_bins=144, bins_per_octave=24)
 * (librosa 0.11 defaults: filter_scale 1, L1-normalized periodic-Hann
 * wavelets, scale=True), which is the input Keysh was trained on.
 *
 * librosa computes it octave by octave, halving the sample rate each time
 * (Schörkhuber & Klapuri 2010). Working through its scaling, every bin ends
 * up as
 *   |C[k, n]| = sqrt(L_k) · |Σ_t w_k[t] · y[n·hop + t]|
 * where L_k is the filter length at 22,050 Hz and w_k the L1-normalized
 * filter at whatever rate that octave is computed at. That is what this does,
 * with the same per-octave downsampling (our resampler stands in for soxr).
 *
 * Differences from librosa (see cqt.test.ts): ~0.003 mean on the log1p
 * scale. The largest (≤0.05) are leakage next to strong tones, because
 * librosa also drops each filter's smallest 1% of frequency-domain
 * coefficients ("sparsity"); and the first/last frames, where the two
 * resamplers' edge transients differ.
 */
import { decimate } from '../resample'

export const CQT_SAMPLE_RATE = 22050
export const CQT_HOP = 4096
export const CQT_BINS = 144
export const CQT_BINS_PER_OCTAVE = 24
export const CQT_FMIN = 41.2

// Half-band filter for the per-octave downsampling (librosa uses soxr_hq).
const DECIMATION_TAPS = 63
const OCTAVES = Math.ceil(CQT_BINS / CQT_BINS_PER_OCTAVE)
// Relative bandwidth of an equal-tempered bin (librosa filters._relative_bandwidth).
const ALPHA = (2 ** (2 / CQT_BINS_PER_OCTAVE) - 1) / (2 ** (2 / CQT_BINS_PER_OCTAVE) + 1)

export function binFrequency(k: number): number {
  return CQT_FMIN * 2 ** (k / CQT_BINS_PER_OCTAVE)
}

/** Filter length in samples at `sampleRate` (librosa filters.wavelet_lengths). */
function filterLength(k: number, sampleRate: number): number {
  return sampleRate / (ALPHA * binFrequency(k))
}

interface Filter {
  /** Offset of the first tap relative to the frame centre. */
  start: number
  re: Float64Array
  im: Float64Array
}

/** librosa filters.wavelet: phasor over arange(-L//2, L//2), periodic Hann, L1-normalized. */
function makeFilter(k: number, sampleRate: number): Filter {
  const length = filterLength(k, sampleRate)
  const start = Math.floor(-length / 2)
  const n = Math.ceil(length / 2 - start)
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  const omega = (2 * Math.PI * binFrequency(k)) / sampleRate
  let l1 = 0
  for (let m = 0; m < n; m++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * m) / n)
    const t = start + m
    re[m] = w * Math.cos(omega * t)
    im[m] = w * Math.sin(omega * t)
    l1 += Math.hypot(re[m], im[m])
  }
  for (let m = 0; m < n; m++) {
    re[m] /= l1
    im[m] /= l1
  }
  return { start, re, im }
}

const filterCache = new Map<string, Filter>()
function filterFor(k: number, sampleRate: number): Filter {
  const key = `${k}@${sampleRate}`
  let f = filterCache.get(key)
  if (!f) {
    f = makeFilter(k, sampleRate)
    filterCache.set(key, f)
  }
  return f
}

/** Number of frames librosa produces for `length` samples at 22,050 Hz (centered frames). */
export function cqtFrameCount(length: number): number {
  return 1 + Math.floor(length / CQT_HOP)
}

/**
 * log1p(|CQT|) of mono audio at 22,050 Hz, as Keysh's input: [CQT_BINS][frames],
 * returned bin-major in one Float32Array (row k = bin k).
 */
export function keyshFrames(y: Float32Array): { data: Float32Array; frames: number } {
  const frames = cqtFrameCount(y.length)
  const data = new Float32Array(CQT_BINS * frames)
  // librosa first decimates once (to 11,025 Hz), then halves per octave.
  let signal = decimate(y, 2, DECIMATION_TAPS)
  let rate = CQT_SAMPLE_RATE / 2
  let hop = CQT_HOP / 2
  for (let octave = 0; octave < OCTAVES; octave++) {
    const top = CQT_BINS - octave * CQT_BINS_PER_OCTAVE
    const bottom = Math.max(0, top - CQT_BINS_PER_OCTAVE)
    for (let k = bottom; k < top; k++) {
      const { start, re, im } = filterFor(k, rate)
      const gain = Math.sqrt(filterLength(k, CQT_SAMPLE_RATE))
      for (let n = 0; n < frames; n++) {
        const centre = n * hop
        let accRe = 0
        let accIm = 0
        const first = Math.max(0, -(centre + start))
        const last = Math.min(re.length, signal.length - (centre + start))
        for (let m = first; m < last; m++) {
          const v = signal[centre + start + m]
          accRe += v * re[m]
          accIm += v * im[m]
        }
        data[k * frames + n] = Math.log1p(gain * Math.hypot(accRe, accIm))
      }
    }
    if (octave < OCTAVES - 1) {
      signal = decimate(signal, 2, DECIMATION_TAPS)
      rate /= 2
      hop /= 2
    }
  }
  return { data, frames }
}
