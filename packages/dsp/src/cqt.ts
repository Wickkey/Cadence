/**
 * Constant-Q transform magnitudes, numerically equivalent to librosa's
 *   librosa.cqt(y, sr, hop_length, fmin, n_bins, bins_per_octave)
 * with its defaults (filter_scale 1, L1-normalized periodic-Hann wavelets,
 * sparsity 0.01, scale=True, tuning 0, centered frames, zero padding).
 * Models trained on librosa features (Keysh, ChordMini) need exactly this.
 *
 * It follows librosa's algorithm step by step (Schörkhuber & Klapuri 2010):
 * optional early downsampling, then per octave (highest first) an STFT with
 * a rectangular window, multiplied by that octave's sparsified FFT filter
 * bank, then halving the signal rate for the next octave; finally every bin
 * is divided by √(its filter length). The only stand-in is the resampler
 * (ours vs soxr_hq), so values agree to within a few thousandths on a log1p
 * scale (see cqt.test.ts).
 */
import { fft } from './fft'
import { decimate } from './resample'

export interface CqtConfig {
  /** Input sample rate (Hz). */
  sampleRate: number
  /** Hop between frames, in input samples; must be divisible by 2^octaves. */
  hop: number
  /** Frequency of bin 0 (Hz). */
  fmin: number
  bins: number
  binsPerOctave: number
}

export interface CqtResult {
  /** |C|, bin-major: row k (frequency bin) is data[k·frames … (k+1)·frames). */
  data: Float32Array
  frames: number
}

// Half-band filter for the per-octave downsampling (librosa uses soxr_hq).
const DECIMATION_TAPS = 63
// scipy's Hann window bandwidth (librosa filters.window_bandwidth('hann')).
const HANN_BANDWIDTH = 1.50018310546875

export function binFrequency(config: CqtConfig, k: number): number {
  return config.fmin * 2 ** (k / config.binsPerOctave)
}

/** Relative bandwidth of an equal-tempered bin (librosa filters._relative_bandwidth). */
function alphaOf(config: CqtConfig): number {
  const r = 2 ** (2 / config.binsPerOctave)
  return (r - 1) / (r + 1)
}

/** Filter length in samples at `sampleRate` (librosa filters.wavelet_lengths). */
function filterLength(config: CqtConfig, k: number, sampleRate: number): number {
  return sampleRate / (alphaOf(config) * binFrequency(config, k))
}

/** How many times librosa halves the rate before the first octave (__early_downsample_count). */
function earlyDownsamples(config: CqtConfig, octaves: number): number {
  const top = binFrequency(config, config.bins - 1)
  const cutoff = top * (1 + (0.5 * HANN_BANDWIDTH * alphaOf(config)))
  const byBandwidth = Math.max(0, Math.ceil(Math.log2(config.sampleRate / 2 / cutoff)) - 1 - 1)
  let twos = 0
  for (let h = config.hop; h > 0 && h % 2 === 0; h /= 2) twos++
  const byHop = Math.max(0, twos - octaves + 1)
  return Math.min(byBandwidth, byHop)
}

/** One octave's sparsified frequency-domain filter bank (librosa __vqt_filter_fft). */
interface FilterBank {
  nFft: number
  /** Per bin: indices and complex values of its non-zero FFT coefficients. */
  rows: { index: Int32Array; re: Float64Array; im: Float64Array }[]
}

const SPARSITY = 0.01

/** librosa filters.wavelet for one bin: phasor over arange(-L//2, L//2), periodic Hann, L1-normalized. */
function wavelet(config: CqtConfig, k: number, sampleRate: number): { re: Float64Array; im: Float64Array } {
  const length = filterLength(config, k, sampleRate)
  const start = Math.floor(-length / 2)
  const n = Math.ceil(length / 2 - start)
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  const omega = (2 * Math.PI * binFrequency(config, k)) / sampleRate
  let l1 = 0
  for (let m = 0; m < n; m++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * m) / n)
    re[m] = w * Math.cos(omega * (start + m))
    im[m] = w * Math.sin(omega * (start + m))
    l1 += Math.hypot(re[m], im[m])
  }
  for (let m = 0; m < n; m++) {
    re[m] /= l1
    im[m] /= l1
  }
  return { re, im }
}

/** Keeps the largest coefficients holding all but `quantile` of the L1 mass (librosa util.sparsify_rows). */
function sparsify(re: Float64Array, im: Float64Array, quantile: number) {
  const n = re.length
  const mags = Float64Array.from({ length: n }, (_, i) => Math.hypot(re[i], im[i]))
  const sorted = Float64Array.from(mags).sort()
  const norm = sorted.reduce((a, b) => a + b, 0)
  let cumulative = 0
  let j = 0
  for (; j < n; j++) {
    cumulative += sorted[j] / norm
    if (!(cumulative < quantile)) break
  }
  const threshold = sorted[Math.min(j, n - 1)]
  const keep: number[] = []
  for (let i = 0; i < n; i++) if (mags[i] >= threshold) keep.push(i)
  return {
    index: Int32Array.from(keep),
    re: Float64Array.from(keep, (i) => re[i]),
    im: Float64Array.from(keep, (i) => im[i]),
  }
}

