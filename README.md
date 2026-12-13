# Cadence

A browser-based karaoke/practice tool. Upload a song you own and Cadence runs
AI stem separation, pitch/tempo adjustment, and lyric sync — all inside your
browser tab. No backend compute, no server-side storage of your audio or
lyrics.

## Why client-side

Every expensive step (stem separation, pitch shifting, alignment) runs on
your machine, in WASM/WebGPU. The server only ever serves static assets and
a public ONNX model file (cached by the browser after the first load). Your
audio file, its lyrics, and the separated stems never leave the tab.

## Status

**Implemented:**
- **Play any song** you own, with a seek bar, right after choosing it.
- **Transpose** ±12 semitones, live while playing. Applies to everything you
  hear: the original song, or the separated stems.
- **Stem separation** (vocals / drums / bass / other) using
  [htdemucs](https://github.com/facebookresearch/demucs) in-browser via
  `onnxruntime-web`, on demand. Once done, playback switches to the stems and
  each can be muted (e.g. mute vocals for karaoke).
- **Tempo** control as a target BPM (50%–200%), independent of key.
- **Key and BPM detection**, automatic on load. Keys come from
  [Keysh](https://github.com/dmckean44/keysh), the most accurate open-source
  key detector with published benchmarks (78% exact on GiantSteps+, on par
  with Mixed In Key), ported to run in the browser. The key badge follows
  your transpose (A minor +2 → "B minor") and shows "~" when the model is
  under 50% sure. A ½× / 2× fix corrects a BPM that's off by an octave.
- **Downloads** (WAV) of the song/mix and of each stem, in the chosen key and
  tempo (e.g. `Song (+2, 110 BPM).wav`).
- **Chords:** detected with [ChordMini](https://github.com/ptnghia-j/ChordMini)'s
  BTC model, the strongest open chord recognizer. The browser port matches
  the Python original on 99.6% of frames. Chords follow your transpose.
- **Lyrics with chords above the words:**
  - **Lookup:** synced lyrics from [LRCLIB](https://lrclib.net), found by title.
  - **Alignment:** once stems exist, the lyrics are lined up with the actual
    vocals, which also picks the right version.
  - **Transcription:** Whisper can transcribe the vocals instead.
  - **Playback:** the sheet follows playback; click a line to jump there.
  - **Notation:** chords show as letters (Am, F, C) or Roman numerals in the
    detected key (vi, IV, I).
- **YouTube extension** ([`apps/extension`](apps/extension)): all of the
  above on YouTube videos, in a panel beside the video. Personal use.

**Not yet built:** per-stem volume, time-signature detection, key changes within a song.
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository layout

Cadence is an npm-workspaces monorepo: reusable packages, and apps built from
them. Each package has one public API (`src/index.ts`), its own tests, and a
README; lint rules stop packages from reaching into each other.

| Package | What it is | May depend on |
|---|---|---|
| [`@cadence/music`](packages/music) | Pure helpers: keys, chords, chord sheets, tempo math, formatting | nothing |
| [`@cadence/dsp`](packages/dsp) | FFT, resampling, librosa-equivalent constant-Q transform | nothing |
| [`@cadence/audio-engine`](packages/audio-engine) | Playback with transpose + tempo, offline render, decode, WAV | music |
| [`@cadence/analysis`](packages/analysis) | Key (Keysh) and BPM detection (Web Worker) | music, dsp |
| [`@cadence/chords`](packages/chords) | Chord recognition (ChordMini BTC, Web Worker) | music, dsp |
| [`@cadence/lyrics`](packages/lyrics) | Synced lyrics: LRCLIB lookup, vocal alignment, Whisper | music, dsp |
| [`@cadence/stem-separation`](packages/stem-separation) | htdemucs stem separation (Web Worker, WebGPU/WASM) | music |
| [`@cadence/react`](packages/react) | React hooks over the engines | the engines, music |
| [`@cadence/ui`](packages/ui) | Presentational components + design tokens | music |
| [`apps/web`](apps/web) | The Cadence web app | everything |
| [`apps/extension`](apps/extension) | Cadence for YouTube (Chrome extension) | everything |

A new app (another web app, a different UI, a non-React app) can use any
subset; the engines don't know about React or about each other.

## Getting started

```bash
npm install
npm run prepare-model   # one-time: downloads + patches the 311 MB separation model
npm run dev
```

Open the printed local URL and choose a song. Playback, transpose and tempo
work immediately; key, BPM, chords and lyrics appear within a few seconds. **Separate
stems** loads the model (from `apps/web/public/models/`, then cached by the
browser) and processes the song in ~8 s chunks.

Separation speed depends on WebGPU: in Chrome on an Apple-silicon Mac it runs
faster than real time; without WebGPU (CPU/WASM fallback) it's ~20× slower
than real time.

`prepare-model` is needed because the published ONNX export uses float64
operations that the browser runtime doesn't support; the script converts them
to float32 (output identical to within 3e-8). Details in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#model).

### Deploying

`apps/web/public/models/htdemucs-web.onnx` is git-ignored and too large for most static
hosts' per-file limits. Upload it somewhere that serves it with CORS headers
(e.g. a Hugging Face repo or an object-storage bucket) and build with
`VITE_DEMUCS_MODEL_URL=<that URL> npm run build`. The deployable site is
`apps/web/dist/` (on Vercel, set the project root to `apps/web`).

### Why does the dev server set COOP/COEP headers?

`onnxruntime-web`'s multi-threaded WASM backend needs `SharedArrayBuffer`,
which browsers only expose to [cross-origin isolated](https://web.dev/coop-coep/)
pages. `apps/web/vite.config.ts` sets these headers for `dev`/`preview`;
`apps/web/public/_headers` and `apps/web/vercel.json` do the same for static hosting (Cloudflare Pages/Netlify and
Vercel respectively).

## Scripts

Run from the repo root:

- `npm run dev` — start the web app's dev server
- `npm run build` — type-check every package and build the web app
- `npm run test` — unit tests for all packages
- `npm run typecheck` — type-check only
- `npm run lint` — lint, including the package-boundary rules
- `npm run prepare-model` — download and patch the separation model (`-- --force` to rebuild)
- `npm run build:extension` — build the YouTube extension into `apps/extension/dist`

## License

Cadence's code is MIT — see [LICENSE](LICENSE). Its dependencies are
MIT-licensed too (React, Vite, onnxruntime-web, htdemucs, the Signalsmith
Stretch pitch shifter, ChordMini's code and chord model, Whisper, Keysh's
code), or Apache-2.0 (transformers.js). Lyrics fetched from LRCLIB remain the
songwriters' copyright. **One exception: the Keysh key model** (`packages/analysis/src/keysh/keysh-162k.onnx`) is
[CC BY-NC-SA 4.0](packages/analysis/src/keysh/MODEL-LICENSE.txt), which
means:

- **non-commercial use only** while it's included;
- **attribution:** the app credits Keysh in its footer;
- **share-alike:** anything built from the model must keep that licence.

To use Cadence commercially, swap in a commercially licensed key model (Keysh's
MIT code can be retrained on data you're allowed to use) or use the built-in
classic detector (`detectKey`). The analysis API stays the same either way.
