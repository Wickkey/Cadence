# @cadence/analysis

Musical key and tempo (BPM) detection, in a Web Worker. No dependencies
beyond `@cadence/music`, no DOM APIs in the algorithms.

```ts
import { analyzeSong } from '@cadence/analysis'
import { keyName } from '@cadence/music'

const { key, tempo } = await analyzeSong(audioBuffer, { signal })
keyName(key.key) // "A minor"; key.confidence 0–1, key.candidates ranks all 24 keys
tempo.bpm        // 94; folded into 80–160, so offer a ½× / 2× fix in the UI
```

- `analyzeSong(input, { signal })` runs off the main thread. `input` is an
  `AudioBuffer` or `{ channels, sampleRate }`.
- `analyzeSamples(mono, sampleRate)` is the same thing, synchronous and pure,
  for workers, tests and Node.
- Building blocks: `detectKey`, `chromagram`, `keyFromChroma`, `detectTempo`,
  `onsetEnvelope`, `tempoFromEnvelope`.

Methods (chroma + Krumhansl–Kessler profiles; spectral-flux autocorrelation
with a tempo prior) and their accuracy are described in `docs/ARCHITECTURE.md`.
