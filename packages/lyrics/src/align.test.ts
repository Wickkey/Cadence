import { describe, expect, it } from 'vitest'
import { alignLyrics, ENVELOPE_RATE, lyricActivity, shiftLines, vocalEnvelope } from './align'
import type { LyricLine } from './types'

const lines: LyricLine[] = [
  { start: 5, text: 'first' },
  { start: 9, text: 'second' },
  { start: 13, text: '' }, // instrumental break
  { start: 24, text: 'third' },
  { start: 30, text: 'fourth' },
  { start: 33, text: '' },
]

/** Fake vocals: noise while lines are sung (shifted by `shift` s), silence otherwise. */
function fakeVocals(shift: number, seconds = 60, sr = 8000): Float32Array {
  const activity = lyricActivity(lines, seconds * ENVELOPE_RATE, shift)
  const out = new Float32Array(seconds * sr)
  let seed = 3
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647
    const on = activity[Math.floor((i / sr) * ENVELOPE_RATE)] > 0
    out[i] = on ? ((seed / 2147483647) * 2 - 1) * 0.3 : 0.0005 * ((seed / 2147483647) * 2 - 1)
  }
  return out
}

describe('lyrics alignment', () => {
  it.each([0, 7.3, -3.5, 12])('recovers a %s s shift', (shift) => {
    const { offset, score } = alignLyrics(lines, vocalEnvelope(fakeVocals(shift), 8000), 20)
    expect(offset).toBeCloseTo(shift, 0)
    expect(score).toBeGreaterThan(0.8)
  })

  it('scores the right lyrics above a different song', () => {
    const envelope = vocalEnvelope(fakeVocals(4), 8000)
    const other: LyricLine[] = [0, 3, 6, 9, 12, 15, 18, 40, 43, 46].map((start) => ({ start, text: 'la' }))
    expect(alignLyrics(lines, envelope, 20).score).toBeGreaterThan(alignLyrics(other, envelope, 20).score + 0.2)
  })

  it('shifts lines and words', () => {
    const shifted = shiftLines([{ start: 2, text: 'x', words: [{ start: 2.5, text: 'x' }] }, { start: null, text: 'y' }], 1.5)
    expect(shifted[0].start).toBe(3.5)
    expect(shifted[0].words?.[0].start).toBe(4)
    expect(shifted[1].start).toBeNull()
  })
})
