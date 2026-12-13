import { analyzeSong, type SongAnalysis } from '@cadence/analysis'
import { useEffect, useState } from 'react'

export type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing' }
  | { status: 'done'; analysis: SongAnalysis }
  | { status: 'error'; message: string }

/**
 * Detects key and tempo whenever `song` changes (null = nothing loaded), in a
 * background worker. A new song cancels the previous analysis.
 */
export function useSongAnalysis(song: AudioBuffer | null): AnalysisState {
  const [state, setState] = useState<AnalysisState>({ status: 'idle' })

  useEffect(() => {
    if (!song) {
      setState({ status: 'idle' })
      return
    }
    const controller = new AbortController()
    setState({ status: 'analyzing' })
    analyzeSong(song, { signal: controller.signal }).then(
      (analysis) => setState({ status: 'done', analysis }),
      (error: unknown) => {
        if (controller.signal.aborted) return
        setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      },
    )
    return () => controller.abort()
  }, [song])

  return state
}
