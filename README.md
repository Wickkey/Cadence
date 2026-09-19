# Cadence

A browser-based karaoke/practice tool. Upload a song you own and Cadence runs
AI stem separation, pitch/tempo adjustment, and lyric sync — all inside your
browser tab. No backend compute, no server-side storage of your audio or
lyrics.

## Why client-side

Every expensive step (stem separation, pitch shifting, alignment) runs on
your machine, in WASM/WebGPU. The server only ever serves static assets and
a public ONNX model file (cached in IndexedDB after the first load). Your
audio file, its lyrics, and the separated stems never leave the tab.

## Status

**Implemented:** upload → stem separation (drums / bass / other / vocals)
using [htdemucs](https://github.com/facebookresearch/demucs) exported to ONNX
and run in-browser via `onnxruntime-web`.

**Not yet built:** per-stem mixer UI, pitch/tempo control, lyric sync, BPM &
time-signature detection. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
for how these fit into the overall design.

## Getting started

```bash
npm install
npm run dev
```

Open the printed local URL. On first use, selecting a song triggers a
one-time download of the separation model (cached afterward in IndexedDB).
Separation itself takes roughly as long as the song's duration, sometimes
longer, since it runs on your CPU/GPU in the browser — a progress bar tracks
both the model download and the separation itself.

### Why does the dev server set COOP/COEP headers?

`onnxruntime-web`'s multi-threaded WASM backend needs `SharedArrayBuffer`,
which browsers only expose to [cross-origin isolated](https://web.dev/coop-coep/)
pages. `vite.config.ts` sets these headers for `dev`/`preview`; `public/_headers`
and `vercel.json` do the same for static hosting (Cloudflare Pages/Netlify and
Vercel respectively).

## Scripts

- `npm run dev` — start the dev server
- `npm run build` — type-check and build for production
- `npm run test` — run unit tests (chunking/overlap-add math)
- `npm run lint` — lint the codebase

## License

MIT — see [LICENSE](LICENSE). The bundled dependency ecosystem (React, Vite,
onnxruntime-web, htdemucs) is also permissively licensed; see
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the pitch/tempo licensing
tradeoff we plan to make later.
