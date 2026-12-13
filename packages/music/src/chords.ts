import { pitchClass, type MusicalKey } from './keys'

/**
 * Chords as recognized by ChordMini/BTC's 170-class vocabulary: 12 roots ×
 * 14 qualities, plus "no chord" (silence, drums only) and "unknown".
 */
export const CHORD_QUALITIES = [
  'min', 'maj', 'dim', 'aug', 'min6', 'maj6', 'min7', 'minmaj7',
  'maj7', '7', 'dim7', 'hdim7', 'sus2', 'sus4',
] as const
export type ChordQuality = (typeof CHORD_QUALITIES)[number]

export type Chord =
  | { kind: 'chord'; root: number; quality: ChordQuality }
  | { kind: 'none' } // N: no harmony (silence, drums, speech)
  | { kind: 'unknown' } // X: harmony outside the vocabulary

const SUFFIX: Record<ChordQuality, string> = {
  min: 'm',
  maj: '',
  dim: 'dim',
  aug: 'aug',
  min6: 'm6',
  maj6: '6',
  min7: 'm7',
  minmaj7: 'm(maj7)',
  maj7: 'maj7',
  '7': '7',
  dim7: 'dim7',
  hdim7: 'm7♭5',
  sus2: 'sus2',
  sus4: 'sus4',
}

const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
/** Major-key tonics whose key signatures use flats (F, B♭, E♭, A♭, D♭, G♭). */
const FLAT_MAJOR_TONICS = new Set([5, 10, 3, 8, 1, 6])

/** Whether chord roots should be spelled with flats in `key` (by its key signature). */
export function prefersFlats(key: MusicalKey | null): boolean {
  if (!key) return true // most pop/film keys lean flat; a neutral default
  const major = key.mode === 'major' ? key.tonic : pitchClass(key.tonic + 3)
  return FLAT_MAJOR_TONICS.has(pitchClass(major))
}

/** Chord for a ChordMini class index (0–169). */
export function chordFromIndex(index: number): Chord {
  if (index === 168) return { kind: 'unknown' }
  if (index < 0 || index > 167) return { kind: 'none' }
  return { kind: 'chord', root: Math.floor(index / 14), quality: CHORD_QUALITIES[index % 14] }
}

/** "Cm7", "B♭", "F♯dim"; "N.C." for no chord; "?" for unknown. */
export function chordName(chord: Chord, { flats = true }: { flats?: boolean } = {}): string {
  if (chord.kind === 'none') return 'N.C.'
  if (chord.kind === 'unknown') return '?'
  return (flats ? FLATS : SHARPS)[pitchClass(chord.root)] + SUFFIX[chord.quality]
}

export function transposeChord(chord: Chord, semitones: number): Chord {
  return chord.kind === 'chord' ? { ...chord, root: pitchClass(chord.root + semitones) } : chord
}

export function sameChord(a: Chord, b: Chord): boolean {
  if (a.kind !== b.kind) return false
  return a.kind !== 'chord' || (b.kind === 'chord' && a.root === b.root && a.quality === b.quality)
}
