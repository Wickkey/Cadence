# @cadence/stem-separation

Splits a song into drums / bass / other / vocals in the browser with
[htdemucs](https://github.com/facebookresearch/demucs) on onnxruntime-web
(WebGPU, falling back to multi-threaded WASM). Framework-free.

```ts
import { StemSeparator } from '@cadence/stem-separation'

const separator = new StemSeparator({ modelUrl: '/models/htdemucs-web.onnx' })
const stems = await separator.separate(song /* 44.1 kHz stereo */, {
  onProgress: ({ phase, fraction, message }) => {},
  signal, // AbortSignal: cancels and stops the worker
})
stems.vocals // AudioBuffer
separator.dispose()
```

The model is downloaded once and kept in Cache Storage. The loaded model stays
in the worker between runs, so a second song skips loading. Run one
separation at a time per separator.

**The model:** `npm run prepare-model` (from the repo root) downloads the
published ONNX export and converts its float64 ops to float32, which the
browser runtime needs. The root script writes it into the web app's
`public/models/`. Host it wherever you like (with CORS) and pass the URL.

**Consumer requirements (Vite):**
- `optimizeDeps.exclude: ['onnxruntime-web']`, so the runtime can find its `.wasm`.
- COOP/COEP headers (`Cross-Origin-Opener-Policy: same-origin`,
  `Cross-Origin-Embedder-Policy: require-corp`), or WASM inference runs
  single-threaded.