function buildFilterBank(config: CqtConfig, bins: number[], sampleRate: number, gain: number): FilterBank {
  const filters = bins.map((k) => wavelet(config, k, sampleRate))
  const maxLength = Math.max(...bins.map((k) => filterLength(config, k, sampleRate)))
  const nFft = 2 ** Math.ceil(Math.log2(maxLength))
  const rows = filters.map(({ re, im }, i) => {
    // pad_center into nFft, scale by length / nFft, FFT, keep the positive half.
    const scale = filterLength(config, bins[i], sampleRate) / nFft
    const bufRe = new Float64Array(nFft)
    const bufIm = new Float64Array(nFft)
    const offset = Math.floor((nFft - re.length) / 2)
    for (let m = 0; m < re.length; m++) {
      bufRe[offset + m] = re[m] * scale
      bufIm[offset + m] = im[m] * scale
    }
    fft(bufRe, bufIm)
    const half = nFft / 2 + 1
    const sparse = sparsify(bufRe.subarray(0, half), bufIm.subarray(0, half), SPARSITY)
    for (let j = 0; j < sparse.re.length; j++) {
      sparse.re[j] *= gain
      sparse.im[j] *= gain
    }
    return sparse
  })
  return { nFft, rows }
}

const bankCache = new Map<string, FilterBank>()
function filterBankFor(config: CqtConfig, bins: number[], sampleRate: number, gain: number): FilterBank {
  const key = `${config.fmin}/${config.binsPerOctave}/${bins[0]}-${bins[bins.length - 1]}@${sampleRate}x${gain}`
  let bank = bankCache.get(key)
  if (!bank) {
    bank = buildFilterBank(config, bins, sampleRate, gain)
    bankCache.set(key, bank)
  }
  return bank
}

/** Halves the rate like librosa.resample(..., scale=True): ceil(n/2) samples, energy preserved. */
function halve(signal: Float32Array): Float32Array {
  const down = decimate(signal, 2, DECIMATION_TAPS)
  const out = new Float32Array(Math.ceil(signal.length / 2))
  for (let i = 0; i < down.length; i++) out[i] = down[i] * Math.SQRT2
  return out
}

/** Number of frames librosa produces for `length` input samples (centered frames). */
export function cqtFrameCount(config: CqtConfig, length: number): number {
  return 1 + Math.floor(length / config.hop)
}

/** Constant-Q magnitudes of mono `y` (at config.sampleRate). */
export function cqt(y: Float32Array, config: CqtConfig): CqtResult {
  const octaves = Math.ceil(config.bins / config.binsPerOctave)

  let signal = y
  let rate = config.sampleRate
  let hop = config.hop
  for (let i = earlyDownsamples(config, octaves); i > 0; i--) {
    signal = halve(signal)
    rate /= 2
    hop /= 2
  }
  const baseRate = rate

  // Per octave: an STFT (rectangular window, centered, zero-padded) times the bank.
  const responses: { bins: number[]; frames: number; re: Float64Array; im: Float64Array }[] = []
  for (let octave = 0; octave < octaves; octave++) {
    const top = config.bins - octave * config.binsPerOctave
    const bins = Array.from({ length: Math.min(config.binsPerOctave, top) }, (_, i) => top - Math.min(config.binsPerOctave, top) + i)
    const bank = filterBankFor(config, bins, rate, Math.sqrt(baseRate / rate))
    const { nFft } = bank
    const frames = 1 + Math.floor(signal.length / hop)
    const re = new Float64Array(bins.length * frames)
    const im = new Float64Array(bins.length * frames)
    const bufRe = new Float64Array(nFft)
    const bufIm = new Float64Array(nFft)
    for (let n = 0; n < frames; n++) {
      const origin = n * hop - nFft / 2
      for (let t = 0; t < nFft; t++) {
        const idx = origin + t
        bufRe[t] = idx >= 0 && idx < signal.length ? signal[idx] : 0
        bufIm[t] = 0
      }
      fft(bufRe, bufIm)
      bank.rows.forEach((row, b) => {
        let accRe = 0
        let accIm = 0
        for (let j = 0; j < row.index.length; j++) {
          const f = row.index[j]
          accRe += row.re[j] * bufRe[f] - row.im[j] * bufIm[f]
          accIm += row.re[j] * bufIm[f] + row.im[j] * bufRe[f]
        }
        re[b * frames + n] = accRe
        im[b * frames + n] = accIm
      })
    }
    responses.push({ bins, frames, re, im })
    if (octave < octaves - 1) {
      signal = halve(signal)
      rate /= 2
      hop /= 2
    }
  }

  // Trim every octave to the shortest, then scale by 1/√(filter length at baseRate).
  const frames = Math.min(...responses.map((r) => r.frames))
  const data = new Float32Array(config.bins * frames)
  for (const r of responses) {
    r.bins.forEach((k, b) => {
      const norm = 1 / Math.sqrt(filterLength(config, k, baseRate))
      for (let n = 0; n < frames; n++) {
        data[k * frames + n] = norm * Math.hypot(r.re[b * r.frames + n], r.im[b * r.frames + n])
      }
    })
  }
  return { data, frames }
}
/** Applies `fn` to every value in place (e.g. log1p for Keysh, log(x + 1e-6) for ChordMini). */
export function mapInPlace(values: Float32Array, fn: (x: number) => number): Float32Array {
  for (let i = 0; i < values.length; i++) values[i] = fn(values[i])
  return values
}
