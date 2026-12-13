/** Assembles captured chunks (content-rate PCM) into a 44.1 kHz stereo AudioBuffer. */
export async function assembleCapture(chunks: Float32Array[][], contentRate: number): Promise<AudioBuffer> {
  const length = chunks.reduce((n, c) => n + c[0].length, 0)
  if (!length) throw new Error('Nothing was captured')
  const raw = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: contentRate })
  let offset = 0
  for (const [left, right] of chunks) {
    raw.copyToChannel(left, 0, offset)
    raw.copyToChannel(right ?? left, 1, offset)
    offset += left.length
  }
  // The browser's resampler turns the declared content rate into 44.1 kHz.
  const target = 44100
  const context = new OfflineAudioContext(2, Math.ceil((length / contentRate) * target), target)
  const source = new AudioBufferSourceNode(context, { buffer: raw })
  source.connect(context.destination)
  source.start()
  return context.startRendering()
}
