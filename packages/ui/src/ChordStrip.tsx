interface ChordStripProps {
  /** Chord sounding now (display name), or null before/without chords. */
  current: string | null
  next: string | null
  /** Seconds until `next` starts. */
  nextIn: number | null
  /** e.g. "Detecting chords…" while there's nothing to show. */
  status?: string
}

/** The chord to play now, big, and what's coming. */
export function ChordStrip({ current, next, nextIn, status }: ChordStripProps) {
  return (
    <div className="chord-strip" aria-live="polite">
      <div className="chord-strip__now">
        <span className="chord-strip__label">Now</span>
        <span className="chord-strip__chord">{current ?? '—'}</span>
      </div>
      <div className="chord-strip__next">
        <span className="chord-strip__label">Next</span>
        <span className="chord-strip__chord chord-strip__chord--next">{next ?? '—'}</span>
        {next && nextIn !== null && <span className="chord-strip__in">in {Math.max(0, nextIn).toFixed(1)} s</span>}
      </div>
      {status && <span className="chord-strip__status">{status}</span>}
    </div>
  )
}
