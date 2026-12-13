import type { LyricLine } from './types'

const TIME = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g
const OFFSET = /^\[offset:\s*([+-]?\d+)\s*\]$/i

/**
 * Parses LRC: "[mm:ss.xx] text" lines (several timestamps per line allowed),
 * honouring an "[offset: ±ms]" tag. Blank timed lines mark instrumental
 * breaks and are kept as empty lines. Returns lines sorted by time.
 */
export function parseLrc(text: string): LyricLine[] {
  let offset = 0
  const lines: LyricLine[] = []
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim()
    const o = OFFSET.exec(trimmed)
    if (o) {
      offset = Number(o[1]) / 1000
      continue
    }
    const times: number[] = []
    let rest = trimmed
    TIME.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = TIME.exec(trimmed))) {
      times.push(Number(m[1]) * 60 + Number(m[2].replace(':', '.')))
      rest = trimmed.slice(TIME.lastIndex)
    }
    if (!times.length) continue // metadata ([ar:], [ti:]) or untimed text
    for (const t of times) lines.push({ start: Math.max(0, t - offset), text: rest.trim() })
  }
  return lines.sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
}

/** Plain (untimed) lyrics → lines. */
export function parsePlain(text: string): LyricLine[] {
  return text
    .split(/\r?\n/)
    .map((t) => t.trim())
    .map((t) => ({ start: null, text: t }))
}
