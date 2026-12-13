/** Averages channels into one mono signal. */
export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0].slice()
  const length = Math.min(...channels.map((c) => c.length))
  const mono = new Float32Array(length)
  for (const channel of channels) {
    for (let i = 0; i < length; i++) mono[i] += channel[i]
  }
  for (let i = 0; i < length; i++) mono[i] /= channels.length
  return mono
}

/** Blackman-windowed sinc low-pass kernel with `taps` taps and cutoff `cutoff` (fraction of the input rate). */
function lowpassKernel(taps: number, cutoff: number): Float64Array {
  const half = Math.floor(taps / 2)
  const kernel = new Float64Array(taps)
  let sum = 0
  for (let i = 0; i < taps; i++) {
    const x = i - half
    const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x)
    const blackman =
      0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1))
    kernel[i] = sinc * blackman
    sum += kernel[i]
  }
  for (let i = 0; i < taps; i++) kernel[i] /= sum
  return kernel
}

/**
 * Decimates by an integer `factor` with a windowed-sinc low-pass filter
 * (only the kept samples are computed). Amplitude is preserved.
 */
export function decimate(signal: Float32Array, factor: number, taps = 63): Float32Array {
  if (factor <= 1) return signal
  const half = Math.floor(taps / 2)
  const kernel = lowpassKernel(taps, 0.45 / factor)
  const out = new Float32Array(Math.floor(signal.length / factor))
  for (let o = 0; o < out.length; o++) {
    const center = o * factor
    let acc = 0
    for (let k = 0; k < taps; k++) {
      const idx = center + k - half
      if (idx >= 0 && idx < signal.length) acc += signal[idx] * kernel[k]
    }
    out[o] = acc
  }
  return out
}

/** The integer decimation factor that brings `sampleRate` closest to `target`. */
export function decimationFactor(sampleRate: number, target: number): number {
  return Math.max(1, Math.round(sampleRate / target))
}

/**
 * Resamples to any rate with a windowed-sinc interpolator (for downsampling,
 * the kernel is widened to low-pass below the new Nyquist). Integer ratios
 * take the cheaper `decimate` path.
 */
export function resample(signal: Float32Array, from: number, to: number, halfWidth = 32): Float32Array {
  if (from === to) return signal
  const ratio = from / to
  if (Number.isInteger(ratio)) return decimate(signal, ratio, 4 * halfWidth - 1)
  return resampleRange(signal, from, to, 0, Math.floor((signal.length * to) / from), halfWidth)
}

/** Input samples on each side of an output sample that `resampleRange` reads. */
export function resampleReach(from: number, to: number, halfWidth = 32): number {
  return Math.ceil(halfWidth / (Math.min(1, to / from) * 0.95)) + 1
}

/**
 * Output samples [outStart, outStart + outLength) of resampling `signal`
 * from `from` Hz to `to` Hz — exactly what `resample` would produce there, so
 * a stream can be converted piece by piece without seams. Input beyond the
 * end counts as silence; for streaming, only ask for outputs whose input
 * neighbourhood (`resampleReach`) has arrived.
 */
export function resampleRange(
  signal: Float32Array,
  from: number,
  to: number,
  outStart: number,
  outLength: number,
  halfWidth = 32,
): Float32Array {
  const ratio = from / to
  const scale = Math.min(1, to / from) * 0.95 // cutoff as a fraction of the input Nyquist
  const reach = Math.ceil(halfWidth / scale)
  const out = new Float32Array(outLength)
  for (let j = 0; j < outLength; j++) {
    const pos = (outStart + j) * ratio
    const center = Math.floor(pos)
    let acc = 0
    let norm = 0
    for (let i = center - reach + 1; i <= center + reach; i++) {
      const x = (pos - i) * scale
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
      const t = (i - pos) / reach
      const window = Math.abs(t) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * t) + 0.08 * Math.cos(2 * Math.PI * t)
      const w = sinc * window
      norm += w
      if (i >= 0 && i < signal.length) acc += signal[i] * w
    }
    out[j] = norm ? acc / norm : 0
  }
  return out
}
