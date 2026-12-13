/**
 * The pitch-shifter worklet buffers internally, so its output lags its input by
 * ~100–135 ms, varying with the pitch setting. Offline renders measure that lag
 * (see renderMix.ts) and trim it so downloads line up with the original.
 *
 * Pitch shifting changes the waveform but preserves the loudness envelope, so
 * the lag is found by cross-correlating RMS envelopes rather than samples.
 */

/** RMS loudness per `window` samples, with the mean removed. */
export function envelope(samples: Float32Array, window: number): Float32Array {
  const count = Math.floor(samples.length / window)
  const result = new Float32Array(count)
  let mean = 0
  for (let k = 0; k < count; k++) {
    let sum = 0
    for (let i = k * window; i < (k + 1) * window; i++) sum += samples[i] * samples[i]
    result[k] = Math.sqrt(sum / window)
    mean += result[k]
  }
  mean /= count || 1
  for (let k = 0; k < count; k++) result[k] -= mean
  return result
}

/**
 * Estimates by how many samples `processed` lags `reference`, searching
 * 0..`maxLag`. Precision is ±`window`/2 samples (±0.5 ms at the default).
 */
export function estimateLag(
  reference: Float32Array,
  processed: Float32Array,
  maxLag: number,
  window = 44,
): number {
  const ref = envelope(reference, window)
  const out = envelope(processed, window)
  const maxSteps = Math.floor(maxLag / window)
  let bestScore = -Infinity
  let bestStep = 0
  for (let step = 0; step <= maxSteps; step++) {
    let score = 0
    const n = Math.min(ref.length, out.length - step)
    for (let k = 0; k < n; k++) score += ref[k] * out[k + step]
    if (score > bestScore) {
      bestScore = score
      bestStep = step
    }
  }
  return bestStep * window
}

/**
 * Deterministic amplitude-modulated noise: a calibration signal with a
 * distinctive loudness envelope and energy across the whole spectrum.
 */
export function calibrationSignal(length: number, sampleRate: number): Float32Array {
  const signal = new Float32Array(length)
  let seed = 1
  for (let i = 0; i < length; i++) {
    seed = (seed * 16807) % 2147483647
    const noise = (seed / 2147483647) * 2 - 1
    const t = i / sampleRate
    const env = 0.5 + 0.5 * Math.sin(2 * Math.PI * 1.3 * t) * Math.sin(2 * Math.PI * 3.7 * t)
    signal[i] = 0.4 * noise * env
  }
  return signal
}
