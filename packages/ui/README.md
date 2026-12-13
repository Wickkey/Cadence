# @cadence/ui

Presentational React components and design tokens for Cadence apps. Every
component takes plain data and callbacks; none touches an engine or a hook,
so any app can drive them with its own data.

```ts
import '@cadence/ui/styles.css' // once, in the app entry
import { Transport, TransposeControl, TempoControl, KeyBadge, StemList } from '@cadence/ui'
```

| Component | Props (main) |
|---|---|
| `FileDropzone` | `onFileSelected`, `onRejected`, `compact`, `disabled` |
| `Transport` | `isPlaying`, `position`, `duration`, `onTogglePlay`, `onSeek` |
| `TransposeControl` | `semitones`, `onChange` |
| `TempoControl` | `rate`, `originalBpm` (or null → percent), `onChange(rate)` |
| `KeyBadge` | `musicalKey`, `confidence`, `semitones`, `analyzing` |
| `BpmCorrection` | `onHalve`, `onDouble` |
| `StemList` | `stems: {id, label}[]`, `muted`, `exporting`, `onToggleMute`, `onDownload` |
| `SeparationProgress` | `progress: { fraction, message }` |

Styles use CSS custom properties (`--accent`, `--surface`, …) with light and
dark themes; override them on `:root` to re-skin. Page layout belongs to the app.
