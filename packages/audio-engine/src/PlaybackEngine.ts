import { semitonesForRate } from '@cadence/music'
import { createOutputStage } from './limiter'
import { createPitchShifter, shifterLatency, type PitchShifter } from './pitchShifter'
import {
  initialTransport,
  pausedTransport,
  positionAt,
  retimedTransport,
  seekedTransport,
  startedTransport,
  type TransportState,
} from './transport'

export type Tracks = Record<string, AudioBuffer>

/** Time constant for fades (gate, mute, dry/wet crossfade), in seconds. */
const FADE = 0.008

/**
 * Plays one or more equal-length tracks in sync (the original song, or its
 * stems) through a single pitch shifter, so one transpose and one tempo
 * setting apply to everything that's audible.
 *
 *   source → gain(mute) ─┐         ┌→ delay(latency) → dry ─┐
 *   source → gain(mute) ─┼→ bus ───┤                        ├→ gate → limiter → speakers
 *   …                    ┘         └→ pitch shifter  → wet ─┘
 *
 * Tempo: sources play at `rate` (which alone would also raise the pitch) and
 * the shifter compensates by −12·log2(rate) semitones on top of the
 * transpose, so key and tempo are independent.
 *
 * The shifter lives as long as the engine. At the original key and tempo the
 * dry path plays, delayed by exactly the shifter's latency, so moving between
 * untouched and processed audio is a seamless crossfade. The gate hides the
 * shifter's latency after play/seek, so audio from before a pause or seek
 * never leaks.
 *
 * Framework-free; @cadence/react's usePlayer wraps it for React apps.
 */
export class PlaybackEngine {
  private tracks: Tracks = {}
  private gains = new Map<string, GainNode>()
  private muted = new Set<string>()
  private sources: AudioBufferSourceNode[] = []
  private transport: TransportState = initialTransport
  private semitones = 0
  /** Bumped on every start/stop so stale `ended` events are ignored. */
  private generation = 0
  duration = 0
  onEnded: (() => void) | null = null

  private constructor(
    private readonly context: AudioContext,
    private readonly shifter: PitchShifter,
    private readonly latency: number,
    private readonly bus: GainNode,
    private readonly dry: GainNode,
    private readonly wet: GainNode,
    private readonly gate: GainNode,
  ) {}

  static async create(): Promise<PlaybackEngine> {
    const context = new AudioContext()
    const shifter = await createPitchShifter(context, 0)
    const latency = await shifterLatency(shifter)

    const bus = new GainNode(context)
    const delay = new DelayNode(context, { delayTime: latency, maxDelayTime: Math.max(1, latency) })
    const dry = new GainNode(context, { gain: 1 })
    const wet = new GainNode(context, { gain: 0 })
    const gate = new GainNode(context, { gain: 0 })
    const output = createOutputStage(context)
    bus.connect(delay).connect(dry).connect(gate)
    bus.connect(shifter).connect(wet).connect(gate)
    gate.connect(output.input)
    output.output.connect(context.destination)
    return new PlaybackEngine(context, shifter, latency, bus, dry, wet, gate)
  }

  get isPlaying(): boolean {
    return this.transport.isPlaying
  }

  get rate(): number {
    return this.transport.rate
  }

  get position(): number {
    return positionAt(this.transport, this.context.currentTime, this.duration)
  }

  /**
   * Replaces what's playing. By default keeps position, play state and mutes
   * (e.g. switching from the original to its stems); `fresh` starts over,
   * stopped at 0:00 with nothing muted (a different song).
   */
  setTracks(tracks: Tracks, { fresh = false }: { fresh?: boolean } = {}): void {
    const wasPlaying = this.transport.isPlaying && !fresh
    const position = fresh ? 0 : this.position
    if (fresh) this.closeGate()
    this.stopSources()

    for (const gain of this.gains.values()) gain.disconnect()
    this.gains.clear()
    this.tracks = tracks
    this.muted = fresh ? new Set() : new Set([...this.muted].filter((id) => id in tracks))
    this.duration = Math.max(0, ...Object.values(tracks).map((t) => t.duration))

    for (const id of Object.keys(tracks)) {
      const gain = new GainNode(this.context, { gain: this.muted.has(id) ? 0 : 1 })
      gain.connect(this.bus)
      this.gains.set(id, gain)
    }

    this.transport = {
      ...this.transport,
      isPlaying: false,
      offset: Math.min(position, this.duration),
      startedAt: 0,
    }
    if (wasPlaying) {
      // Same moment in the song, so the audio continues seamlessly through the
      // shifter: no gate needed. The context is running, so no resume either.
      const now = this.context.currentTime
      this.transport = startedTransport(this.transport, now, this.duration)
      this.startSources(this.transport.offset, now)
    }
  }

