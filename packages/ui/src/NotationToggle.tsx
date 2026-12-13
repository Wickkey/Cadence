export type Notation = 'letters' | 'numerals'

interface NotationToggleProps {
  value: Notation
  onChange: (value: Notation) => void
  /** e.g. "E major": numerals are relative to it. Null disables numerals. */
  keyName: string | null
}

/** Switches chord names between letters (Am F C G) and Roman numerals (vi IV I V). */
export function NotationToggle({ value, onChange, keyName }: NotationToggleProps) {
  const numeralsOff = !keyName
  return (
    <div className="notation" role="group" aria-label="Chord notation">
      <button
        type="button"
        className="notation__option"
        aria-pressed={value === 'letters' || numeralsOff}
        onClick={() => onChange('letters')}
        title="Chord names (Am, F, C, G)"
      >
        Letters
      </button>
      <button
        type="button"
        className="notation__option"
        aria-pressed={value === 'numerals' && !numeralsOff}
        onClick={() => onChange('numerals')}
        disabled={numeralsOff}
        title={keyName ? `Roman numerals in ${keyName} (vi, IV, I, V)` : 'Numerals need the song’s key'}
      >
        Numerals
      </button>
    </div>
  )
}
