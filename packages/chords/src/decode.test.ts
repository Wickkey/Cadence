import { chordName } from '@cadence/music'
import { describe, expect, it } from 'vitest'
import { decodeChords, majorityFilter, NUM_CLASSES, planWindows, SEQ_LEN, smoothLogits, toSegments } from './decode'

describe('chord decoding (port of ChordMini inference)', () => {
  it('plans 108-frame windows at 50% overlap over zero-padded frames', () => {
    expect(planWindows(100)).toEqual({ paddedFrames: 108, starts: [0] })
    expect(planWindows(250)).toEqual({ paddedFrames: 324, starts: [0, 54, 108, 162, 216] })
  })

  it('smooths with a normalized Gaussian and replicated edges', () => {
    const logits = new Float32Array(20 * 2)
    for (let t = 0; t < 20; t++) logits[t * 2] = 1
    const out = smoothLogits(logits, 20, 2)
    for (let t = 0; t < 20; t++) expect(out[t * 2]).toBeCloseTo(1, 6) // constants survive, even at edges
    const impulse = new Float32Array(20)
    impulse[10] = 1
    const spread = smoothLogits(impulse, 20, 1)
    expect(spread[10]).toBeGreaterThan(spread[11])
    expect(spread.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5)
  })

  it('removes blips with a majority filter', () => {
    const labels = Int16Array.from([1, 1, 1, 1, 1, 5, 1, 1, 1, 1, 1, 1])
    expect(Array.from(majorityFilter(labels))).toEqual(Array(12).fill(1))
  })

  it('turns frames into gap-free segments, absorbing short changes', () => {
    const frame = 0.1
    const labels = Int16Array.from([...Array(10).fill(1), 5, 5, ...Array(10).fill(29)])
    const segs = toSegments(labels, frame)
    expect(segs.map((s) => chordName(s.chord))).toEqual(['C', 'D'])
    expect(segs[0].end).toBeCloseTo(segs[1].start)
    expect(segs[1].end).toBeCloseTo(2.2)
  })

  it('sums smoothed window logits and picks the best class per frame', async () => {
    const frames = 150
    // A fake model that always votes for class 15 (D♭) in the first half of each window.
    const labels = await decodeChords(new Float32Array(frames * 144), frames, 144, async (_batch, size) => {
      const out = new Float32Array(size * SEQ_LEN * NUM_CLASSES)
      for (let w = 0; w < size; w++) for (let t = 0; t < SEQ_LEN; t++) out[(w * SEQ_LEN + t) * NUM_CLASSES + 15] = 1
      return out
    })
    expect(labels).toHaveLength(frames)
    expect(new Set(labels)).toEqual(new Set([15]))
  })
})
