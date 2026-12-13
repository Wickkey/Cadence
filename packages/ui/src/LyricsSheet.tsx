import { formatTime } from '@cadence/music'
import { useEffect, useRef } from 'react'

export interface SheetWordView {
  text: string
  /** Chord name shown above the word (first change while it's sung). */
  chord?: string
}

export interface SheetLineView {
  start: number | null
  /** Lyric words; empty for an instrumental row. */
  words: SheetWordView[]
  /** For instrumental rows: the progression. */
  chords: string[]
}

interface LyricsSheetProps {
  lines: SheetLineView[]
  /** Index of the line being sung (−1 for none). */
  activeIndex: number
  /** Clicking a timed line seeks there. */
  onSeek?: (time: number) => void
}

/**
 * A chord sheet that follows the music: chord names above the words where
 * they change, the current line highlighted and kept in view (scrolling only
 * this box, never the page).
 */
export function LyricsSheet({ lines, activeIndex, onSeek }: LyricsSheetProps) {
  const box = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const list = box.current
    const line = list?.children[activeIndex] as HTMLElement | undefined
    if (!list || !line) return
    // Measure inside the box: offsetTop is relative to the nearest positioned
    // ancestor, not the list, and overshot by everything above it.
    const lineTop = line.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
    const target = lineTop - list.clientHeight / 3
    list.scrollTo({ top: Math.max(0, target), behavior: 'smooth' })
  }, [activeIndex])

  return (
    <ol className="sheet" ref={box}>
      {lines.map((line, i) => {
        const state = i === activeIndex ? ' sheet__line--active' : i < activeIndex ? ' sheet__line--past' : ''
        const seekable = onSeek && line.start !== null
        const content = line.words.length ? (
          line.words.map((w, j) => (
            <span key={j} className="sheet__word">
              <span className="sheet__chord" aria-hidden={!w.chord}>
                {w.chord ?? ' '}
              </span>
              <span className="sheet__text">{w.text}</span>
            </span>
          ))
        ) : (
          <span className="sheet__instrumental">{line.chords.length ? line.chords.join('  ·  ') : '♪'}</span>
        )
        return (
          <li key={i} className={`sheet__line${state}${line.words.length ? '' : ' sheet__line--instrumental'}`}>
            {seekable ? (
              <button type="button" className="sheet__seek" onClick={() => onSeek(line.start!)} aria-label={`Go to ${line.words.length ? `“${line.words.map((w) => w.text).join(' ')}”` : 'instrumental'} at ${formatTime(line.start!)}`}>
                {content}
              </button>
            ) : (
              content
            )}
          </li>
        )
      })}
    </ol>
  )
}
