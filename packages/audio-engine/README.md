# @cadence/audio-engine

Framework-free Web Audio engine: synced multi-track playback with live key and
tempo changes, offline rendering for downloads, decoding and WAV export.

```ts
import { PlaybackEngine, decodeAndResample, renderMix, audioBufferToWav, saveBlob } from '@cadence/audio-engine'

const song = await decodeAndResample(file)          // 44.1 kHz stereo AudioBuffer
const engine = await PlaybackEngine.create()
engine.setTracks({ original: song }, { fresh: true }) // or { vocals, drums, bass, other }
await engine.play()
engine.setSemitones(2)   // key, independent of tempo
engine.setRate(1.1)      // tempo, independent of key
engine.setMuted('vocals', true)

const file = await renderMix([song], { semitones: 2, rate: 1.1 }) // same sound as the player
saveBlob(audioBufferToWav(file), 'Song (+2).wav')
```

Pitch shifting is [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (MIT, WASM in an
AudioWorklet), followed by a soft limiter. See `docs/ARCHITECTURE.md` for the graph.

**Consumer requirements (Vite):** add `'signalsmith-stretch'` to
`optimizeDeps.exclude`. The library builds its worklet from its own source, so
pre-bundling breaks it and node creation hangs silently. The package already
loads it via `?url` so production builds keep it untouched.
