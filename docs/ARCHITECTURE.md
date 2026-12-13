# Architecture

## Principle

Everything expensive runs client-side. The server only serves static assets
and the ONNX model file (a public, model-only artifact — not user data),
kept in the browser's Cache Storage after the first load. No user audio,
lyrics, or derived stems are ever uploaded to or stored on a server.

## Packages

An npm-workspaces monorepo. Capabilities live in packages that any number of
apps can share; an app only composes them.

```
                         ┌──────────────────┐
                         │  @cadence/music  │  pure helpers, no deps
                         └────────▲─────────┘
        ┌───────────────┬─────────┴─────┬────────────────┐
┌───────┴────────┐ ┌────┴──────────┐ ┌──┴────────────────┐ │
│ audio-engine   │ │ analysis      │ │ stem-separation   │ │   framework-free
│ play/key/tempo │ │ key, BPM      │ │ htdemucs          │ │   engines
└───────▲────────┘ └────▲──────────┘ └──▲────────────────┘ │
        └──────────┬────┴───────────────┘            ┌─────┴──────┐
           ┌───────┴────────┐                        │ @cadence/ui│  components,
           │ @cadence/react │  hooks                 │            │  data-driven
           └───────▲────────┘                        └─────▲──────┘
                   └──────────────┬────────────────────────┘
                           ┌──────┴──────┐
                           │  apps/web   │  composition only
                           └─────────────┘
```

**Rules** (enforced by `no-restricted-imports` in `eslint.config.js`):

- Engines (`audio-engine`, `analysis`, `stem-separation`) never import React
  and never import each other. Any app, React or not, can use one alone.
- `@cadence/ui` components take plain data and callbacks; they never touch
  an engine or a hook, so a different app can feed them its own data.
- `@cadence/react` binds engines to React and renders nothing.
- Packages import each other by name (`@cadence/…`), never by relative path,
  and only through each package's `src/index.ts`.
- Configuration is passed in, not read from the environment: e.g. the app
  gives `StemSeparator` its `modelUrl`.

**Consumption:** packages are source-first (`"exports": "./src/index.ts"`);
the consuming Vite app compiles them, so there's no package build step.
Requirements a consuming app must meet are in each package's README (for
example `optimizeDeps.exclude` for `onnxruntime-web` and `signalsmith-stretch`,
and COOP/COEP headers for multi-threaded separation).

**Workers** are created inside their package with
`new Worker(new URL('./x.worker.ts', import.meta.url))`, so they work
wherever the package is used.

Rule of thumb: DSP and audio logic is pure and unit-tested inside an engine;
hooks adapt it to React; components only render; the app wires them up.

## Playback, transpose and tempo

```
 source → gain(mute) ─┐         ┌→ delay(latency) → dry ─┐
 source → gain(mute) ─┼→ bus ───┤                        ├→ gate → limiter → speakers
 …                    ┘         └→ pitch shifter  → wet ─┘
```

- One `AudioContext`; every track (the original, or the four stems) is an
  `AudioBufferSourceNode` started at the same context time, so stems stay
  sample-synced. Pause/seek stop the sources and start new ones at the new
  offset (Web Audio sources are one-shot).
- One pitch shifter, created once and kept for the engine's lifetime, applies
  the transpose to everything audible, so the key carries over when playback
  switches from the original to the stems. Key changes are applied inside the
  running shifter, with no restart.
- The shifter delays audio by its latency (~120 ms). In the original key the
  **dry** path plays instead, through a `DelayNode` of exactly that latency, so
  moving between 0 and a transposed key is a seamless crossfade, and the
  original key is the untouched audio.
- The **gate** closes on pause/seek and reopens when the new audio reaches the
  output, so audio buffered from before a seek is never heard (cost: ~120 ms
  of silence after play/seek).
- The **limiter** (`limiter.ts`) is −2.5 dB of headroom plus a soft clipper
  that is exactly linear below 0.8. The shifter keeps loudness but not
  waveform shape, so peaks grow (≈1.56× on a mastered pop song); hard-clipping
  them sounded like buzzing.
