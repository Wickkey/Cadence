# Architecture

## Principle

Everything expensive runs client-side. The server only serves static assets
and the ONNX model file (a public, model-only artifact — not user data),
kept in the browser's Cache Storage after the first load. No user audio,
lyrics, or derived stems are ever uploaded to or stored on a server.

## Code layout

```
src/
  audio/                 Framework-free audio engine (no React)
    decode.ts            File → AudioBuffer, resampled to 44.1 kHz stereo
    PlaybackEngine.ts    Synced multi-track playback, mute, transpose
    transport.ts         Pure play/pause/seek position math (unit-tested)
    pitchShifter.ts      Signalsmith Stretch loader + pitch-shift node factory
    limiter.ts           Output headroom + soft clipper (unit-tested)
    renderMix.ts         Offline render (mix + transpose) for downloads
    latency.ts           Measures/trims the pitch shifter's delay (unit-tested)
    wav.ts               AudioBuffer → 16-bit WAV
  features/
    player/              usePlayer (engine ↔ React), useExport (downloads)
    stem-separation/     Chunking, model cache, worker, useStemSeparation
  components/            Presentational UI only
  lib/                   Constants, music/time formatting, ONNX session setup
```

Rule of thumb: audio/DSP logic lives in `src/audio` or a feature's pure
modules and is unit-tested; hooks adapt it to React; components only render.

## Playback and transpose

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
- Transpose range is ±12 semitones.

**Downloads** run the shifter and limiter in an `OfflineAudioContext`
(`renderMix.ts`). A 2 s calibration signal is rendered at the same key, the
delay is measured by cross-correlating loudness envelopes (`latency.ts`), and
the output is trimmed to start sample-aligned and match the original's length.
Verified in Chromium: pitch exact (440 Hz → 880 Hz at +12), residual alignment
0 ms, nothing cut from the end, no samples clipped. Downloads in the original
key are the untouched audio.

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
no error.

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
`public/models/htdemucs-web.onnx`. Checked against the original with desktop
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
['onnxruntime-web']` (`vite.config.ts`). Do not set `ort.env.wasm.wasmPaths`
to a `/public` folder: Vite's dev server refuses to `import()` files from
`/public`.

### Cross-origin isolation

`onnxruntime-web`'s multi-threaded WASM backend requires
`SharedArrayBuffer`, which needs COOP/COEP headers. Set in `vite.config.ts`
(dev/preview) and mirrored in `public/_headers` (Cloudflare Pages/Netlify)
and `vercel.json` (Vercel) so production deploys keep multi-threading.

## Planned slices (not built yet)

- **Mixer**: per-stem volume (mute already exists via the gain nodes) and solo.
- **Tempo**: Signalsmith Stretch supports it (`rate` in buffer mode, or
  `playbackRate` on the sources with a compensating pitch in live mode).
- **Lyric sync**: user-provided lyrics + Whisper word-level timestamps,
  aligned against the separated vocal stem, rendered as karaoke-style
  captions during playback. Never scraped or bundled by the app.
- **BPM / time signature**: `realtime-bpm-analyzer` for BPM; time-signature
  detection (3/4, 4/4, 5/4) via beat/onset-interval heuristics on top of it.

Each becomes a new `src/features/<slice>/` folder following the same
pattern: pure logic in `src/audio` or the feature, a hook, thin components.
