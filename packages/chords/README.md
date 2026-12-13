# @cadence/chords

Chord recognition in the browser with **ChordMini's BTC model**
([ptnghia-j/ChordMini](https://github.com/ptnghia-j/ChordMini), DAFx 2026).
It's a Bi-directional Transformer (BTC) improved by pseudo-labelling and
knowledge distillation, which the paper reports beats the original BTC — the
long-standing reference open chord model — on all seven standard metrics.

```ts
import { detectChords } from '@cadence/chords'
import { chordName, transposeChord, prefersFlats } from '@cadence/music'

const { segments } = await detectChords(audioBuffer, { signal })
segments[0] // { start: 0, end: 2.1, chord: { kind: 'chord', root: 0, quality: 'min7' } }
chordName(transposeChord(segments[0].chord, 2), { flats: prefersFlats(key) }) // "Dm7"
```

- **Vocabulary:** 170 classes. 12 roots × 14 qualities (maj, min, dim, aug,
  6, m6, 7, maj7, m7, m(maj7), dim7, m7♭5, sus2, sus4), plus no-chord and
  unknown.
- **Pipeline:** a port of ChordMini's recommended BTC inference.
  - log-CQT from `@cadence/dsp`: 22,050 Hz, hop 2048, from C1, 144 bins;
  - 108-frame windows at 50% overlap;
  - Gaussian-smoothed logits summed across windows;
  - a 9-frame majority filter;
  - segments of at least 0.5 s.

  The model is `src/model/chordmini-btc.onnx` (13 MB, exported from
  `btc_model_best.pth` at ChordMini commit `aa6e3a8`). It runs on
  onnxruntime-web WASM in a Worker, taking about 3–7 s for a 4-minute song.
- **Verified:** on 27 real songs, 99.56% of frames match the Python reference
  exactly (worst song 99.0%).
- **Licence:** ChordMini's code and checkpoint are MIT (`src/model/MODEL-LICENSE.txt`).
  The repo doesn't document where the training data came from.

**Consumer requirements (Vite):** `optimizeDeps.exclude: ['onnxruntime-web']`.
