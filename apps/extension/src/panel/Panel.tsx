import { bpmAtRate, transposeKey } from '@cadence/music'
import { WHISPER_LANGUAGES } from '@cadence/lyrics'
import { useChords, useChordSheet, useExport, useLyrics, useSongAnalysis, useStemSeparation } from '@cadence/react'
import {
  BpmCorrection,
  ChordStrip,
  KeyBadge,
  LyricsSheet,
  LyricsToolbar,
  SeparationProgress,
  StemList,
  TempoControl,
  TransposeControl,
} from '@cadence/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ToPanel } from '../shared/messages'
import { useBridge } from './bridge'
import { assembleCapture } from './capture'
import { useStemFollower } from './useStemFollower'

const MODEL_URL = chrome.runtime.getURL('models/htdemucs-web.onnx')
const STEM_ITEMS = (['vocals', 'drums', 'bass', 'other'] as const).map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }))

type Prepare =
  | { status: 'idle' }
  | { status: 'capturing'; fraction: number }
  | { status: 'assembling' }
  | { status: 'ready' }
  | { status: 'error'; message: string }

export function Panel() {
  const [semitones, setSemitones] = useState(0)
  const [karaoke, setKaraoke] = useState(false)
  const [useStems, setUseStems] = useState(true)
  const [muted, setMuted] = useState<Record<string, boolean>>({})
  const [bpmFactor, setBpmFactor] = useState(1)
  const [prepare, setPrepare] = useState<Prepare>({ status: 'idle' })
  const [song, setSong] = useState<AudioBuffer | null>(null)
  const [audioError, setAudioError] = useState<string | null>(null)
  const chunks = useRef<Float32Array[][]>([])

  const separation = useStemSeparation({ modelUrl: MODEL_URL })
  const { exporting, error: exportError, exportTracks } = useExport()
  const { stems, separate, reset: resetSeparation } = separation

  const onMessage = useCallback(
    (message: ToPanel) => {
      switch (message.type) {
        case 'reset':
          chunks.current = []
          setSong(null)
          setPrepare({ status: 'idle' })
          setKaraoke(false)
          setMuted({})
          setBpmFactor(1)
          resetSeparation()
          return
        case 'capture-progress':
          setPrepare({ status: 'capturing', fraction: message.fraction })
          return
        case 'capture-chunk':
          chunks.current.push(message.channels)
          return
        case 'capture-done':
          setPrepare({ status: 'assembling' })
          assembleCapture(chunks.current, message.sampleRate).then(
            (buffer) => {
              chunks.current = []
              setSong(buffer)
              setPrepare({ status: 'ready' })
            },
            (error: unknown) => setPrepare({ status: 'error', message: String(error instanceof Error ? error.message : error) }),
          )
          return
        case 'capture-error':
          chunks.current = []
          setPrepare({ status: 'error', message: message.message })
          return
        case 'audio-error':
          setAudioError(message.message)
          return
      }
    },
    [resetSeparation],
  )
  const { video, position, send } = useBridge(onMessage)

  // Separate as soon as the capture is assembled.
  useEffect(() => {
    if (song) void separate(song)
  }, [song, separate])

  const stemsActive = !!stems && useStems
  const sendSettings = useCallback(
    (patch: Partial<{ semitones: number; rate: number; karaoke: boolean; muteOriginal: boolean }>) =>
      send({
        type: 'settings',
        settings: { semitones, rate: video.rate, karaoke, muteOriginal: stemsActive, ...patch },
      }),
    [send, semitones, video.rate, karaoke, stemsActive],
  )
  // Mute the video's own audio while stems play, and back.
  useEffect(() => {
    sendSettings({ muteOriginal: stemsActive })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stemsActive])

  useStemFollower({ stems, active: stemsActive, video, semitones, muted })

  const analysis = useSongAnalysis(song)
  const chords = useChords(song)
  const lyrics = useLyrics({ title: video.title, duration: video.duration, audio: song, vocals: stems?.vocals ?? null })
  const detected = analysis.status === 'done' ? analysis.analysis : null
  const originalBpm = detected && detected.tempo.bpm > 0 ? detected.tempo.bpm * bpmFactor : null
  const sheet = useChordSheet({
    chords: chords.status === 'done' ? chords.analysis.segments : null,
    lines: lyrics.lines,
    semitones,
    key: detected ? transposeKey(detected.key.key, semitones) : null,
    position,
    duration: video.duration,
  })

  const sep = separation.progress
  const separating = sep.phase !== 'idle' && sep.phase !== 'done' && sep.phase !== 'error'
  const busyLyrics =
    lyrics.state.status === 'searching'
      ? 'Searching for lyrics…'
      : lyrics.state.status === 'transcribing' && lyrics.state.progress
        ? lyrics.state.progress.stage === 'download'
          ? `Downloading Whisper (one time) ${Math.round(lyrics.state.progress.fraction * 100)}%…`
          : 'Transcribing the vocals…'
        : lyrics.state.status === 'not-found'
          ? 'No lyrics found online. Search by name, or Prepare and transcribe.'
          : lyrics.state.status === 'error'
            ? `Lyrics: ${lyrics.state.error}`
            : null

  useEffect(() => {
    document.documentElement.dataset.theme = video.dark ? 'dark' : 'light'
  }, [video.dark])

  if (!video.videoId) {
    return <p className="panel__empty">Open a YouTube video to use Cadence.</p>
  }

  return (
    <div className="panel">
      <header className="panel__header">
        <span className="panel__brand">Cadence</span>
        {(detected || analysis.status === 'analyzing') && (
          <KeyBadge
            musicalKey={detected?.key.key ?? null}
            confidence={detected?.key.confidence}
            semitones={semitones}
            analyzing={analysis.status === 'analyzing'}
          />
        )}
        {originalBpm && <span className="badge">{Math.round(bpmAtRate(originalBpm, video.rate))} BPM</span>}
      </header>

      {audioError && (
        <p className="status status--error" role="alert">
          Couldn't attach to the video's audio: {audioError}
        </p>
      )}

      <section className="panel__section">
        <TransposeControl
          semitones={semitones}
          onChange={(n) => {
            const value = Math.max(-12, Math.min(12, n))
            setSemitones(value)
            sendSettings({ semitones: value })
          }}
        />
        <div className="controls__tempo">
          <TempoControl rate={video.rate} originalBpm={originalBpm} onChange={(rate) => sendSettings({ rate })} />
          {originalBpm && <BpmCorrection onHalve={() => setBpmFactor((f) => f / 2)} onDouble={() => setBpmFactor((f) => f * 2)} />}
        </div>
        {!stemsActive && (
          <label className="panel__toggle">
            <input
              type="checkbox"
              checked={karaoke}
              onChange={(e) => {
                setKaraoke(e.target.checked)
                sendSettings({ karaoke: e.target.checked })
              }}
            />
            Quick vocal cut <span className="panel__hint">(rough; Prepare for clean stems)</span>
          </label>
        )}
      </section>

      <section className="panel__section">
        {prepare.status === 'idle' && (
          <div className="panel__prepare">
            <button type="button" className="button button--primary" onClick={() => send({ type: 'prepare' })} disabled={video.ad}>
              Prepare
            </button>
            <span className="panel__hint">
              Plays the video silently at 2× once ({Math.ceil(video.duration / 2)} s) to split the stems and find key, BPM and
              chords.
            </span>
          </div>
        )}
        {prepare.status === 'capturing' && (
          <div className="panel__prepare">
            <SeparationProgress progress={{ fraction: prepare.fraction, message: `Listening to the song… ${Math.round(prepare.fraction * 100)}%` }} />
            <button type="button" className="button button--link" onClick={() => send({ type: 'cancel-prepare' })}>
              Cancel
            </button>
          </div>
        )}
        {prepare.status === 'assembling' && <p className="status">Preparing the audio…</p>}
        {prepare.status === 'error' && (
          <p className="status status--error" role="alert">
            Prepare failed: {prepare.message}{' '}
            <button type="button" className="button button--link" onClick={() => setPrepare({ status: 'idle' })}>
              Try again
            </button>
          </p>
        )}
        {separating && <SeparationProgress progress={sep} />}
        {exportError && (
          <p className="status status--error" role="alert">
            Download failed: {exportError}
          </p>
        )}
        {sep.phase === 'error' && (
          <p className="status status--error" role="alert">
            Separation failed: {sep.message}
          </p>
        )}
        {stems && (
          <>
            <label className="panel__toggle">
              <input type="checkbox" checked={useStems} onChange={(e) => setUseStems(e.target.checked)} />
              Play separated stems
            </label>
            {useStems && (
              <StemList
                stems={STEM_ITEMS}
                muted={muted}
                exporting={exporting}
                onToggleMute={(id) => setMuted((m) => ({ ...m, [id]: !m[id] }))}
                onDownload={(id) => {
                  const stem = stems[id as keyof typeof stems]
                  const bpm = originalBpm ? bpmAtRate(originalBpm, video.rate) : null
                  void exportTracks(id, [stem], { semitones, rate: video.rate, bpm }, `${video.title} - ${id}`)
                }}
              />
            )}
          </>
        )}
      </section>

      <section className="panel__section">
        <ChordStrip
          current={sheet.current}
          next={sheet.next}
          nextIn={sheet.nextIn}
          status={!song ? 'Chords appear after Prepare' : chords.status === 'detecting' ? 'Detecting chords…' : undefined}
        />
        <LyricsSheet lines={sheet.lines} activeIndex={sheet.activeIndex} onSeek={(time) => send({ type: 'seek', time })} />
        <LyricsToolbar
          title={lyrics.state.lyrics?.title ?? null}
          credit={lyrics.state.lyrics?.credit ?? null}
          uncertain={lyrics.state.status === 'found' && !lyrics.state.confident}
          versions={lyrics.state.candidates.slice(0, 12).map((c) => ({
            id: c.id,
            label: `${c.trackName} — ${c.artistName} (${Math.round(c.duration)} s${c.synced ? '' : ', untimed'})`,
          }))}
          selectedId={lyrics.state.selectedId}
          onSelect={lyrics.select}
          offset={(lyrics.state.autoOffset ?? 0) + lyrics.state.nudge}
          aligned={lyrics.state.autoOffset !== null}
          onNudge={lyrics.nudgeBy}
          query={lyrics.state.query}
          onSearch={(q) => void lyrics.search(q)}
          languages={WHISPER_LANGUAGES}
          onTranscribe={(lang) => void lyrics.transcribe(lang)}
          busy={busyLyrics}
        />
      </section>

      <footer className="panel__footer">
        All processing on your device. Lyrics: LRCLIB (only the title is sent). Chords: ChordMini (MIT). Keys: Keysh (CC BY-NC-SA
        4.0). Personal use.
      </footer>
    </div>
  )
}

