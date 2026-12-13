/**
 * In-place iterative radix-2 complex FFT. `re` and `im` must have the same
 * power-of-two length. Twiddle factors are cached per size.
 */
const twiddleCache = new Map<number, { cos: Float64Array; sin: Float64Array }>()

function twiddles(n: number) {
  let t = twiddleCache.get(n)
  if (!t) {
    const cos = new Float64Array(n / 2)
    const sin = new Float64Array(n / 2)
    for (let i = 0; i < n / 2; i++) {
      cos[i] = Math.cos((2 * Math.PI * i) / n)
      sin[i] = -Math.sin((2 * Math.PI * i) / n)
    }
    t = { cos, sin }
    twiddleCache.set(n, t)
  }
  return t
}

export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0
}

export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  if (!isPowerOfTwo(n) || im.length !== n) throw new Error('fft: length must be a power of two')
  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  const { cos, sin } = twiddles(n)
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1
    const step = n / size
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step]
        const wi = sin[k * step]
        const a = start + k
        const b = a + half
        const tr = re[b] * wr - im[b] * wi
        const ti = re[b] * wi + im[b] * wr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
      }
    }
  }
}

export function hannWindow(size: number): Float64Array {
  const w = new Float64Array(size)
  for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)
  return w
}

/**
 * Short-time magnitude spectra: calls `onFrame(magnitudes, frameIndex)` for
 * each Hann-windowed frame of `size` samples, `hop` apart. `magnitudes` has
 * size/2 + 1 bins and is reused between calls.
 */
export function forEachSpectrum(
  signal: Float32Array,
  size: number,
  hop: number,
  onFrame: (magnitudes: Float64Array, frame: number) => void,
): number {
  const window = hannWindow(size)
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const mags = new Float64Array(size / 2 + 1)
  let frame = 0
  for (let start = 0; start + size <= signal.length; start += hop, frame++) {
    for (let i = 0; i < size; i++) {
      re[i] = signal[start + i] * window[i]
      im[i] = 0
    }
    fft(re, im)
    for (let k = 0; k <= size / 2; k++) mags[k] = Math.hypot(re[k], im[k])
    onFrame(mags, frame)
  }
  return frame
}
