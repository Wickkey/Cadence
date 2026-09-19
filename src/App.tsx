import { FileDropzone } from './components/FileDropzone'
import { SeparationProgress } from './components/SeparationProgress'
import { StemPlayer } from './components/StemPlayer'
import { useStemSeparation } from './features/stem-separation/useStemSeparation'

function App() {
  const { progress, stems, separate } = useStemSeparation()
  const isBusy = progress.phase !== 'idle' && progress.phase !== 'done' && progress.phase !== 'error'

  return (
    <main className="app">
      <h1>Cadence</h1>
      <p className="app__subtitle">
        Upload a song you own and split it into vocals, drums, bass, and other —
        entirely in your browser.
      </p>

      <FileDropzone disabled={isBusy} onFileSelected={separate} />
      <SeparationProgress progress={progress} />

      {progress.phase === 'error' && (
        <p className="app__error">Something went wrong: {progress.message}</p>
      )}

      {stems && <StemPlayer stems={stems} />}
    </main>
  )
}

export default App
