import { sameChord, type Chord } from './chords'

/** A chord sounding from `start` to `end` (seconds). */
export interface TimedChord {
  start: number
  end: number
  chord: Chord
}

/** A lyric line as the sheet needs it (structurally matches @cadence/lyrics' LyricLine). */
export interface SheetInputLine {
  start: number | null
  text: string
  words?: { start: number; text: string }[]
}

export interface SheetWord {
  text: string
  /** Chords that start while this word is sung (first one shown above it). */
  chords: Chord[]
}

export interface SheetLine {
  /** Seconds; null for untimed lyrics. */
  start: number | null
  /** When the next line starts (or the song ends). */
  end: number | null
  /** Empty for an instrumental row (intro, break, outro): then only `chords` matter. */
  words: SheetWord[]
  /** For instrumental rows: the progression in that stretch. */
  chords: Chord[]
}

/** Longest a line is assumed to last when spreading its words over time. */
const MAX_LINE_SECONDS = 8

function chordsIn(chords: TimedChord[], from: number, to: number): TimedChord[] {
  return chords.filter((c) => c.end > from && c.start < to)
}

function dedupe(list: Chord[]): Chord[] {
  return list.filter((c, i) => i === 0 || !sameChord(c, list[i - 1]))
}

/**
 * Merges synced lyrics and chords into a chord sheet: each chord change is
 * placed over the word being sung when it happens (word times from the
 * lyrics when known, otherwise spread evenly over the line), and stretches
 * without singing become chord-only rows. "No chord" is never shown over
 * words. Untimed lyrics get no chords.
 */
export function buildChordSheet(lines: SheetInputLine[], chords: TimedChord[], songEnd: number): SheetLine[] {
  const timed = lines.every((l) => l.start !== null)
  if (!timed) return lines.map((l) => ({ start: null, end: null, words: words(l.text), chords: [] }))
  const sorted = [...lines].sort((a, b) => a.start! - b.start!)
  const sheet: SheetLine[] = []

  const firstSung = sorted.find((l) => l.text.trim())?.start ?? songEnd
  if (firstSung > 0.5) sheet.push(instrumental(0, firstSung, chords))

  sorted.forEach((line, i) => {
    const start = line.start!
    const end = sorted[i + 1]?.start ?? songEnd
    if (!line.text.trim()) {
      if (end - start > 0.5) sheet.push(instrumental(start, end, chords))
      return
    }
    const sungEnd = Math.min(end, start + MAX_LINE_SECONDS)
    const tokens = line.words?.length
      ? line.words.map((w) => ({ text: w.text, start: w.start }))
      : words(line.text).map((w, j, all) => ({ text: w.text, start: start + ((sungEnd - start) * j) / all.length }))
    const out: SheetWord[] = tokens.map((t) => ({ text: t.text, chords: [] }))
    for (const c of chordsIn(chords, start, end)) {
      if (c.chord.kind === 'none') continue
      const at = Math.max(c.start, start)
      // The word being sung when the chord starts: the last word that began at or before it.
      let w = 0
      while (w + 1 < tokens.length && tokens[w + 1].start <= at) w++
      out[w].chords.push(c.chord)
    }
    out.forEach((w) => (w.chords = dedupe(w.chords)))
    sheet.push({ start, end, words: out, chords: [] })
    // A long gap after a short line is its own instrumental row.
    if (end - sungEnd > 4) sheet.push(instrumental(sungEnd, end, chords))
  })
  return sheet
}

function words(text: string): SheetWord[] {
  return text.split(/\s+/).filter(Boolean).map((t) => ({ text: t, chords: [] }))
}

function instrumental(start: number, end: number, chords: TimedChord[]): SheetLine {
  const list = dedupe(chordsIn(chords, start, end).map((c) => c.chord).filter((c) => c.kind !== 'none'))
  return { start, end, words: [], chords: list }
}

/** Index of the sheet line playing at `time` (−1 before the first). */
export function activeLineIndex(sheet: SheetLine[], time: number): number {
  let active = -1
  for (let i = 0; i < sheet.length; i++) {
    if (sheet[i].start !== null && sheet[i].start! <= time) active = i
  }
  return active
}

/** The chord sounding at `time` and the next different one. */
export function chordAt(chords: TimedChord[], time: number): { current: TimedChord | null; next: TimedChord | null } {
  const i = chords.findIndex((c) => c.start <= time && time < c.end)
  if (i < 0) return { current: null, next: chords.find((c) => c.start > time) ?? null }
  return { current: chords[i], next: chords.slice(i + 1).find((c) => !sameChord(c.chord, chords[i].chord)) ?? null }
}
