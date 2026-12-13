import {
  alignCandidates,
  findLyrics,
  lyricsFromCandidate,
  parseLrc,
  searchLyrics,
  shiftLines,
  transcribeLyrics,
  vocalEnvelope,
  type LyricLine,
  type Lyrics,
  type LyricsCandidate,
} from '@cadence/lyrics'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export type LyricsStatus = 'idle' | 'searching' | 'found' | 'not-found' | 'transcribing' | 'error'

export interface LyricsState {
  status: LyricsStatus
  /** The text searched for (editable by the user). */
  query: string
  candidates: LyricsCandidate[]
  selectedId: number | null
  /** The lyrics shown, with all offsets applied. */
  lyrics: Lyrics | null
  /** Offset found by aligning with the vocals (s), if aligned. */
  autoOffset: number | null
  /** Alignment score of the shown lyrics (0–1), if aligned. */
  alignment: number | null
  /** User nudge on top of the automatic offset (s). */
  nudge: number
  /** False when the match is uncertain ("is this the right song?"). */
  confident: boolean
  progress: { stage: 'download' | 'transcribe'; fraction: number } | null
  error: string | null
}

const initial: LyricsState = {
  status: 'idle',
  query: '',
  candidates: [],
  selectedId: null,
  lyrics: null,
  autoOffset: null,
  alignment: null,
  nudge: 0,
  confident: false,
  progress: null,
  error: null,
}

function monoOf(buffer: AudioBuffer): Float32Array {
  const mono = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c)
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / buffer.numberOfChannels
  }
  return mono
}

const linesOf = (c: LyricsCandidate): LyricLine[] | null => (c.syncedLyrics ? parseLrc(c.syncedLyrics) : null)

export interface UseLyricsInput {
  /** The song's title (file name, YouTube title…); '' = nothing loaded. */
  title: string
  /** Song length in seconds (helps pick the right version). */
  duration: number
  /** The song's audio, for transcription (null if not available yet). */
  audio: AudioBuffer | null
  /** Separated vocals: enables automatic alignment, and cleaner transcription. */
  vocals: AudioBuffer | null
}

/**
 * Lyrics for a song: looked up on LRCLIB by title, then — once separated
 * vocals exist — checked against the singing to pick the right version and
 * line it up in time. Whisper transcription is available on request.
 */
export function useLyrics({ title, duration, audio, vocals }: UseLyricsInput) {
  const [state, setState] = useState<LyricsState>(initial)
  const run = useRef<AbortController | null>(null)
  const envelope = useMemo(() => (vocals ? vocalEnvelope(monoOf(vocals), vocals.sampleRate) : null), [vocals])
  /** Whether the user picked a version by hand (then alignment only shifts it). */
  const manual = useRef(false)

  const show = useCallback((candidates: LyricsCandidate[], picked: LyricsCandidate | undefined, confident: boolean, query: string) => {
    setState((s) => ({
      ...s,
      status: picked ? 'found' : 'not-found',
      query,
      candidates,
      selectedId: picked?.id ?? null,
      lyrics: picked ? lyricsFromCandidate(picked) : null,
      autoOffset: null,
      alignment: null,
      nudge: 0,
      confident,
      error: null,
    }))
  }, [])

  // Search when a new song loads.
  useEffect(() => {
    run.current?.abort()
    manual.current = false
    if (!title) {
      setState(initial)
      return
    }
    const controller = new AbortController()
    run.current = controller
    setState({ ...initial, status: 'searching' })
    findLyrics(title, { duration: duration || undefined, signal: controller.signal }).then(
      ({ query, candidates, confident }) => !controller.signal.aborted && show(candidates, candidates[0], confident, query),
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ ...initial, status: 'error', error: String(error instanceof Error ? error.message : error) })
      },
    )
    return () => controller.abort()
    // Re-search per title; a duration that arrives later doesn't restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, show])

  // With vocals: align. Automatically chosen lyrics may switch to the version that fits the singing best.
  useEffect(() => {
    if (!envelope || state.status !== 'found' || state.lyrics?.source !== 'lrclib' || state.autoOffset !== null) return
    // Only real contenders: the best name match, with enough sung lines to judge (a 1-line
    // entry can "align" with anything).
    const bestMatch = Math.max(0, ...state.candidates.map((c) => c.titleMatch))
    const enoughLines = (c: LyricsCandidate) => (linesOf(c)?.filter((l) => l.text.trim()).length ?? 0) >= 6
    const pool = manual.current
      ? state.candidates.filter((c) => c.id === state.selectedId)
      : state.candidates.filter((c) => c.synced && c.titleMatch === bestMatch && enoughLines(c))
    const [best] = alignCandidates(pool, linesOf, envelope)
    if (!best) return
    setState((s) => ({
      ...s,
      selectedId: best.candidate.id,
      lyrics: { ...lyricsFromCandidate(best.candidate), lines: best.lines },
      autoOffset: best.alignment.offset,
      alignment: best.alignment.score,
      confident: s.confident || best.alignment.score > 0.45,
    }))
  }, [envelope, state.status, state.lyrics, state.autoOffset, state.candidates, state.selectedId])

  const search = useCallback(
    async (query: string) => {
      run.current?.abort()
      const controller = new AbortController()
      run.current = controller
      manual.current = false
      setState((s) => ({ ...s, status: 'searching', query }))
      try {
        const candidates = await searchLyrics(query, { duration: duration || undefined, title, signal: controller.signal })
        if (!controller.signal.aborted) show(candidates, candidates[0], false, query)
      } catch (error) {
        if (!controller.signal.aborted) setState((s) => ({ ...s, status: 'error', error: String(error instanceof Error ? error.message : error) }))
      }
    },
    [duration, title, show],
  )

  const select = useCallback((id: number) => {
    manual.current = true
    setState((s) => {
      const picked = s.candidates.find((c) => c.id === id)
      return picked ? { ...s, selectedId: id, lyrics: lyricsFromCandidate(picked), autoOffset: null, alignment: null, nudge: 0 } : s
    })
  }, [])

  const nudgeBy = useCallback((delta: number) => setState((s) => ({ ...s, nudge: Math.round((s.nudge + delta) * 10) / 10 })), [])

  const transcribe = useCallback(
    async (language: string) => {
      const source = vocals ?? audio
      if (!source) return
      run.current?.abort()
      const controller = new AbortController()
      run.current = controller
      setState((s) => ({ ...s, status: 'transcribing', progress: { stage: 'download', fraction: 0 }, error: null }))
      try {
        const lyrics = await transcribeLyrics(source, {
          language,
          signal: controller.signal,
          onProgress: (progress) => setState((s) => ({ ...s, progress })),
        })
        if (!controller.signal.aborted) {
          setState((s) => ({ ...s, status: 'found', lyrics, selectedId: null, autoOffset: null, alignment: null, nudge: 0, confident: true, progress: null }))
        }
      } catch (error) {
        if (!controller.signal.aborted) setState((s) => ({ ...s, status: 'error', progress: null, error: String(error instanceof Error ? error.message : error) }))
      }
    },
    [audio, vocals],
  )

  const lines = useMemo(() => (state.lyrics ? shiftLines(state.lyrics.lines, state.nudge) : []), [state.lyrics, state.nudge])
  return { state, lines, search, select, nudgeBy, transcribe }
}
