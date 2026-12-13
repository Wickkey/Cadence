import type { SeparationProgress as SeparationProgressState } from '../features/stem-separation/types'

export function SeparationProgress({ progress }: { progress: SeparationProgressState }) {
  const percent = Math.round(progress.fraction * 100)
  return (
    <div className="progress">
      <div
        className="progress__bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={progress.message}
      >
        <div className="progress__fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="progress__message" aria-live="polite">
        {progress.message}
      </p>
    </div>
  )
}
