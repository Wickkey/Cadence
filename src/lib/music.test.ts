import { describe, expect, it } from 'vitest'
import {
  clampSemitones,
  formatSemitones,
  formatTime,
  stripExtension,
  transposedFilename,
} from './music'

describe('music helpers', () => {
  it('clamps and rounds semitones', () => {
    expect(clampSemitones(3.4)).toBe(3)
    expect(clampSemitones(20)).toBe(12)
    expect(clampSemitones(-20)).toBe(-12)
    expect(Object.is(clampSemitones(-0.2), 0)).toBe(true)
  })

  it('formats semitones for display', () => {
    expect(formatSemitones(0)).toBe('0')
    expect(formatSemitones(2)).toBe('+2')
    expect(formatSemitones(-3)).toBe('−3')
  })

  it('builds key-suffixed filenames', () => {
    expect(transposedFilename('Song', 0)).toBe('Song.wav')
    expect(transposedFilename('Song', 2)).toBe('Song (+2).wav')
    expect(transposedFilename('Song - vocals', -3)).toBe('Song - vocals (-3).wav')
  })

  it('strips extensions', () => {
    expect(stripExtension('My.Song.mp3')).toBe('My.Song')
    expect(stripExtension('noext')).toBe('noext')
    expect(stripExtension('.hidden')).toBe('.hidden')
  })

  it('formats times', () => {
    expect(formatTime(0)).toBe('0:00')
    expect(formatTime(83.9)).toBe('1:23')
    expect(formatTime(NaN)).toBe('0:00')
  })
})
