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
- **Downloads** (WAV) of the song/mix and of each stem, in the chosen key.

**Not yet built:** per-stem volume, tempo control, lyric sync, BPM &
time-signature detection. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Getting started

```bash
npm install
npm run prepare-model   # one-time: downloads + patches the 311 MB separation model
npm run dev
```

Open the printed local URL and choose a song. Playback and transpose work
immediately. **Separate stems** loads the model (from `public/models/`, then
cached by the browser) and processes the song in ~8 s chunks.

Separation speed depends on WebGPU: in Chrome on an Apple-silicon Mac it runs
faster than real time; without WebGPU (CPU/WASM fallback) it's ~20× slower
than real time.

`prepare-model` is needed because the published ONNX export uses float64
operations that the browser runtime doesn't support; the script converts them
to float32 (output identical to within 3e-8). Details in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#model).

### Deploying

`public/models/htdemucs-web.onnx` is git-ignored and too large for most static
hosts' per-file limits. Upload it somewhere that serves it with CORS headers
(e.g. a Hugging Face repo or an object-storage bucket) and build with
`VITE_DEMUCS_MODEL_URL=<that URL> npm run build`.

### Why does the dev server set COOP/COEP headers?

`onnxruntime-web`'s multi-threaded WASM backend needs `SharedArrayBuffer`,
which browsers only expose to [cross-origin isolated](https://web.dev/coop-coep/)
pages. `vite.config.ts` sets these headers for `dev`/`preview`; `public/_headers`
and `vercel.json` do the same for static hosting (Cloudflare Pages/Netlify and
Vercel respectively).

## Scripts

- `npm run dev` — start the dev server
- `npm run build` — type-check and build for production
- `npm run test` — run unit tests (transport, latency trimming, limiter, chunking, helpers)
- `npm run prepare-model` — download and patch the separation model (`--force` to rebuild)
- `npm run lint` — lint the codebase

## License

MIT — see [LICENSE](LICENSE). Dependencies are MIT-licensed too (React,
Vite, onnxruntime-web, htdemucs, and the Signalsmith Stretch pitch shifter).
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
