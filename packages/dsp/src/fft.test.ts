import { describe, expect, it } from 'vitest'
import { fft } from './fft'

describe('fft', () => {
  it('transforms an impulse to a flat spectrum', () => {
    const re = new Float64Array(8)
    const im = new Float64Array(8)
    re[0] = 1
    fft(re, im)
    for (let k = 0; k < 8; k++) {
      expect(re[k]).toBeCloseTo(1)
      expect(im[k]).toBeCloseTo(0)
    }
  })

  it('puts a sinusoid in its bin', () => {
    const n = 64
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n))
    const im = new Float64Array(n)
    fft(re, im)
    expect(re[5]).toBeCloseTo(n / 2)
    expect(re[n - 5]).toBeCloseTo(n / 2)
    expect(Math.hypot(re[6], im[6])).toBeCloseTo(0)
  })

  it('rejects non-power-of-two sizes', () => {
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow()
  })
})
