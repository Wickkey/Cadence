import { describe, expect, it } from 'vitest'
import { excerpts, musicBounds, spans } from './excerpts'

describe('Keysh excerpt selection (port of keysh/audio.py)', () => {
  it('uses a short song whole', () => {
    expect(spans(0, 45)).toEqual([[0, 45]])
    expect(spans(2, 62)).toEqual([[2, 62]])
  })

  it('takes the opening, the close and two middle excerpts of a long song', () => {
    // 180 s: middle excerpts centred at 30 + 120·⅓ = 70 and 30 + 120·⅔ = 110.
    expect(spans(0, 180)).toEqual([
      [0, 30],
      [55, 85],
      [95, 125],
      [150, 180],
    ])
  })

  it('merges overlapping excerpts', () => {
    // 90 s: middles at 40 and 50 overlap each other and both ends.
    expect(spans(0, 90)).toEqual([[0, 90]])
  })

  it('skips leading and trailing silence, in 5 s steps', () => {
    const sr = 100
    const mono = new Float32Array(sr * 60)
    mono.fill(0.1, sr * 12, sr * 50)
    expect(musicBounds(mono, sr)).toEqual([12, 50])
    expect(excerpts(mono, sr)).toHaveLength(1)
    expect(musicBounds(new Float32Array(sr * 10), sr)).toEqual([0, 10])
  })
})
