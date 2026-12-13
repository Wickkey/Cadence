import { detectChords, type ChordAnalysis } from '@cadence/chords'
import { useEffect, useState } from 'react'

export type ChordsState =
  | { status: 'idle' }
  | { status: 'detecting' }
  | { status: 'done'; analysis: ChordAnalysis }
  | { status: 'error'; message: string }

/** Recognizes chords whenever `song` changes (null = nothing loaded), in a background worker. */
export function useChords(song: AudioBuffer | null): ChordsState {
  const [state, setState] = useState<ChordsState>({ status: 'idle' })
  useEffect(() => {
    if (!song) {
      setState({ status: 'idle' })
      return
    }
    const controller = new AbortController()
    setState({ status: 'detecting' })
    detectChords(song, { signal: controller.signal }).then(
      (analysis) => setState({ status: 'done', analysis }),
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      },
    )
    return () => controller.abort()
  }, [song])
  return state
}
