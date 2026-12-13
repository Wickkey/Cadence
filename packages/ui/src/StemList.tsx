import { DownloadIcon, SpeakerIcon } from './icons'

export interface StemItem {
  id: string
  label: string
}

interface StemListProps {
  /** Rows to show, in display order. */
  stems: StemItem[]
  muted: Record<string, boolean>
  /** The id currently being exported, if any (disables all downloads). */
  exporting: string | null
  onToggleMute: (id: string) => void
  onDownload: (id: string) => void
}

/** One row per stem/track with a mute toggle and a WAV download. */
export function StemList({ stems, muted, exporting, onToggleMute, onDownload }: StemListProps) {
  return (
    <ul className="stems">
      {stems.map(({ id, label }) => {
        const isMuted = !!muted[id]
        const isExporting = exporting === id
        return (
          <li key={id} className={`stem${isMuted ? ' stem--muted' : ''}`}>
            <button
              type="button"
              className="button button--icon"
              onClick={() => onToggleMute(id)}
              aria-pressed={isMuted}
              aria-label={`${isMuted ? 'Unmute' : 'Mute'} ${label}`}
            >
              <SpeakerIcon muted={isMuted} />
            </button>
            <span className="stem__name">{label}</span>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => onDownload(id)}
              disabled={exporting !== null}
              aria-label={`Download ${label}`}
            >
              <DownloadIcon />
              <span className="button__text">{isExporting ? 'Preparing…' : 'WAV'}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
