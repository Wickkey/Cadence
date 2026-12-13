import { describe, expect, it } from 'vitest'
import chordminiReference from './__fixtures__/cqt-chordmini.json'
import keyshReference from './__fixtures__/cqt-keysh.json'
import { cqt, mapInPlace, type CqtConfig } from './cqt'

// Keysh's settings; the fixture is log1p(librosa.cqt(...)) from fixture.py.
const KEYSH: CqtConfig = { sampleRate: 22050, hop: 4096, fmin: 41.2, bins: 144, binsPerOctave: 24 }
const CQT_BINS = KEYSH.bins
const reference = keyshReference
const keyshFrames = (y: Float32Array) => {
  const r = cqt(y, KEYSH)
  return { data: mapInPlace(r.data, Math.log1p), frames: r.frames }
}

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

describe('constant-Q transform vs librosa', () => {
  it('matches librosa.cqt with Keysh settings', () => {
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

  it('matches librosa.cqt with ChordMini settings (log |C| + 1e-6)', () => {
    const config: CqtConfig = { sampleRate: 22050, hop: 2048, fmin: 32.703195662574835, bins: 144, binsPerOctave: 24 }
    const { data, frames } = cqt(testSignal(), config)
    mapInPlace(data, (x) => Math.log(x + 1e-6))
    const ref = chordminiReference.frames as number[][]
    expect([config.bins, frames]).toEqual(chordminiReference.shape)
    // log (not log1p) magnifies tiny values (down to −13.8): compare cells
    // above the noise floor, away from the edges (where the resamplers'
    // transients differ and the lowest bins' long filters reach the padding).
    const EDGE = 5
    let sum = 0
    let count = 0
    let close = 0
    let audible = 0
    let maxDiff = 0
    for (let k = 0; k < config.bins; k++) {
      for (let n = EDGE; n < frames - EDGE; n++) {
        const d = Math.abs(data[k * frames + n] - ref[k][n])
        sum += d
        count++
        if (ref[k][n] > -6) {
          audible++
          if (d < 0.15) close++
          maxDiff = Math.max(maxDiff, d)
        }
      }
    }
    expect(sum / count).toBeLessThan(0.03) // measured 0.017
    expect(close / audible).toBeGreaterThan(0.98) // measured 0.99
    expect(maxDiff).toBeLessThan(1.5) // a few near-silent cells next to loud tones
  })
})
