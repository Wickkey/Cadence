import { useCallback, useEffect, useRef, useState } from 'react'
import { PlaybackEngine, type Tracks } from '../../audio/PlaybackEngine'
import { clampSemitones } from '../../lib/music'

export interface PlayerState {
  isPlaying: boolean
  position: number
  duration: number
  semitones: number
  muted: Record<string, boolean>
}

const initialState: PlayerState = {
  isPlaying: false,
  position: 0,
  duration: 0,
  semitones: 0,
  muted: {},
}

/** React wrapper around PlaybackEngine: exposes state and stable actions. */
export function usePlayer() {
  const [state, setState] = useState<PlayerState>(initialState)
  const engineRef = useRef<Promise<PlaybackEngine> | null>(null)
  const frameRef = useRef(0)

  // Created lazily (the first time a song loads), then reused.
  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = PlaybackEngine.create().then((engine) => {
        engine.onEnded = () =>
          setState((s) => ({ ...s, isPlaying: false, position: engine.duration }))
        return engine
      })
    }
    return engineRef.current
  }, [])

  useEffect(
    () => () => {
      cancelAnimationFrame(frameRef.current)
      void engineRef.current?.then((engine) => engine.dispose())
    },
    [],
  )

  // Follow the playhead while playing.
  useEffect(() => {
    if (!state.isPlaying) return
    let active = true
    void getEngine().then((engine) => {
      const tick = () => {
        if (!active) return
        setState((s) => ({ ...s, position: engine.position }))
        frameRef.current = requestAnimationFrame(tick)
      }
      tick()
    })
    return () => {
      active = false
      cancelAnimationFrame(frameRef.current)
    }
  }, [state.isPlaying, getEngine])

  /** Loads new tracks; `fresh` starts over (new song) instead of continuing. */
  const load = useCallback(
    async (tracks: Tracks, { fresh }: { fresh: boolean }) => {
      const engine = await getEngine()
      engine.setTracks(tracks, { fresh })
      setState((s) => ({
        ...s,
        isPlaying: engine.isPlaying,
        position: engine.position,
        duration: engine.duration,
        muted: Object.fromEntries(
          Object.keys(tracks).map((id) => [id, !fresh && !!s.muted[id]]),
        ),
      }))
    },
    [getEngine],
  )

  const togglePlay = useCallback(async () => {
    const engine = await getEngine()
    if (engine.isPlaying) engine.pause()
    else await engine.play()
    setState((s) => ({ ...s, isPlaying: engine.isPlaying, position: engine.position }))
  }, [getEngine])

  const seek = useCallback(
    async (position: number) => {
      const engine = await getEngine()
      engine.seek(position)
      setState((s) => ({ ...s, position: engine.position }))
    },
    [getEngine],
  )


  const setSemitones = useCallback(
    async (semitones: number) => {
      const value = clampSemitones(semitones)
      setState((s) => ({ ...s, semitones: value }))
      ;(await getEngine()).setSemitones(value)
    },
    [getEngine],
  )

  const setMuted = useCallback(
    async (id: string, muted: boolean) => {
      setState((s) => ({ ...s, muted: { ...s.muted, [id]: muted } }))
      ;(await getEngine()).setMuted(id, muted)
    },
    [getEngine],
  )

  return { state, load, togglePlay, seek, setSemitones, setMuted }
}
