import { useState, type CSSProperties } from 'react'
import { formatTime } from '@cadence/music'
import { PauseIcon, PlayIcon } from './icons'

interface TransportProps {
  isPlaying: boolean
  position: number
  duration: number
  onTogglePlay: () => void
  onSeek: (position: number) => Promise<void>
}

export function Transport({ isPlaying, position, duration, onTogglePlay, onSeek }: TransportProps) {
  // Between a slider change and the engine applying the seek (async), show the
  // requested value instead of the playhead. Otherwise a per-frame playhead
  // re-render can put the old position back into the slider, and React sends
  // it as a second, stale seek.
  const [scrub, setScrub] = useState<number | null>(null)
  const shown = scrub ?? position
  const percent = duration > 0 ? (shown / duration) * 100 : 0

  return (
    <div className="transport">
      <button
        type="button"
        className="button button--round button--primary"
        onClick={onTogglePlay}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <PauseIcon /> : <PlayIcon />}
      </button>
      <span className="transport__time">{formatTime(shown)}</span>
      <input
        className="transport__seek"
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={shown}
        onChange={(e) => {
          const next = Number(e.target.value)
          setScrub(next)
          void onSeek(next).finally(() => setScrub((s) => (s === next ? null : s)))
        }}
        aria-label="Seek"
        aria-valuetext={`${formatTime(shown)} of ${formatTime(duration)}`}
        style={{ '--progress': `${percent}%` } as CSSProperties}
      />
      <span className="transport__time transport__time--total">{formatTime(duration)}</span>
    </div>
  )
}
