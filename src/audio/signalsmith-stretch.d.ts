// Minimal types for signalsmith-stretch (ships without TypeScript types).
// Only the parts Cadence uses; see node_modules/signalsmith-stretch/README.md.
declare module 'signalsmith-stretch' {
  export interface StretchSchedule {
    output?: number
    active?: boolean
    input?: number
    rate?: number
    semitones?: number
    tonalityHz?: number
    formantSemitones?: number
    formantCompensation?: boolean
    formantBaseHz?: number
  }

  export interface StretchNode extends AudioWorkletNode {
    schedule(change: StretchSchedule): Promise<unknown>
    start(when?: number): Promise<unknown>
    stop(when?: number): Promise<unknown>
    /** Live-input latency, in seconds. */
    latency(): Promise<number>
  }

  export default function SignalsmithStretch(
    context: BaseAudioContext,
    options?: AudioWorkletNodeOptions,
  ): Promise<StretchNode>
}
