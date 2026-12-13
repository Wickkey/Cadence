# @cadence/react

React hooks over the Cadence engines. Hooks hold state and expose stable
actions; they render nothing. Pair with `@cadence/ui` or your own components.

| Hook | Wraps | Returns |
|---|---|---|
| `usePlayer()` | `PlaybackEngine` | `state` (isPlaying, position, duration, semitones, rate, muted) and `load`, `togglePlay`, `seek`, `setSemitones`, `setRate`, `setMuted` |
| `useSongAnalysis(buffer)` | `analyzeSong` | `{ status: 'idle' \| 'analyzing' \| 'done' \| 'error', analysis? }`, re-run per song |
| `useStemSeparation({ modelUrl })` | `StemSeparator` | `progress`, `stems`, `separate(song)`, `reset()` |
| `useExport()` | `renderMix` + WAV | `exporting`, `error`, `exportTracks(job, tracks, { semitones, rate, bpm }, name)` |

Peer dependency: `react` 18.
