import { audioBufferToWav, renderMix, saveBlob } from '@cadence/audio-engine'
import { exportFilename } from '@cadence/music'
import { useCallback, useState } from 'react'

export interface ExportSettings {
  semitones: number
  rate: number
  /** The BPM at `rate`, if known — used in the filename. */
  bpm?: number | null
}

/**
 * Renders tracks at a key and tempo and saves them as WAV. `exporting` names
 * the job in progress (so its button can show a busy state); one at a time.
 */
export function useExport() {
  const [exporting, setExporting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const exportTracks = useCallback(
    async (job: string, tracks: AudioBuffer[], settings: ExportSettings, baseName: string) => {
      setExporting(job)
      setError(null)
      try {
        const rendered = await renderMix(tracks, { semitones: settings.semitones, rate: settings.rate })
        saveBlob(audioBufferToWav(rendered), exportFilename(baseName, settings))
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
