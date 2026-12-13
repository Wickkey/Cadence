import { useCallback, useEffect, useRef, useState } from 'react'
import { decodeAndResample } from './audio/decode'
import { FileDropzone } from './components/FileDropzone'
import { DownloadIcon } from './components/icons'
import { SeparationProgress } from './components/SeparationProgress'
import { StemList } from './components/StemList'
import { Transport } from './components/Transport'
import { TransposeControl } from './components/TransposeControl'
import { useExport } from './features/player/useExport'
import { usePlayer } from './features/player/usePlayer'
import { useStemSeparation } from './features/stem-separation/useStemSeparation'
import { STEM_NAMES, type StemName } from './lib/constants'
import { formatSemitones, stripExtension } from './lib/music'

interface Song {
  name: string
  buffer: AudioBuffer
}

type LoadState =
  | { status: 'idle' }
  | { status: 'decoding'; name: string }
  | { status: 'error'; message: string }

function App() {
  const [song, setSong] = useState<Song | null>(null)
  const [loadState, setLoadState] = useState<LoadState>({ status: 'idle' })
  const loadRunRef = useRef(0)

  const player = usePlayer()
  const separation = useStemSeparation()
  const { exporting, error: exportError, exportTracks } = useExport()
  const { load: loadTracks } = player
  const { stems, reset: resetSeparation } = separation

  const handleFile = useCallback(
    async (file: File) => {
      const run = ++loadRunRef.current
      resetSeparation()
      setLoadState({ status: 'decoding', name: file.name })
      try {
        const buffer = await decodeAndResample(file)
        if (run !== loadRunRef.current) return
        setSong({ name: stripExtension(file.name), buffer })
        await loadTracks({ original: buffer }, { fresh: true })
        setLoadState({ status: 'idle' })
      } catch (error) {
        if (run !== loadRunRef.current) return
        setLoadState({
          status: 'error',
          message: `Couldn't read “${file.name}”. ${error instanceof Error ? error.message : ''}`.trim(),
        })
      }
    },
    [loadTracks, resetSeparation],
  )

  const handleRejected = useCallback((file: File) => {
    setLoadState({ status: 'error', message: `“${file.name}” doesn't look like an audio file.` })
  }, [])

  // Once stems are ready, play them instead of the original (same position,
  // same key) so they can be muted individually.
  useEffect(() => {
    if (stems) void loadTracks(stems, { fresh: false })
  }, [stems, loadTracks])

  const { semitones, muted } = player.state
  const audibleStems = stems ? STEM_NAMES.filter((s) => !muted[s]) : []
  const mixTracks = song ? (stems ? audibleStems.map((s) => stems[s]) : [song.buffer]) : []

  const downloadMix = () => {
    if (song && mixTracks.length > 0) void exportTracks('mix', mixTracks, semitones, song.name)
  }
  const downloadStem = (stem: StemName) => {
    if (song && stems) void exportTracks(stem, [stems[stem]], semitones, `${song.name} - ${stem}`)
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
          Change the key of any song you own and split it into vocals, drums, bass and more —
          entirely in your browser.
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
              {semitones !== 0 && <span className="badge">Key {formatSemitones(semitones)}</span>}
            </div>

            <Transport
              isPlaying={player.state.isPlaying}
              position={player.state.position}
              duration={player.state.duration}
              onTogglePlay={() => void player.togglePlay()}
              onSeek={player.seek}
            />

            <div className="card__row">
              <TransposeControl
                semitones={semitones}
                onChange={(n) => void player.setSemitones(n)}
              />
              <button
                type="button"
                className="button button--secondary"
                onClick={downloadMix}
                disabled={exporting !== null || mixTracks.length === 0}
              >
                <DownloadIcon />
                <span className="button__text">
                  {exporting === 'mix' ? 'Preparing…' : mixLabel}
                </span>
              </button>
            </div>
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
                muted={muted}
                exporting={exporting}
                onToggleMute={(stem) => void player.setMuted(stem, !muted[stem])}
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

      <footer className="footer">Your audio never leaves this tab.</footer>
    </div>
  )
}

export default App
