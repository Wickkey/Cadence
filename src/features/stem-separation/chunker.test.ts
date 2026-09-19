import { describe, expect, it } from 'vitest'
import { STEM_NAMES } from '../../lib/constants'
import type { ChunkStemResult } from './types'
import {
  accumulateChunkResult,
  computeChunkPlan,
  computeCrossfadeWeights,
  createChunks,
  createStemAccumulators,
} from './chunker'

describe('computeChunkPlan', () => {
  it('covers the whole signal with no gaps', () => {
    const totalLength = 500_000
    const sampleRate = 44100
    const { chunkLength, starts } = computeChunkPlan(totalLength, sampleRate)
    const lastStart = starts[starts.length - 1]
    expect(lastStart + chunkLength).toBeGreaterThanOrEqual(totalLength)
    expect(starts[0]).toBe(0)
    // strictly increasing
    for (let i = 1; i < starts.length; i++) {
      expect(starts[i]).toBeGreaterThan(starts[i - 1])
    }
  })

  it('handles signals shorter than one chunk', () => {
    const sampleRate = 44100
    const { chunkLength, starts } = computeChunkPlan(1000, sampleRate)
    expect(starts).toEqual([0])
    expect(chunkLength).toBeGreaterThan(1000)
  })
})

describe('crossfade overlap-add reconstruction', () => {
  it('reconstructs the original signal exactly through chunk+accumulate', () => {
    const sampleRate = 8000 // small for a fast test
    const totalLength = sampleRate * 20 // 20s, several chunks at 7.8s each
    const original = new Float32Array(totalLength)
    for (let i = 0; i < totalLength; i++) {
      original[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate)
    }

    const chunks = createChunks([original], totalLength, sampleRate)
    expect(chunks.length).toBeGreaterThan(1)

    const accumulators = createStemAccumulators(totalLength, 1)
    const { chunkLength, overlapLength } = computeChunkPlan(
      totalLength,
      sampleRate,
    )

    chunks.forEach((chunk, i) => {
      const weights = computeCrossfadeWeights(
        chunkLength,
        overlapLength,
        i === 0,
        i === chunks.length - 1,
      )
      // Every stem "outputs" the same chunk samples, so we can check any
      // one of them reconstructs the original signal.
      const result = Object.fromEntries(
        STEM_NAMES.map((stem) => [stem, chunk.samples]),
      ) as ChunkStemResult
      accumulateChunkResult(accumulators, result, chunk, weights, totalLength)
    })

    for (const stem of STEM_NAMES) {
      const reconstructed = accumulators[stem][0]
      for (let i = 0; i < totalLength; i += 977) {
        expect(reconstructed[i]).toBeCloseTo(original[i], 4)
      }
    }
  })
})
