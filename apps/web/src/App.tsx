import { decodeAndResample } from '@cadence/audio-engine'
import { WHISPER_LANGUAGES } from '@cadence/lyrics'
import { bpmAtRate, keyName, stripExtension, transposeKey } from '@cadence/music'
import {
  useChordNotation,
  useChords,
  useChordSheet,
  useExport,
  useLyrics,
  usePlayer,
  useSongAnalysis,
  useStemSeparation,
} from '@cadence/react'
import { STEM_NAMES, type StemName } from '@cadence/stem-separation'
import {
  BpmCorrection,
  ChordStrip,
  DownloadIcon,
  FileDropzone,
  KeyBadge,
  LyricsSheet,
  LyricsToolbar,
  NotationToggle,
  SeparationProgress,
  StemList,
  TempoControl,
  Transport,
  TransposeControl,
  type StemItem,
} from '@cadence/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { MODEL_URL } from './config'

interface Song {
  name: string
  /** The original file name, used to look up lyrics. */
  fileName: string
  buffer: AudioBuffer
}

type LoadState =
  | { status: 'idle' }
  | { status: 'decoding'; name: string }
  | { status: 'error'; message: string }

const STEM_LABELS: Record<StemName, string> = {
  vocals: 'Vocals',
  drums: 'Drums',
  bass: 'Bass',
  other: 'Other',
}
// Vocals first: muting them is the main karaoke use.
const STEM_ITEMS: StemItem[] = (['vocals', 'drums', 'bass', 'other'] as const).map((id) => ({
  id,
  label: STEM_LABELS[id],
}))

