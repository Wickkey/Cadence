# @cadence/dsp

Signal-processing building blocks shared by the analysis engines. Pure
TypeScript, no dependencies, runs in browsers, workers and Node.

- `fft`, `hannWindow`, `forEachSpectrum` — radix-2 FFT and short-time spectra.
- `mixToMono`, `decimate`, `resample` — channel mixing and windowed-sinc resampling.
- `cqt(y, config)` — constant-Q magnitudes numerically equivalent to
  `librosa.cqt` (0.11 defaults), so models trained on librosa features
  (Keysh, ChordMini) get the input they expect. Parity is unit-tested against
  librosa fixtures for each model's settings.
