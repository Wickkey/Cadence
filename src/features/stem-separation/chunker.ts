import {
  CHUNK_SECONDS,
  OVERLAP_SECONDS,
  STEM_NAMES,
  type StemName,
} from '../../lib/constants'
import type { AudioChunk, ChunkStemResult } from './types'

export interface ChunkPlan {
  chunkLength: number
  overlapLength: number
  stride: number
  starts: number[]
}

export function computeChunkPlan(
  totalLength: number,
  sampleRate: number,
): ChunkPlan {
  const chunkLength = Math.round(CHUNK_SECONDS * sampleRate)
  const overlapLength = Math.round(OVERLAP_SECONDS * sampleRate)
  const stride = chunkLength - overlapLength
  if (stride <= 0) {
    throw new Error('OVERLAP_SECONDS must be smaller than CHUNK_SECONDS')
  }

  const starts: number[] = []
  if (totalLength === 0) {
    return { chunkLength, overlapLength, stride, starts: [0] }
  }
  for (let start = 0; start < totalLength; start += stride) {
    starts.push(start)
    if (start + chunkLength >= totalLength) break
  }
  return { chunkLength, overlapLength, stride, starts }
}

/** Splits channel-major PCM into fixed-length, zero-padded, overlapping chunks. */
export function createChunks(
  channels: Float32Array[],
  totalLength: number,
  sampleRate: number,
): AudioChunk[] {
  const { chunkLength, starts } = computeChunkPlan(totalLength, sampleRate)

  return starts.map((start, index) => {
    const samples = channels.map((channel) => {
      const slice = new Float32Array(chunkLength)
      const available = Math.min(chunkLength, totalLength - start)
      slice.set(channel.subarray(start, start + available))
      return slice
    })
    return { index, samples, startSample: start, length: chunkLength }
  })
}

/**
 * Linear crossfade weight for one chunk's samples. Ramps up over the overlap
 * region at the start (unless this is the first chunk) and down over the
 * overlap region at the end (unless this is the last chunk), so that summing
 * weighted, overlapping chunks reconstructs the original signal with no
 * seams and no separate normalization pass needed.
 */
export function computeCrossfadeWeights(
  chunkLength: number,
  overlapLength: number,
  isFirst: boolean,
  isLast: boolean,
): Float32Array {
  const weights = new Float32Array(chunkLength).fill(1)
  if (overlapLength <= 0) return weights

  for (let t = 0; t < overlapLength; t++) {
    const ramp = (t + 1) / (overlapLength + 1)
    if (!isFirst) weights[t] = ramp
    if (!isLast) weights[chunkLength - 1 - t] = ramp
  }
  return weights
}

export function createStemAccumulators(
  totalLength: number,
  numChannels: number,
): Record<StemName, Float32Array[]> {
  const accumulators = {} as Record<StemName, Float32Array[]>
  for (const stem of STEM_NAMES) {
    accumulators[stem] = Array.from(
      { length: numChannels },
      () => new Float32Array(totalLength),
    )
  }
  return accumulators
}

/** Overlap-adds one chunk's separated stems into the running output buffers. */
export function accumulateChunkResult(
  accumulators: Record<StemName, Float32Array[]>,
  result: ChunkStemResult,
  chunk: AudioChunk,
  weights: Float32Array,
  totalLength: number,
): void {
  const usableLength = Math.min(chunk.length, totalLength - chunk.startSample)
  for (const stem of STEM_NAMES) {
    const stemChannels = result[stem]
    const outChannels = accumulators[stem]
    for (let c = 0; c < outChannels.length; c++) {
      const src = stemChannels[c]
      const dst = outChannels[c]
      for (let t = 0; t < usableLength; t++) {
        dst[chunk.startSample + t] += src[t] * weights[t]
      }
    }
  }
}
