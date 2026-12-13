# @cadence/analysis

Musical key and tempo (BPM) detection, in a Web Worker. No DOM APIs in the
algorithms; depends on `@cadence/music` and `onnxruntime-web` (for the key
model).

**Key** — [Keysh](https://github.com/dmckean44/keysh) (model
`keysh-162k-20261207`), the most accurate open-source key detector with
published benchmarks: 78.3% exact / 83.2 MIREX-weighted on GiantSteps+
(never trained on), level with Kuartz and Mixed In Key 11. `keysh/` ports its
preprocessing (excerpt choice and librosa's constant-Q spectrogram) to
TypeScript; the 0.7 MB ONNX model runs on onnxruntime-web's WASM backend.
On 27 real songs the port picks the same key as the Python original every
time, with probabilities within 0.01. If the model can't load, the classic
chroma + Krumhansl–Kessler detector (`detectKey`) takes over.

> **Licence:** Keysh's code is MIT; its model weights are **CC BY-NC-SA 4.0**
> (non-commercial, attribution, share-alike), in
> [`src/keysh/MODEL-LICENSE.txt`](src/keysh/MODEL-LICENSE.txt). Apps that ship
> it must credit Keysh and stay non-commercial, or swap in another model.

```ts
import { analyzeSong } from '@cadence/analysis'
import { keyName } from '@cadence/music'

const { key, tempo } = await analyzeSong(audioBuffer, { signal })
keyName(key.key) // "C major"; key.confidence = probability (0–1); key.candidates ranks all 24
key.method       // 'keysh', or 'profile' if the model couldn't run
tempo.bpm        // 94; folded into 80–160, so offer a ½× / 2× fix in the UI
```

- `analyzeSong(input, { signal })` runs off the main thread. `input` is an
  `AudioBuffer` or `{ channels, sampleRate }`.
- `analyzeSamplesWithModel(mono, sampleRate)` is what the worker runs.
  `analyzeSamples` is the synchronous, model-free version (classic key).
- Building blocks: `detectKeyKeysh`, `detectKey`, `chromagram`,
  `keyFromChroma`, `detectTempo`, `onsetEnvelope`, `tempoFromEnvelope`.

**Consumer requirements (Vite):** `optimizeDeps.exclude: ['onnxruntime-web']`
(as for stem separation). The model ships as an asset of this package.

Methods and their accuracy are described in `docs/ARCHITECTURE.md`.
