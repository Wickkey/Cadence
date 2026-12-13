import { PlaybackEngine, type Tracks } from '@cadence/audio-engine'
import { useEffect, useRef } from 'react'
import type { VideoState } from '../shared/messages'

/** Re-sync when the stems drift this far from the video. */
const MAX_DRIFT = 0.15

/**
 * Plays separated stems in lockstep with the YouTube video: follows its
 * play/pause, seeks, speed, and corrects drift. Key and mutes apply here.
 */
export function useStemFollower({
  stems,
  active,
  video,
  semitones,
  muted,
}: {
  stems: Tracks | null
  active: boolean
  video: VideoState
  semitones: number
  muted: Record<string, boolean>
}) {
  const engine = useRef<Promise<PlaybackEngine> | null>(null)

  useEffect(() => () => void engine.current?.then((e) => e.dispose()), [])

  useEffect(() => {
    if (!stems) return
    engine.current ??= PlaybackEngine.create()
    void engine.current.then((e) => e.setTracks(stems, { fresh: true }))
  }, [stems])

  useEffect(() => {
    void engine.current?.then((e) => {
      e.setSemitones(semitones)
      for (const [id, m] of Object.entries(muted)) e.setMuted(id, m)
    })
  }, [semitones, muted])

  useEffect(() => {
    const pending = engine.current
    if (!pending) return
    void pending.then(async (e) => {
      const shouldPlay = active && !video.paused && !video.ad
      if (e.rate !== video.rate) e.setRate(video.rate)
      if (!shouldPlay) {
        if (e.isPlaying) e.pause()
        e.seek(video.time)
      } else if (!e.isPlaying) {
        e.seek(video.time)
        await e.play()
      } else if (Math.abs(e.position - video.time) > MAX_DRIFT) {
        e.seek(video.time)
      }
      // Status for debugging and automated checks: <html data-stems="playing" data-stems-drift="12">.
      const root = document.documentElement.dataset
      root.stems = e.isPlaying ? 'playing' : 'paused'
      root.stemsDrift = String(Math.round((e.position - video.time) * 1000))
    })
  }, [active, video])
}
