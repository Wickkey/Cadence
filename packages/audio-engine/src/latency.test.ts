import { describe, expect, it } from 'vitest'
import { calibrationSignal, estimateLag } from './latency'

const SAMPLE_RATE = 44100

function delayed(signal: Float32Array, lag: number, gain = 1): Float32Array {
  const out = new Float32Array(signal.length + lag)
  for (let i = 0; i < signal.length; i++) out[i + lag] = signal[i] * gain
  return out
}

describe('estimateLag', () => {
  const reference = calibrationSignal(SAMPLE_RATE * 2, SAMPLE_RATE)

  it('finds a known delay to within half a window', () => {
    for (const lag of [0, 1000, 4412, 5864, 8000]) {
      const estimate = estimateLag(reference, delayed(reference, lag), 10000)
      expect(Math.abs(estimate - lag)).toBeLessThanOrEqual(22)
    }
  })

  it('is unaffected by a level change', () => {
    const estimate = estimateLag(reference, delayed(reference, 5000, 0.3), 10000)
    expect(Math.abs(estimate - 5000)).toBeLessThanOrEqual(22)
  })

  it('still finds the delay when the waveform changes but the envelope does not', () => {
    // Flip the sign of every other sample: a very different waveform with
    // the same loudness envelope, like a pitch-shifted signal.
    const altered = delayed(reference, 3000).map((v, i) => (i % 2 ? -v : v))
    const estimate = estimateLag(reference, altered, 10000)
    expect(Math.abs(estimate - 3000)).toBeLessThanOrEqual(22)
  })
})
