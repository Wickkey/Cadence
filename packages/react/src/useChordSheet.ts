import type { ChordSegment } from '@cadence/chords'
import type { LyricLine } from '@cadence/lyrics'
import {
  activeLineIndex,
  buildChordSheet,
  chordAt,
  chordName,
  prefersFlats,
  transposeChord,
  type MusicalKey,
  type SheetInputLine,
} from '@cadence/music'
import { useMemo } from 'react'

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
}: {
  chords: ChordSegment[] | null
  lines: LyricLine[]
  semitones: number
  key: MusicalKey | null
  position: number
  duration: number
}) {
  const flats = prefersFlats(key)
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
        words: line.words.map((w) => ({ text: w.text, chord: w.chords[0] ? chordName(w.chords[0], { flats }) : undefined })),
        chords: line.chords.map((c) => chordName(c, { flats })),
      })),
    [sheet, flats],
  )

  const { current, next } = chordAt(timed, position)
  return {
    lines: views,
    activeIndex: activeLineIndex(sheet, position),
    current: current && current.chord.kind !== 'none' ? chordName(current.chord, { flats }) : null,
    next: next ? chordName(next.chord, { flats }) : null,
    nextIn: next ? next.start - position : null,
  }
}