- **Tempo**: sources play at `playbackRate = rate` (0.5×–2×), which alone
  would also shift pitch; the shifter compensates with
  `transpose − 12·log2(rate)` semitones, so key and tempo are independent.
  The dry path is used only at the original key *and* tempo. Rate changes
  apply to the running sources (no restart), and `transport.ts` re-bases the
  playhead so it advances at `rate` song-seconds per second without jumping.
- Transpose range is ±12 semitones.

**Downloads** run the same sources, shifter and limiter in an
`OfflineAudioContext` (`renderMix.ts`). A 2 s calibration signal is rendered
at the same shift, the delay is measured by cross-correlating loudness
envelopes (`latency.ts`), and the output is trimmed to start sample-aligned
and be exactly original length ÷ rate. Verified in Chromium: pitch exact
(440 Hz → 880 Hz at +12; 440 Hz stays 440 Hz at 0.5×–2×), alignment exact,
no samples clipped. Downloads at the original key and tempo are the untouched
audio.

**Library:** [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/)
(`signalsmith-stretch`, MIT; C++ compiled to WASM, in an AudioWorklet).
It replaced `@soundtouchjs/audio-worklet`, whose WSOLA splicing glitched
audibly several times a second on sustained vocals. On a pure tone shifted
+2: −34 dB of added distortion with pitch jumps up to +25%, vs −55 dB and a
steady pitch with Signalsmith. CPU is ~1.5% of real time on an M-series Mac.

Gotcha: the library builds its worklet by stringifying its own functions, so
its code must reach the browser untouched. It's excluded from Vite's
dependency pre-bundling and loaded at runtime from a `?url` asset
(`pitchShifter.ts`); bundling or minifying it makes node creation hang with
no error. The same file is also used as the AudioWorklet module
(`moduleUrl`), instead of the library's default blob: URL, which extension
pages and strict sites forbid.

## Key and BPM detection (`@cadence/analysis`)

Runs automatically after a song loads, in a Web Worker (~3 s for a typical
song, never blocking playback).