  async play(): Promise<void> {
    if (this.transport.isPlaying || this.duration === 0) return
    await this.context.resume()
    const now = this.context.currentTime
    this.transport = startedTransport(this.transport, now, this.duration)
    this.startSources(this.transport.offset, now)
    this.openGate(now)
  }

  pause(): void {
    if (!this.transport.isPlaying) return
    this.transport = pausedTransport(this.transport, this.context.currentTime, this.duration)
    this.closeGate()
    this.stopSources()
  }

  seek(position: number): void {
    const now = this.context.currentTime
    this.transport = seekedTransport(this.transport, position, now, this.duration)
    if (this.transport.isPlaying) {
      this.closeGate()
      this.stopSources()
      this.startSources(this.transport.offset, now)
      this.openGate(now)
    }
  }

  /** Transposes by `semitones` (key change), independent of tempo. */
  setSemitones(semitones: number): void {
    this.semitones = semitones
    this.updateShifter()
  }

  /** Plays at `rate` × the original tempo (1 = original), keeping the key. */
  setRate(rate: number): void {
    const now = this.context.currentTime
    this.transport = retimedTransport(this.transport, rate, now, this.duration)
    for (const source of this.sources) source.playbackRate.setValueAtTime(rate, now)
    this.updateShifter()
  }

  setMuted(id: string, muted: boolean): void {
    if (muted) this.muted.add(id)
    else this.muted.delete(id)
    const gain = this.gains.get(id)
    if (gain) this.fade(gain.gain, muted ? 0 : 1, this.context.currentTime)
  }

  async dispose(): Promise<void> {
    this.onEnded = null
    this.stopSources()
    await this.context.close()
  }

  /** Points the shifter at transpose − rate compensation; picks dry or wet. */
  private updateShifter(): void {
    const rate = this.transport.rate
    void this.shifter.schedule({ semitones: this.semitones - semitonesForRate(rate) })
    const untouched = this.semitones === 0 && rate === 1
    const now = this.context.currentTime
    this.fade(this.dry.gain, untouched ? 1 : 0, now)
    this.fade(this.wet.gain, untouched ? 0 : 1, now)
  }

  private fade(param: AudioParam, value: number, when: number): void {
    param.cancelScheduledValues(when)
    param.setTargetAtTime(value, when, FADE)
  }

  /** Silences output now (fading out audio buffered before a pause/seek). */
  private closeGate(): void {
    this.fade(this.gate.gain, 0, this.context.currentTime)
  }

  /** Opens the gate when audio started at `startedAt` reaches the output. */
  private openGate(startedAt: number): void {
    const param = this.gate.gain
    const at = startedAt + this.latency
    param.cancelScheduledValues(startedAt)
    param.setTargetAtTime(0, startedAt, FADE / 2)
    param.setTargetAtTime(1, at, FADE / 2)
  }

  private startSources(offset: number, when: number): void {
    const generation = ++this.generation
    let longest: AudioBufferSourceNode | null = null
    for (const [id, buffer] of Object.entries(this.tracks)) {
      const gain = this.gains.get(id)
      if (!gain) continue
      const source = new AudioBufferSourceNode(this.context, {
        buffer,
        playbackRate: this.transport.rate,
      })
      source.connect(gain)
      source.start(when, Math.min(offset, buffer.duration))
      this.sources.push(source)
      if (!longest || buffer.duration > (longest.buffer?.duration ?? 0)) longest = source
    }

    longest?.addEventListener('ended', () => {
      if (generation !== this.generation) return
      // The last `latency` seconds are still in flight; let them play out.
      this.transport = { ...this.transport, isPlaying: false, offset: this.duration, startedAt: 0 }
      this.stopSources()
      this.onEnded?.()
    })
  }

  private stopSources(): void {
    this.generation++
    for (const source of this.sources) {
      try {
        source.stop()
      } catch {
        // Already stopped.
      }
      source.disconnect()
    }
    this.sources = []
  }
}
