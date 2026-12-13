interface BpmCorrectionProps {
  onHalve: () => void
  onDouble: () => void
}

/**
 * ½× / 2× buttons for fixing a detected BPM that's off by an octave — the
 * one mistake every tempo detector makes on some songs.
 */
export function BpmCorrection({ onHalve, onDouble }: BpmCorrectionProps) {
  return (
    <span className="bpm-fix" role="group" aria-label="Correct detected BPM">
      <button type="button" className="button button--link" onClick={onHalve} aria-label="Detected BPM is double: halve it" title="Detected BPM too fast? Halve it">
        ½×
      </button>
      <button type="button" className="button button--link" onClick={onDouble} aria-label="Detected BPM is half: double it" title="Detected BPM too slow? Double it">
        2×
      </button>
    </span>
  )
}
