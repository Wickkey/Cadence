import { useCallback, useState } from 'react'
import { renderMix } from '../../audio/renderMix'
import { audioBufferToWav } from '../../audio/wav'
import { saveBlob } from '../../lib/download'
import { transposedFilename } from '../../lib/music'

/**
 * Renders tracks at a key and saves them as WAV. `exporting` names the job in
 * progress (so its button can show a busy state); one export runs at a time.
 */
export function useExport() {
  const [exporting, setExporting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const exportTracks = useCallback(
    async (job: string, tracks: AudioBuffer[], semitones: number, baseName: string) => {
      setExporting(job)
      setError(null)
      try {
        const rendered = await renderMix(tracks, semitones)
        saveBlob(audioBufferToWav(rendered), transposedFilename(baseName, semitones))
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setExporting(null)
      }
    },
    [],
  )

  return { exporting, error, exportTracks }
}
