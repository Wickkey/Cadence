import { useEffect, useMemo } from 'react'
import { STEM_NAMES } from '../lib/constants'
import { audioBufferToWav } from '../features/stem-separation/wavEncoder'
import type { StemBuffers } from '../features/stem-separation/types'

export function StemPlayer({ stems }: { stems: StemBuffers }) {
  const urls = useMemo(() => {
    const entries = STEM_NAMES.map((stem) => {
      const blob = audioBufferToWav(stems[stem])
      return [stem, URL.createObjectURL(blob)] as const
    })
    return Object.fromEntries(entries) as Record<(typeof STEM_NAMES)[number], string>
  }, [stems])

  useEffect(() => {
    return () => {
      Object.values(urls).forEach((url) => URL.revokeObjectURL(url))
    }
  }, [urls])

  return (
    <div className="stem-player">
      {STEM_NAMES.map((stem) => (
        <div key={stem} className="stem-player__row">
          <span className="stem-player__name">{stem}</span>
          <audio controls src={urls[stem]} />
          <a href={urls[stem]} download={`${stem}.wav`}>
            Download
          </a>
        </div>
      ))}
    </div>
  )
}
