export interface ProgressInfo {
  /** 0–1. */
  fraction: number
  message: string
}

/** A labelled progress bar (e.g. for stem separation). */
export function SeparationProgress({ progress }: { progress: ProgressInfo }) {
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
