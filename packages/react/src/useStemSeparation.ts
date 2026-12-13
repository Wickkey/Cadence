import {
  StemSeparator,
  type SeparationProgress,
  type StemBuffers,
  type StemSeparatorOptions,
} from '@cadence/stem-separation'
import { useCallback, useEffect, useRef, useState } from 'react'

const idle: SeparationProgress = { phase: 'idle', fraction: 0, message: '' }

/**
 * React wrapper around @cadence/stem-separation's StemSeparator. Starts only
 * when `separate` is called; `reset` cancels any run in progress (e.g. when
 * a different song is loaded). `options` is read once, on first use.
 */
export function useStemSeparation(options: StemSeparatorOptions) {
  const [progress, setProgress] = useState<SeparationProgress>(idle)
  const [stems, setStems] = useState<StemBuffers | null>(null)
  const optionsRef = useRef(options)
  const separatorRef = useRef<StemSeparator | null>(null)
  const runRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    runRef.current?.abort()
    runRef.current = null
    setStems(null)
    setProgress(idle)
  }, [])

  useEffect(
    () => () => {
      runRef.current?.abort()
      separatorRef.current?.dispose()
    },
    [],
  )

  const separate = useCallback(async (song: AudioBuffer) => {
    runRef.current?.abort()
    const run = new AbortController()
    runRef.current = run
    separatorRef.current ??= new StemSeparator(optionsRef.current)
    setStems(null)
    try {
      const result = await separatorRef.current.separate(song, {
        signal: run.signal,
        onProgress: setProgress,
      })
      if (!run.signal.aborted) setStems(result)
    } catch (error) {
      if (run.signal.aborted) return
      setProgress({
        phase: 'error',
        fraction: 0,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }, [])

  return { progress, stems, separate, reset }
}
