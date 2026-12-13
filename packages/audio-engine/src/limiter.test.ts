import { describe, expect, it } from 'vitest'
import { CURVE_RANGE, KNEE, softClip, softClipCurve } from './limiter'

describe('softClip', () => {
  it('is exactly linear below the knee', () => {
    for (const x of [0, 0.1, -0.5, KNEE, -KNEE]) expect(softClip(x)).toBe(x)
  })

  it('never reaches full scale and stays monotonic above the knee', () => {
    let previous = softClip(KNEE)
    for (let x = KNEE + 0.01; x <= CURVE_RANGE; x += 0.01) {
      const y = softClip(x)
      expect(y).toBeGreaterThan(previous)
      expect(y).toBeLessThan(1)
      expect(softClip(-x)).toBe(-y)
      previous = y
    }
  })
})

describe('softClipCurve', () => {
  it('maps the middle of the curve to 0 and its ends to the clipped range', () => {
    const curve = softClipCurve(9)
    expect(curve[4]).toBe(0)
    expect(curve[8]).toBeCloseTo(softClip(CURVE_RANGE))
    expect(curve[0]).toBeCloseTo(-softClip(CURVE_RANGE))
  })
})
