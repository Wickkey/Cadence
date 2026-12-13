import { bpmAtRate, clampRate, formatRateChange, MAX_RATE, MIN_RATE, rateForBpm } from '@cadence/music'
import { useState, type FormEvent } from 'react'
import { MinusIcon, PlusIcon } from './icons'

interface TempoControlProps {
  /** Current playback rate (1 = original tempo). */
  rate: number
  /** The song's original BPM, or null if unknown (then it works in percent). */
  originalBpm: number | null
  onChange: (rate: number) => void
}

const PERCENT_STEP = 0.05

/**
 * Tempo as a target BPM: −/+ step by 1 BPM, the value can be typed, and a
 * reset returns to the original. Without a known BPM it steps by 5%.
 */
export function TempoControl({ rate, originalBpm, onChange }: TempoControlProps) {
  const bpm = originalBpm ? bpmAtRate(originalBpm, rate) : null
  const [draft, setDraft] = useState<string | null>(null)

  const step = (direction: 1 | -1) => {
    if (originalBpm && bpm) onChange(rateForBpm(Math.round(bpm) + direction, originalBpm))
    else onChange(clampRate(Math.round((rate + direction * PERCENT_STEP) * 100) / 100))
  }

  const commit = (event?: FormEvent) => {
    event?.preventDefault()
    if (draft !== null && originalBpm) {
      const typed = Number(draft)
      if (Number.isFinite(typed) && typed > 0) onChange(rateForBpm(typed, originalBpm))
    }
    setDraft(null)
  }

  const atMin = rate <= MIN_RATE + 1e-9
  const atMax = rate >= MAX_RATE - 1e-9
  const changed = Math.abs(rate - 1) > 1e-9
  const caption = originalBpm
    ? `original ${Math.round(originalBpm)} BPM${changed ? ` · ${formatRateChange(rate)}` : ''}`
    : changed
      ? `${formatRateChange(rate)} speed`
      : 'Original tempo'

  return (
    <div className="control" role="group" aria-labelledby="tempo-label">
      <span id="tempo-label" className="field-label">
        Tempo
      </span>
      <div className="control__stepper">
        <button
          type="button"
          className="button button--icon"
          onClick={() => step(-1)}
          disabled={atMin}
          aria-label={originalBpm ? 'Slower by 1 BPM' : 'Slower by 5%'}
        >
          <MinusIcon />
        </button>
        {bpm !== null ? (
          <form className="control__form" onSubmit={commit}>
            <input
              className="control__input"
              inputMode="numeric"
              aria-label="Tempo in BPM"
              value={draft ?? String(Math.round(bpm))}
              onChange={(event) => setDraft(event.target.value.replace(/[^\d.]/g, ''))}
              onBlur={() => commit()}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setDraft(null)
              }}
            />
            <span className="control__unit">BPM</span>
          </form>
        ) : (
          <output className="control__value" aria-live="polite">
            {Math.round(rate * 100)}%
          </output>
        )}
        <button
          type="button"
          className="button button--icon"
          onClick={() => step(1)}
          disabled={atMax}
          aria-label={originalBpm ? 'Faster by 1 BPM' : 'Faster by 5%'}
        >
          <PlusIcon />
        </button>
      </div>
      <span className="control__caption">{caption}</span>
      {changed && (
        <button type="button" className="button button--link" onClick={() => onChange(1)}>
          Reset
        </button>
      )}
    </div>
  )
}
