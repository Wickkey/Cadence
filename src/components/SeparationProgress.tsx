import type { SeparationProgress as SeparationProgressState } from '../features/stem-separation/types'

export function SeparationProgress({
  progress,
}: {
  progress: SeparationProgressState
}) {
  if (progress.phase === 'idle') return null

  return (
    <div className="progress">
      <div className="progress__bar">
        <div
          className="progress__fill"
          style={{ width: `${Math.round(progress.fraction * 100)}%` }}
        />
      </div>
      <p className="progress__message">{progress.message}</p>
    </div>
  )
}
