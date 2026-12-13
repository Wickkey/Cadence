import { describe, expect, it } from 'vitest'
import reference from './__fixtures__/cqt-librosa.json'
import { CQT_BINS, keyshFrames } from './cqt'

/** The same deterministic signal fixture.py feeds librosa. */
function testSignal(): Float32Array {
  const sr = 22050
  const n = sr * 8
  const y = new Float32Array(n)
  let seed = 1
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647
    const noise = (seed / 2147483647) * 2 - 1
    const t = i / sr
    y[i] =
      0.3 * Math.sin(2 * Math.PI * 110 * t) +
      0.2 * Math.sin(2 * Math.PI * 440.5 * t) +
      0.1 * Math.sin(2 * Math.PI * 1234 * t) +
      0.15 * Math.sin(2 * Math.PI * (60 + 40 * t) * t) +
      0.05 * noise
  }
  return y
}

describe('constant-Q spectrogram (Keysh input)', () => {
  it('matches librosa.cqt', () => {
    const { data, frames } = keyshFrames(testSignal())
    const ref = reference.frames as number[][]
    expect([CQT_BINS, frames]).toEqual(reference.shape)

    // Values are log1p(|C|), ranging 0–2.6 here. The first/last frames sit on
    // zero padding, where our resampler's edge transient differs from soxr's,
    // so the bounds exclude them. What really matters — the same keys as the
    // Python original on real songs — is checked in the browser.
    const EDGE = 3
    let maxDiff = 0
    let sumDiff = 0
    for (let k = 0; k < CQT_BINS; k++) {
      for (let n = EDGE; n < frames - EDGE; n++) {
        const d = Math.abs(data[k * frames + n] - ref[k][n])
        sumDiff += d
        maxDiff = Math.max(maxDiff, d)
      }
    }
    const meanDiff = sumDiff / (CQT_BINS * (frames - 2 * EDGE))
    expect(meanDiff).toBeLessThan(0.004) // measured 0.0026
    expect(maxDiff).toBeLessThan(0.08) // measured 0.051
  })
})
