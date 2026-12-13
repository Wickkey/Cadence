import { STEM_NAMES, type StemName } from '../lib/constants'
import { DownloadIcon, SpeakerIcon } from './icons'

interface StemListProps {
  muted: Record<string, boolean>
  exporting: string | null
  onToggleMute: (stem: StemName) => void
  onDownload: (stem: StemName) => void
}

const LABELS: Record<StemName, string> = {
  vocals: 'Vocals',
  drums: 'Drums',
  bass: 'Bass',
  other: 'Other',
}

// Vocals first: muting them is the main karaoke use.
const ORDER: StemName[] = ['vocals', ...STEM_NAMES.filter((s) => s !== 'vocals')]

export function StemList({ muted, exporting, onToggleMute, onDownload }: StemListProps) {
  return (
    <ul className="stems">
      {ORDER.map((stem) => {
        const isMuted = !!muted[stem]
        const isExporting = exporting === stem
        return (
          <li key={stem} className={`stem${isMuted ? ' stem--muted' : ''}`}>
            <button
              type="button"
              className="button button--icon"
              onClick={() => onToggleMute(stem)}
              aria-pressed={isMuted}
              aria-label={`${isMuted ? 'Unmute' : 'Mute'} ${LABELS[stem]}`}
            >
              <SpeakerIcon muted={isMuted} />
            </button>
            <span className="stem__name">{LABELS[stem]}</span>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => onDownload(stem)}
              disabled={exporting !== null}
              aria-label={`Download ${LABELS[stem]}`}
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
