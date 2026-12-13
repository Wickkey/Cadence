import { describe, expect, it } from 'vitest'
import { chordFromIndex, chordLabel, chordName, prefersFlats, romanNumeral, transposeChord, type Chord, type ChordQuality } from './chords'
import type { MusicalKey } from './keys'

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

  describe('Roman numerals', () => {
    const c = (root: number, quality: ChordQuality = 'maj'): Chord => ({ kind: 'chord', root, quality })
    const C_MAJOR: MusicalKey = { tonic: 0, mode: 'major' }
    const A_MINOR: MusicalKey = { tonic: 9, mode: 'minor' }

    it('names diatonic and borrowed chords in a major key', () => {
      const chords = [c(0), c(2, 'min'), c(4, 'min7'), c(5), c(7, '7'), c(9, 'min'), c(11, 'dim'), c(10), c(8), c(2, 'maj7'), c(7, 'sus4')]
      expect(chords.map((ch) => romanNumeral(ch, C_MAJOR))).toEqual(['I', 'ii', 'iii7', 'IV', 'V7', 'vi', 'vii°', '♭VII', '♭VI', 'IImaj7', 'Vsus4'])
    })

    it('counts from the minor tonic in a minor key', () => {
      const chords = [c(9, 'min'), c(11, 'dim'), c(0), c(2, 'min'), c(4), c(4, 'min'), c(5), c(7), c(8, 'dim'), c(11, 'hdim7')]
      expect(chords.map((ch) => romanNumeral(ch, A_MINOR))).toEqual(['i', 'ii°', 'III', 'iv', 'V', 'v', 'VI', 'VII', '♯vii°', 'iiø7'])
    })

    it('stays the same when everything is transposed', () => {
      const D_MAJOR: MusicalKey = { tonic: 2, mode: 'major' }
      expect(romanNumeral(transposeChord(c(7, '7'), 2), D_MAJOR)).toBe('V7')
    })

    it('falls back to letters without a key', () => {
      expect(chordLabel(c(9, 'min'), { notation: 'numerals', key: null })).toBe('Am')
      expect(chordLabel(c(9, 'min'), { notation: 'numerals', key: C_MAJOR })).toBe('vi')
      expect(chordLabel({ kind: 'none' }, { notation: 'numerals', key: C_MAJOR })).toBe('N.C.')
    })
  })
})
