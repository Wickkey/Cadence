/**
 * Musical keys. A key is a tonic pitch class (0 = C … 11 = B) and a mode.
 * Spelling follows common practice for each key (E♭ major, F♯ minor, …).
 */
export type Mode = 'major' | 'minor'

export interface MusicalKey {
  /** Pitch class of the tonic: 0 = C, 1 = C♯/D♭, … 11 = B. */
  tonic: number
  mode: Mode
}

const MAJOR_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const MINOR_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']

/** Wraps any integer to a pitch class 0–11. */
export function pitchClass(n: number): number {
  return ((Math.round(n) % 12) + 12) % 12
}

/** "A", "E♭", "F♯" — the tonic as conventionally spelled in this key. */
export function tonicName(key: MusicalKey): string {
  return (key.mode === 'major' ? MAJOR_NAMES : MINOR_NAMES)[pitchClass(key.tonic)]
}

/** "A minor", "E♭ major". */
export function keyName(key: MusicalKey): string {
  return `${tonicName(key)} ${key.mode}`
}

/** "Am", "E♭". */
export function shortKeyName(key: MusicalKey): string {
  return `${tonicName(key)}${key.mode === 'minor' ? 'm' : ''}`
}

/** The key after shifting everything by `semitones`. */
export function transposeKey(key: MusicalKey, semitones: number): MusicalKey {
  return { tonic: pitchClass(key.tonic + semitones), mode: key.mode }
}

/** The relative major/minor (A minor ↔ C major), which shares its notes. */
export function relativeKey(key: MusicalKey): MusicalKey {
  return key.mode === 'minor'
    ? { tonic: pitchClass(key.tonic + 3), mode: 'major' }
    : { tonic: pitchClass(key.tonic - 3), mode: 'minor' }
}

export function sameKey(a: MusicalKey, b: MusicalKey): boolean {
  return pitchClass(a.tonic) === pitchClass(b.tonic) && a.mode === b.mode
}