- **Key: [Keysh](https://github.com/dmckean44/keysh)**, chosen as the most
  accurate open-source detector with published, reproducible benchmarks:
  78.3% exact / 83.2 MIREX-weighted on GiantSteps+ (566 club tracks never
  trained on). That is level with Kuartz (79.7 / 84.2) and Mixed In Key 11
  (77.2 / 82.8), and far ahead of classic profile methods (Essentia 30.5%,
  KeyFinder 45.4% exact on the original GiantSteps). It's a 162k-weight
  pitch-equivariant CNN over a constant-Q spectrogram.
  - `keysh/excerpts.ts` ports its excerpt choice: up to four 30 s excerpts,
    skipping silence.
  - `keysh/cqt.ts` reproduces `librosa.cqt` (144 bins, 24 per octave from
    41.2 Hz, hop 4096 at 22,050 Hz) octave by octave, with librosa's exact
    filters. Unit-tested against a librosa fixture: mean difference 0.003 on
    the log scale.
  - `keysh/detect.ts` runs the 0.7 MB ONNX model on onnxruntime-web (WASM,
    one thread). Confidence is the model's calibrated probability; the UI
    hedges below 0.5 ("~").
  - **Verified end to end:** on 27 real songs, the browser port picks the
    same key as the Python package every time, with probabilities within 0.01.
  - **Licence:** weights are CC BY-NC-SA 4.0 (non-commercial, attribution,
    share-alike; credited in the app footer). The interface hides the model,
    so a commercially licensed one can replace it later.
- **Key fallback**: the classic method (chroma from spectral peaks
  correlated with the 24 Krumhansl–Kessler profiles), used automatically if
  the model can't load.
- **BPM**: spectral-flux onset envelope (~172 frames/s) with a ~1 s
  moving-average subtracted, then autocorrelation over 60–200 BPM. Each period
  is scored by its own peak plus its 2× and 4× multiples, under a
  log-Gaussian preference around 120 BPM, with parabolic interpolation for
  sub-frame precision. The result is folded into 80–160 BPM. Double/half
  confusion is inherent (is it 70 or 140?), so the UI has a ½× / 2× fix.
- BPM runs on a mono mixdown decimated to ~11 kHz.
- Tests synthesize chord progressions in six keys and drum loops at ten
  tempos and check the answers (exact key; ±1 BPM, or the folded octave).

## Chords (`@cadence/chords`)

**Model: ChordMini's BTC.** A Bi-directional Transformer for Chord
recognition, improved by pseudo-labelling over 1,000 h of audio plus
selective knowledge distillation (DAFx 2026). The paper reports it beats the
original BTC, the long-standing reference open chord model, on all seven
mir_eval metrics. Chords are 170 classes: 12 roots × 14 qualities, plus
no-chord and unknown.

**Pipeline**, ported from ChordMini's recommended inference:
- log-CQT at 22,050 Hz, hop 2048, from C1, 144 bins;
- normalized with the checkpoint's statistics;
- 108-frame windows at 50% overlap;
- Gaussian-smoothed logits summed across windows, then argmax;
- a 9-frame majority filter;
- segments of at least 0.5 s.

**Running it:** exported to ONNX (13 MB) and run on WASM in a Worker. A
4-minute song takes about 3–7 s.

**Verified:** 99.56% frame agreement with the Python reference across 27
songs (worst song 99.0%).

**Display:** `@cadence/music` turns classes into names (`Cm7`, `B♭maj7`),
transposes them with the key control, and spells sharps or flats by the key
signature you're hearing.

**Roman numerals** (`romanNumeral`) are relative to the detected key:
- uppercase for major-type chords, lowercase for minor-type;
- ° diminished, ø7 half-diminished, + augmented;
- ♭/♯ for chords outside the scale (♭VII, ♭VI);
- minor keys count from the minor tonic (A minor: Am = i, C = III, E = V).

## Constant-Q transform (`@cadence/dsp`)

Both models were trained on `librosa.cqt` features, so `cqt()` reproduces
librosa's algorithm step by step:
- early downsampling;
- per octave, an STFT times the sparsified FFT filter bank (1% sparsity), then halving;
- √(length) scaling.

Only the resampler differs (ours vs soxr). Unit tests compare it with librosa
fixtures for both models' settings. End to end, the ports match the Python
originals: 27/27 keys and 99.6% of chord frames.

## Lyrics (`@cadence/lyrics`)

No open model has been benchmarked on sung Indian-language lyrics, so lyrics
are looked up first and transcribed only as a fallback.

1. **LRCLIB lookup** by title.
   - Tries several queries built from the title's "｜" sections and " - " parts.
   - Ranks by: name found in the title, then synced, then closest length.
   - On 27 songs: lyrics found for 27, synced for 26.
2. **Alignment** to this recording.
   - Vocal activity (log RMS of the separated vocals, 10 Hz) is
     cross-correlated with when lyric lines are sung, over ±90 s.
   - That fixes offsets from video edits (e.g. +6.7 s on Kesariya).
   - The score also re-ranks versions. It picked the right song where names
     misled (0.61 vs 0.33), and rejected a mislabelled entry (0.38 vs 0.57).
3. **Whisper**, via transformers.js in a Worker.
   - large-v3-turbo, 4-bit, on WebGPU; Whisper base on CPU.
   - It runs on the vocals stem and is marked as auto-transcribed.

**Chords above words** (`buildChordSheet` in `@cadence/music`):
- Each chord change is placed over the word sung at that moment: Whisper
  gives word times; LRC lines are spread evenly over the line.
- Breaks, intro and outro become chord-only rows.

## YouTube extension (`apps/extension`)

A Manifest V3 extension with two parts:
- **Content script:** owns YouTube's `<video>` and its Web Audio graph
  (shifter, rough L−R vocal cut, capture tap).
- **Panel:** an extension page in an iframe at the top of YouTube's right
  column. It runs the same React hooks and components as the web app, plus
  the models in workers.

**Prepare** captures the video at 2× with pitch preservation off, so the
samples are the song at half the rate.
- The graph runs at 96 kHz, so 2× keeps full bandwidth.
- The speakers are muted, and an overlay shows progress.
- It skips ads and stops just before the end, so autoplay doesn't trigger.
- The capture streams into `StemSeparator.stream()`, which separates each
  ~8 s chunk once it's complete, so capture and separation overlap. Total
  time is roughly the capture, not capture plus separation.

**Stems** play from the panel's `PlaybackEngine`, following the video's
play, pause, seek and speed; the measured drift is about 15 ms.

Details and install steps are in its README.

## Stem separation

```
 decoded song (44.1 kHz stereo)
   → Chunker: ~7.8 s overlapping segments
   → Web Worker: onnxruntime-web session (WebGPU, fallback WASM)
   → Stitcher: overlap-add with linear crossfades → 4 full-length stems
```

Separation is opt-in (a button), cancellable, and runs while the original
keeps playing.

### Model

[`StemSplitio/htdemucs-onnx`](https://huggingface.co/StemSplitio/htdemucs-onnx)
— Meta's Demucs (MIT-licensed), 4-stem `htdemucs`, exported to ONNX. Input
tensor `mix`, shape `(1, 2, 343980)` (stereo, 44.1kHz, 7.8s segment, values in
`[-1, 1]`); output tensor `stems`, shape `(1, 4, 2, 343980)`, stem order
`drums, bass, other, vocals`.

**It must be patched before browsers can load it.** The export computes the
inverse-STFT's window-normalization buffer (`/real_istft/*`) in float64, and
onnxruntime-web's WASM build has no float64 kernels ("Could not find an
implementation for ConstantOfShape(9)"). `npm run prepare-model` downloads
the model and rewrites those 342 float64 constants as float32, producing
`apps/web/public/models/htdemucs-web.onnx`. Checked against the original with desktop
onnxruntime: max output difference 3e-8.

Hosting: served from `/models/htdemucs-web.onnx` by default; set
`VITE_DEMUCS_MODEL_URL` to host it elsewhere (with CORS). Cached in Cache
Storage, not IndexedDB, because Chrome's IndexedDB rejects values over
~133 MB.

### Performance

Measured on an Apple-silicon Mac, per 7.8 s chunk:

| Backend | Time |
|---|---|
| WebGPU (Chrome, Metal) | ~4 s (first chunk ~11 s incl. warm-up) |
| WASM CPU, 8 threads | ~165 s |

WebGPU is fast enough for whole songs; the WASM fallback (no WebGPU — e.g.
Firefox, older Safari) is ~20× slower than real time and not practical yet.

### onnxruntime-web runtime files

`onnxruntime-web/webgpu` bundles its JS glue and finds its `.wasm` via
`new URL(..., import.meta.url)`, which Vite serves in dev and emits as a
hashed asset in builds. This requires `optimizeDeps.exclude:
['onnxruntime-web']` (`apps/web/vite.config.ts`). Do not set `ort.env.wasm.wasmPaths`
to a `/public` folder: Vite's dev server refuses to `import()` files from
`/public`.

### Cross-origin isolation

`onnxruntime-web`'s multi-threaded WASM backend requires
`SharedArrayBuffer`, which needs COOP/COEP headers. Set in `apps/web/vite.config.ts`
(dev/preview) and mirrored in `apps/web/public/_headers` (Cloudflare
Pages/Netlify) and `apps/web/vercel.json` (Vercel) so production deploys keep multi-threading.

## Planned (not built yet)

- **Mixer**: per-stem volume (mute already exists via the gain nodes) and solo.
- **Word-level lyric timing** for LRC lyrics, e.g. via forced alignment
  on the vocals stem.
- **Time signature**: 3/4, 4/4, 5/4 via accent patterns on the onset
  envelope `@cadence/analysis` already computes.
- **Key changes**: Keysh also reports opening/closing keys (first/last
  30 s); not surfaced yet.
- **Higher-quality tempo**: Signalsmith's buffer mode stretches with its own
  resampler instead of the browser's `playbackRate`; it needs one node per
  stem and the audio copied into the worklet.

A new capability becomes a new package (or a module in an existing engine)
following the same pattern: pure logic in an engine, a hook in
`@cadence/react`, data-driven components in `@cadence/ui`.