function App() {
  const [song, setSong] = useState<Song | null>(null)
  const [loadState, setLoadState] = useState<LoadState>({ status: 'idle' })
  /** User's ½× / 2× correction of the detected BPM. */
  const [bpmFactor, setBpmFactor] = useState(1)
  const loadRunRef = useRef(0)

  const player = usePlayer()
  const separation = useStemSeparation({ modelUrl: MODEL_URL })
  const analysis = useSongAnalysis(song?.buffer ?? null)
  const chords = useChords(song?.buffer ?? null)
  const { exporting, error: exportError, exportTracks } = useExport()
  const { load: loadTracks, setRate, setSemitones } = player
  const { stems, reset: resetSeparation } = separation
  const lyrics = useLyrics({
    title: song?.fileName ?? '',
    duration: song?.buffer.duration ?? 0,
    audio: song?.buffer ?? null,
    vocals: stems?.vocals ?? null,
  })

  const handleFile = useCallback(
    async (file: File) => {
      const run = ++loadRunRef.current
      resetSeparation()
      setLoadState({ status: 'decoding', name: file.name })
      try {
        const buffer = await decodeAndResample(file)
        if (run !== loadRunRef.current) return
        setSong({ name: stripExtension(file.name), fileName: file.name, buffer })
        setBpmFactor(1)
        await loadTracks({ original: buffer }, { fresh: true })
        // A new song starts at its own tempo (the key setting carries over,
        // as before, for singers who always want the same shift).
        await setRate(1)
        setLoadState({ status: 'idle' })
      } catch (error) {
        if (run !== loadRunRef.current) return
        setLoadState({
          status: 'error',
          message: `Couldn't read “${file.name}”. ${error instanceof Error ? error.message : ''}`.trim(),
        })
      }
    },
    [loadTracks, resetSeparation, setRate],
  )

  const handleRejected = useCallback((file: File) => {
    setLoadState({ status: 'error', message: `“${file.name}” doesn't look like an audio file.` })
  }, [])

  // Once stems are ready, play them instead of the original (same position,
  // key and tempo) so they can be muted individually.
  useEffect(() => {
    if (stems) void loadTracks(stems, { fresh: false })
  }, [stems, loadTracks])

  const { semitones, rate, muted } = player.state
  const detected = analysis.status === 'done' ? analysis.analysis : null
  const originalBpm = detected && detected.tempo.bpm > 0 ? detected.tempo.bpm * bpmFactor : null
  const exportSettings = { semitones, rate, bpm: originalBpm ? bpmAtRate(originalBpm, rate) : null }

  const heardKey = detected ? transposeKey(detected.key.key, semitones) : null
  const [notation, setNotation] = useChordNotation()
  const sheet = useChordSheet({
    notation,
    chords: chords.status === 'done' ? chords.analysis.segments : null,
    lines: lyrics.lines,
    semitones,
    key: heardKey,
    position: player.state.position,
    duration: player.state.duration,
  })
  const lyricsBusy =
    lyrics.state.status === 'searching'
      ? 'Searching for lyrics…'
      : lyrics.state.status === 'transcribing' && lyrics.state.progress
        ? lyrics.state.progress.stage === 'download'
          ? `Downloading Whisper (one time) ${Math.round(lyrics.state.progress.fraction * 100)}%…`
          : 'Transcribing the vocals… (a minute or two)'
        : lyrics.state.status === 'not-found'
          ? 'No lyrics found online. Search by name, or transcribe them.'
          : lyrics.state.status === 'error'
            ? `Lyrics: ${lyrics.state.error}`
            : null
  const totalOffset = (lyrics.state.autoOffset ?? 0) + lyrics.state.nudge

  const audibleStems = stems ? STEM_NAMES.filter((s) => !muted[s]) : []
  const mixTracks = song ? (stems ? audibleStems.map((s) => stems[s]) : [song.buffer]) : []

  const downloadMix = () => {
    if (song && mixTracks.length > 0) void exportTracks('mix', mixTracks, exportSettings, song.name)
  }
  const downloadStem = (id: string) => {
    const stem = id as StemName
    if (song && stems) void exportTracks(stem, [stems[stem]], exportSettings, `${song.name} - ${stem}`)
  }

  const isDecoding = loadState.status === 'decoding'
  const sep = separation.progress
  const isSeparating = sep.phase !== 'idle' && sep.phase !== 'done' && sep.phase !== 'error'
  const mixLabel = stems && audibleStems.length < STEM_NAMES.length ? 'Download mix' : 'Download song'

  return (
    <div className="page">
      <header className="header">
        <h1 className="header__title">Cadence</h1>
        <p className="header__subtitle">
          Change the key and tempo of any song you own, see its key and BPM, and split it into
          vocals, drums, bass and more — entirely in your browser.
        </p>
      </header>

      <main className="stack">
        <FileDropzone
          compact={song !== null}
          disabled={isDecoding}
          onFileSelected={handleFile}
          onRejected={handleRejected}
        />

        {isDecoding && <p className="status">Reading “{loadState.name}”…</p>}
        {loadState.status === 'error' && (
          <p className="status status--error" role="alert">
            {loadState.message}
          </p>
        )}

        {song && (
          <section className="card" aria-labelledby="song-title">
            <div className="card__header">
              <h2 id="song-title" className="card__title" title={song.name}>
                {song.name}
              </h2>
              <KeyBadge
                musicalKey={detected?.key.key ?? null}
                confidence={detected?.key.confidence}
                semitones={semitones}
                analyzing={analysis.status === 'analyzing'}
              />
            </div>

            <Transport
              isPlaying={player.state.isPlaying}
              position={player.state.position}
              duration={player.state.duration}
              onTogglePlay={() => void player.togglePlay()}
              onSeek={player.seek}
            />

            <div className="controls">
              <TransposeControl semitones={semitones} onChange={(n) => void setSemitones(n)} />
              <div className="controls__tempo">
                <TempoControl rate={rate} originalBpm={originalBpm} onChange={(r) => void setRate(r)} />
                {originalBpm && (
                  <BpmCorrection
                    onHalve={() => setBpmFactor((f) => f / 2)}
                    onDouble={() => setBpmFactor((f) => f * 2)}
                  />
                )}
              </div>
            </div>

            <div className="card__row card__row--end">
              <button
                type="button"
                className="button button--secondary"
                onClick={downloadMix}
                disabled={exporting !== null || mixTracks.length === 0}
              >
                <DownloadIcon />
                <span className="button__text">{exporting === 'mix' ? 'Preparing…' : mixLabel}</span>
              </button>
            </div>
          </section>
        )}

        {song && (
          <section className="card" aria-labelledby="sheet-title">
            <div className="card__header">
              <h2 id="sheet-title" className="card__title">
                Chords &amp; lyrics
              </h2>
              <span className="card__meta">
                <NotationToggle value={notation} onChange={setNotation} keyName={heardKey ? keyName(heardKey) : null} />
              </span>
            </div>
            {!stems && lyrics.state.lyrics?.source === 'lrclib' && (
              <p className="status">Tip: separate the stems and the lyrics line up with the vocals automatically.</p>
            )}
            <ChordStrip
              current={sheet.current}
              next={sheet.next}
              nextIn={sheet.nextIn}
              status={chords.status === 'detecting' ? 'Detecting chords…' : chords.status === 'error' ? `Chords failed: ${chords.message}` : undefined}
            />
            <LyricsSheet lines={sheet.lines} activeIndex={sheet.activeIndex} onSeek={(t) => void player.seek(t)} />
            <LyricsToolbar
              title={lyrics.state.lyrics?.title ?? null}
              credit={lyrics.state.lyrics?.credit ?? null}
              uncertain={lyrics.state.status === 'found' && !lyrics.state.confident}
              versions={lyrics.state.candidates.slice(0, 12).map((c) => ({
                id: c.id,
                label: `${c.trackName} — ${c.artistName} (${Math.round(c.duration)} s${c.synced ? '' : ', untimed'}) · ${c.preview.slice(0, 24)}`,
              }))}
              selectedId={lyrics.state.selectedId}
              onSelect={lyrics.select}
              offset={totalOffset}
              aligned={lyrics.state.autoOffset !== null}
              onNudge={lyrics.nudgeBy}
              query={lyrics.state.query}
              onSearch={(q) => void lyrics.search(q)}
              languages={WHISPER_LANGUAGES}
              onTranscribe={(lang) => void lyrics.transcribe(lang)}
              busy={lyricsBusy}
            />
          </section>
        )}

        {song && (
          <section className="card" aria-labelledby="stems-title">
            <div className="card__header">
              <h2 id="stems-title" className="card__title">
                Stems
              </h2>
              {stems && <span className="card__meta">Mute a part to hear the song without it</span>}
            </div>

            {stems ? (
              <StemList
                stems={STEM_ITEMS}
                muted={muted}
                exporting={exporting}
                onToggleMute={(id) => void player.setMuted(id, !muted[id])}
                onDownload={downloadStem}
              />
            ) : isSeparating ? (
              <SeparationProgress progress={sep} />
            ) : (
              <div className="separate">
                <p className="separate__text">
                  Split this song into vocals, drums, bass and other. Runs on your device — fastest
                  in Chrome or Edge, which can use your graphics card. You can keep listening
                  meanwhile.
                </p>
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => void separation.separate(song.buffer)}
                >
                  Separate stems
                </button>
                {sep.phase === 'error' && (
                  <p className="status status--error" role="alert">
                    Separation failed: {sep.message}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {exportError && (
          <p className="status status--error" role="alert">
            Download failed: {exportError}
          </p>
        )}
      </main>

      <footer className="footer">
        <p>
          Your audio never leaves this tab. Only the song's title is sent to LRCLIB to look up
          lyrics.
        </p>
        <p>
          Chords by{' '}
          <a href="https://github.com/ptnghia-j/ChordMini" target="_blank" rel="noreferrer">
            ChordMini
          </a>{' '}
          (MIT). Key detection uses the{' '}
          <a href="https://github.com/dmckean44/keysh" target="_blank" rel="noreferrer">
            Keysh
          </a>{' '}
          model by dmckean44, licensed{' '}
          <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-NC-SA 4.0
          </a>
          .
        </p>
      </footer>
    </div>
  )
}

export default App
