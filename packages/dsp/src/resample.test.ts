import { describe, expect, it } from 'vitest'
import { resample, resampleRange } from './resample'

describe('resampling', () => {
  const sine = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000))

  it('converts piece by piece exactly like all at once', () => {
    const whole = resample(sine, 48000, 44100)
    const a = resampleRange(sine, 48000, 44100, 0, 2000)
    const b = resampleRange(sine, 48000, 44100, 2000, whole.length - 2000)
    const joined = new Float32Array(whole.length)
    joined.set(a)
    joined.set(b, 2000)
    expect(Array.from(joined)).toEqual(Array.from(whole))
  })

  it('keeps a tone intact', () => {
    const out = resample(sine, 48000, 24000 * 1.5) // 36 kHz
    const t = 1000
    expect(out[t]).toBeCloseTo(Math.sin((2 * Math.PI * 440 * t) / 36000), 2)
  })
})
