# Architecture

## Principle

Everything expensive runs client-side. The server only serves static assets
and the ONNX model file (a public, model-only artifact — not user data),
cached in IndexedDB after the first load. No user audio, lyrics, or derived
stems are ever uploaded to or stored on a server.

## Pipeline (implemented slice: upload → stem separation)

```
User's browser
 ┌─────────────────────────────────────────────────────────────┐
 │  React UI (upload, progress; later: mixer/pitch/lyrics)      │
 │        │                                                      │
 │        ▼                                                      │
 │  Web Audio API: decodeAudioData → resample to 44.1kHz stereo │
 │        │                                                      │
 │        ▼                                                      │
 │  Chunker: split into ~7.8s overlapping segments               │
 │        │  (postMessage per chunk)                             │
 │        ▼                                                      │
 │  Web Worker: onnxruntime-web session (WebGPU, fallback WASM) │
 │     - htdemucs ONNX model (fetched once from Hugging Face,   │
 │       cached in IndexedDB as raw bytes for future loads)      │
 │        │  (returns 4 stem tensors per chunk)                  │
 │        ▼                                                      │
 │  Stitcher: overlap-add stems back into full-length buffers    │
 │        │                                                      │
 │        ▼                                                      │
 │  Playback (<audio> per stem, WAV export)                      │
 └─────────────────────────────────────────────────────────────┘
        No network calls except the one-time model download.
```

Relevant files: `src/features/stem-separation/` (the whole pipeline),
`src/lib/onnxSession.ts` (execution-provider selection), `src/components/`
(thin, presentational UI).

### Model

[`StemSplitio/htdemucs-onnx`](https://huggingface.co/StemSplitio/htdemucs-onnx)
— Meta's Demucs (MIT-licensed), 4-stem `htdemucs`, exported to ONNX. Input
tensor `mix`, shape `(1, 2, 343980)` (stereo, 44.1kHz, 7.8s segment, values in
`[-1, 1]`); output tensor `stems`, shape `(1, 4, 2, 343980)`, stem order
`drums, bass, other, vocals`. Longer audio is processed as overlapping 7.8s
chunks and reassembled with a linear crossfade (`chunker.ts`).

### Cross-origin isolation

`onnxruntime-web`'s multi-threaded WASM backend requires
`SharedArrayBuffer`, which needs COOP/COEP headers. Set in `vite.config.ts`
(dev/preview) and mirrored in `public/_headers` (Cloudflare Pages/Netlify)
and `vercel.json` (Vercel) so production deploys keep multi-threading.

## Planned slices (not built yet)

- **Mixer**: per-stem `GainNode`s (mute/solo/volume) wired into one
  `AudioContext` graph, replacing the plain `<audio>` elements used for MVP
  playback.
- **Pitch/tempo**: `SoundTouchJS` (`@soundtouchjs/audio-worklet`), a pure-JS
  WSOLA implementation, inserted into the same graph. Chosen over
  `rubberband-wasm`/`rubberband-web` specifically to avoid the GPL licensing
  of the Rubber Band library (which would require a commercial license for
  proprietary distribution) — keeps the whole stack MIT/permissive.
- **Lyric sync**: user-provided lyrics + Whisper word-level timestamps,
  aligned against the separated vocal stem, rendered as karaoke-style
  captions during playback. Never scraped or bundled by the app.
- **BPM / time signature**: `realtime-bpm-analyzer` for BPM; time-signature
  detection (3/4, 4/4, 5/4) via beat/onset-interval heuristics on top of it.

Each becomes a new `src/features/<slice>/` folder following the same
pattern as `stem-separation`: pure logic + a hook, thin components in
`src/components/`.
