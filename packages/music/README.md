# @cadence/music

Pure, dependency-free music helpers shared by every Cadence package and app.

```ts
import { keyName, transposeKey, rateForBpm, semitonesForRate, exportFilename } from '@cadence/music'

keyName(transposeKey({ tonic: 9, mode: 'minor' }, 2)) // "B minor"
rateForBpm(110, 100)                                  // 1.1 (clamped to 0.5–2)
semitonesForRate(2)                                   // 12
exportFilename('Song', { semitones: 2, rate: 1.1, bpm: 110 }) // "Song (+2, 110 BPM).wav"
```

- **Keys** (`keys.ts`): `MusicalKey`, `keyName`, `shortKeyName`, `transposeKey`, `relativeKey`.
- **Tempo** (`tempo.ts`): `clampRate`, `rateForBpm`, `bpmAtRate`, `semitonesForRate`, `formatRateChange`.
- **Formatting** (`format.ts`): `clampSemitones`, `formatSemitones`, `formatTime`, `stripExtension`, `exportFilename`.

Runs anywhere (browser, worker, Node). No DOM, no React.
