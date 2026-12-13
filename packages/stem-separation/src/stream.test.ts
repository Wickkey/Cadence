import { describe, expect, it } from 'vitest'
import { computeChunkPlan } from './chunker'

describe('chunk plan for streams', () => {
  it('gives chunk sizes without listing starts for an unknown length', () => {
    const plan = computeChunkPlan(0, 44100)
    expect(plan.starts).toEqual([0])
    expect(plan.stride).toBe(plan.chunkLength - plan.overlapLength)
    expect(plan.chunkLength).toBe(Math.round(7.8 * 44100))
  })
})
