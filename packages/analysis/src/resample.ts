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

/**
 * Decimates by an integer `factor` with a windowed-sinc low-pass filter
 * (only the kept samples are computed). Analysis needs nothing above ~5 kHz,
 * so working at ~11 kHz makes every later step 4× cheaper.
 */
export function decimate(signal: Float32Array, factor: number, taps = 63): Float32Array {
  if (factor <= 1) return signal
  const half = Math.floor(taps / 2)
  const cutoff = 0.45 / factor // fraction of the input rate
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
