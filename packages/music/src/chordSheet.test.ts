import { describe, expect, it } from 'vitest'
import { activeLineIndex, buildChordSheet, chordAt, type TimedChord } from './chordSheet'
import { chordName, type Chord } from './chords'

const C: Chord = { kind: 'chord', root: 0, quality: 'maj' }
const G: Chord = { kind: 'chord', root: 7, quality: 'maj' }
const Am: Chord = { kind: 'chord', root: 9, quality: 'min' }
const N: Chord = { kind: 'none' }
const chords: TimedChord[] = [
  { start: 0, end: 4, chord: N },
  { start: 4, end: 8, chord: C },
  { start: 8, end: 12, chord: G },
  { start: 12, end: 20, chord: Am },
]
const names = (cs: Chord[]) => cs.map((c) => chordName(c))

describe('chord sheet', () => {
  const sheet = buildChordSheet(
    [
      { start: 6, text: 'one two three four' }, // 6–10: C, then G at 8
      { start: 10, text: '' }, // break 10–14
      { start: 14, text: 'five six' },
    ],
    chords,
    20,
  )

  it('adds an intro row with its progression (no "no chord")', () => {
    expect(sheet[0]).toMatchObject({ start: 0, end: 6, words: [] })
    expect(names(sheet[0].chords)).toEqual(['C'])
  })

  it('places chord changes over the word being sung', () => {
    const line = sheet[1]
    expect(line.words.map((w) => w.text)).toEqual(['one', 'two', 'three', 'four'])
    // Words spread over 6–10 s: one@6 two@7 three@8 four@9 → C on "one", G on "three".
    expect(names(line.words[0].chords)).toEqual(['C'])
    expect(names(line.words[2].chords)).toEqual(['G'])
    expect(line.words[1].chords).toEqual([])
  })

  it('turns breaks into chord-only rows', () => {
    expect(sheet[2]).toMatchObject({ start: 10, end: 14, words: [] })
    expect(names(sheet[2].chords)).toEqual(['G', 'Am'])
  })

  it('uses word timings when present', () => {
    const s = buildChordSheet([{ start: 3, text: 'a b', words: [{ start: 3, text: 'a' }, { start: 11, text: 'b' }] }], chords, 20)
    const line = s.find((l) => l.words.length)!
    expect(names(line.words[0].chords)).toEqual(['C', 'G'])
    expect(names(line.words[1].chords)).toEqual(['Am'])
  })

  it('finds the active line and the current/next chord', () => {
    expect(activeLineIndex(sheet, 0)).toBe(0)
    expect(activeLineIndex(sheet, 11)).toBe(2)
    const { current, next } = chordAt(chords, 9)
    expect(chordName(current!.chord)).toBe('G')
    expect(chordName(next!.chord)).toBe('Am')
  })

  it('leaves untimed lyrics without chords', () => {
    expect(buildChordSheet([{ start: null, text: 'x y' }], chords, 20)).toEqual([{ start: null, end: null, words: [{ text: 'x', chords: [] }, { text: 'y', chords: [] }], chords: [] }])
  })
})
