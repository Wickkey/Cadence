// Records whatever is connected to it and posts it to the main thread in
// ~0.5 s batches of [left, right] Float32Arrays. Outputs silence.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.size = Math.round(sampleRate / 2)
    this.left = new Float32Array(this.size)
    this.right = new Float32Array(this.size)
    this.filled = 0
    this.port.onmessage = (event) => {
      if (event.data === 'flush') this.flush()
    }
  }
  flush() {
    if (!this.filled) return
    const left = this.left.slice(0, this.filled)
    const right = this.right.slice(0, this.filled)
    this.port.postMessage([left, right], [left.buffer, right.buffer])
    this.filled = 0
  }
  process(inputs) {
    const input = inputs[0]
    if (input && input.length) {
      const l = input[0]
      const r = input[1] || input[0]
      for (let i = 0; i < l.length; i++) {
        this.left[this.filled] = l[i]
        this.right[this.filled] = r[i]
        if (++this.filled === this.size) this.flush()
      }
    }
    return true
  }
}
registerProcessor('cadence-capture', CaptureProcessor)
