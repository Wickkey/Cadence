import { formatSemitones, MAX_SEMITONES, MIN_SEMITONES } from '@cadence/music'
import { MinusIcon, PlusIcon } from './icons'

interface TransposeControlProps {
  semitones: number
  onChange: (semitones: number) => void
}

/** Key change in semitones: −/+ stepper with a reset. */
export function TransposeControl({ semitones, onChange }: TransposeControlProps) {
  const label =
    semitones === 0
      ? 'Original key'
      : `${Math.abs(semitones)} semitone${Math.abs(semitones) === 1 ? '' : 's'} ${semitones > 0 ? 'up' : 'down'}`

  return (
    <div className="control" role="group" aria-labelledby="transpose-label">
      <span id="transpose-label" className="field-label">
        Key
      </span>
      <div className="control__stepper">
        <button
          type="button"
          className="button button--icon"
          onClick={() => onChange(semitones - 1)}
          disabled={semitones <= MIN_SEMITONES}
          aria-label="Transpose down one semitone"
        >
          <MinusIcon />
        </button>
        <output className="control__value" aria-live="polite" aria-label={label}>
          {formatSemitones(semitones)}
        </output>
        <button
          type="button"
          className="button button--icon"
          onClick={() => onChange(semitones + 1)}
          disabled={semitones >= MAX_SEMITONES}
          aria-label="Transpose up one semitone"
        >
          <PlusIcon />
        </button>
      </div>
      <span className="control__caption">{label}</span>
      {semitones !== 0 && (
        <button type="button" className="button button--link" onClick={() => onChange(0)}>
          Reset
        </button>
      )}
    </div>
  )
}
