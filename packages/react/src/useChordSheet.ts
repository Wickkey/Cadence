import type { ChordSegment } from '@cadence/chords'
import type { LyricLine } from '@cadence/lyrics'
import {
  activeLineIndex,
  buildChordSheet,
  chordAt,
  chordLabel,
  transposeChord,
  type Chord,
  type ChordNotation,
  type MusicalKey,
  type SheetInputLine,
} from '@cadence/music'
import { useCallback, useMemo, useState } from 'react'

/** One sheet row as display data (what @cadence/ui's LyricsSheet takes). */
export interface ChordSheetLine {
  start: number | null
  words: { text: string; chord?: string }[]
  chords: string[]
}

/** Without lyrics, the chord chart is split into rows of this many seconds. */
const CHART_ROW_SECONDS = 10

/**
 * Turns chords + lyrics into what the sheet and strip display, transposed to
 * the key being heard and spelled for it (B♭ vs A♯). Recomputes the layout
 * only when inputs change; the playhead only moves the highlight.
 */
export function useChordSheet({
  chords,
  lines,
  semitones,
  key,
  position,
  duration,
  notation = 'letters',
}: {
  chords: ChordSegment[] | null
  lines: LyricLine[]
  semitones: number
  key: MusicalKey | null
  position: number
  duration: number
  /** Letters (Am, F) or Roman numerals in `key` (vi, IV). */
  notation?: ChordNotation
}) {
  const label = useCallback((c: Chord) => chordLabel(c, { notation, key }), [notation, key])
  const timed = useMemo(() => (chords ?? []).map((c) => ({ ...c, chord: transposeChord(c.chord, semitones) })), [chords, semitones])

  const sheet = useMemo(() => {
    const input: SheetInputLine[] = lines.length
      ? lines
      : Array.from({ length: Math.ceil(duration / CHART_ROW_SECONDS) }, (_, i) => ({ start: i * CHART_ROW_SECONDS, text: '' }))
    return buildChordSheet(input, timed, duration)
  }, [lines, timed, duration])

  const views: ChordSheetLine[] = useMemo(
    () =>
      sheet.map((line) => ({
        start: line.start,
        words: line.words.map((w) => ({ text: w.text, chord: w.chords[0] ? label(w.chords[0]) : undefined })),
        chords: line.chords.map(label),
      })),
    [sheet, label],
  )

  const { current, next } = chordAt(timed, position)
  return {
    lines: views,
    activeIndex: activeLineIndex(sheet, position),
    current: current && current.chord.kind !== 'none' ? label(current.chord) : null,
    next: next ? label(next.chord) : null,
    nextIn: next ? next.start - position : null,
  }
}

const NOTATION_KEY = 'cadence.chordNotation'

/** The user's chord notation choice, remembered on this device. */
export function useChordNotation(): [ChordNotation, (value: ChordNotation) => void] {
  const [value, setValue] = useState<ChordNotation>(() => {
    try {
      return localStorage.getItem(NOTATION_KEY) === 'numerals' ? 'numerals' : 'letters'
    } catch {
      return 'letters'
    }
  })
  const set = useCallback((next: ChordNotation) => {
    setValue(next)
    try {
      localStorage.setItem(NOTATION_KEY, next)
    } catch {
      // Storage unavailable (private mode): the choice lasts this session.
    }
  }, [])
  return [value, set]
}
