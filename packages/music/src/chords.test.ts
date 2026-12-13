import { describe, expect, it } from 'vitest'
import { chordFromIndex, chordName, prefersFlats, transposeChord } from './chords'

describe('chords', () => {
  it('decodes ChordMini class indices', () => {
    expect(chordName(chordFromIndex(0))).toBe('Cm')
    expect(chordName(chordFromIndex(1))).toBe('C')
    expect(chordName(chordFromIndex(14 * 10 + 6))).toBe('B♭m7')
    expect(chordName(chordFromIndex(14 * 7 + 9))).toBe('G7')
    expect(chordName(chordFromIndex(168))).toBe('?')
    expect(chordName(chordFromIndex(169))).toBe('N.C.')
  })

  it('transposes and respells', () => {
    const cm7 = chordFromIndex(6)
    expect(chordName(transposeChord(cm7, 2))).toBe('Dm7')
    expect(chordName(transposeChord(cm7, 1), { flats: false })).toBe('C♯m7')
    expect(chordName(transposeChord(cm7, 1), { flats: true })).toBe('D♭m7')
  })

  it('picks sharps or flats from the key signature', () => {
    expect(prefersFlats({ tonic: 5, mode: 'major' })).toBe(true) // F major
    expect(prefersFlats({ tonic: 4, mode: 'minor' })).toBe(false) // E minor
    expect(prefersFlats({ tonic: 7, mode: 'minor' })).toBe(true) // G minor (B♭ major)
    expect(prefersFlats({ tonic: 9, mode: 'major' })).toBe(false) // A major
  })
})
