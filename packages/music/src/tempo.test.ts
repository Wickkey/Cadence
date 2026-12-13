import { describe, expect, it } from 'vitest'
import { bpmAtRate, clampRate, formatRateChange, rateForBpm, semitonesForRate } from './tempo'

describe('tempo', () => {
  it('converts between BPM and rate, clamped to 0.5×–2×', () => {
    expect(rateForBpm(110, 100)).toBeCloseTo(1.1)
    expect(rateForBpm(400, 100)).toBe(2)
    expect(rateForBpm(10, 100)).toBe(0.5)
    expect(rateForBpm(120, 0)).toBe(1)
    expect(bpmAtRate(94, 1.1)).toBeCloseTo(103.4)
    expect(clampRate(NaN)).toBe(1)
  })

  it('knows how far a rate change moves pitch', () => {
    expect(semitonesForRate(2)).toBeCloseTo(12)
    expect(semitonesForRate(0.5)).toBeCloseTo(-12)
    expect(semitonesForRate(1)).toBe(0)
  })

  it('formats rate changes', () => {
    expect(formatRateChange(1)).toBe('0%')
    expect(formatRateChange(1.1)).toBe('+10%')
    expect(formatRateChange(0.75)).toBe('−25%')
  })
})
