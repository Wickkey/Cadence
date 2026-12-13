import { parseLrc, parsePlain } from './lrc'
import { titleMatch, titleQueries } from './title'
import type { Lyrics } from './types'

/**
 * LRCLIB (lrclib.net): a free, open database of time-synced lyrics; no API
 * key, CORS allowed. Only the search text and song duration are sent — never
 * audio.
 */
const API = 'https://lrclib.net/api'

export interface LyricsCandidate {
  id: number
  trackName: string
  artistName: string
  albumName: string
  /** Seconds. */
  duration: number
  synced: boolean
  /** First line, to tell scripts/versions apart in a picker. */
  preview: string
  /** 1 when the track name appears where song titles go, 0.5 only in credits, 0 absent. */
  titleMatch: number
  syncedLyrics: string | null
  plainLyrics: string | null
}

interface LrclibRecord {
  id: number
  trackName: string
  artistName: string
  albumName: string | null
  duration: number
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

/**
 * Ranks candidates for a song of `duration` seconds: the right track first
 * (its name appears in the title), then synced before plain, then by how
 * close the length is (a different edit means shifted timing).
 */
export function rankCandidates(candidates: LyricsCandidate[], duration?: number): LyricsCandidate[] {
  const score = (c: LyricsCandidate) => {
    const gap = duration ? Math.abs(c.duration - duration) : 0
    return (1 - c.titleMatch) * 10_000 + (c.synced ? 0 : 1000) + Math.min(gap, 999)
  }
  return [...candidates].sort((a, b) => score(a) - score(b))
}

/** fetch with one polite retry when LRCLIB rate-limits (HTTP 429). */
async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal })
  if (response.status !== 429) return response
  const wait = Math.min(10, Number(response.headers.get('retry-after')) || 2)
  await new Promise((r) => setTimeout(r, wait * 1000))
  return fetch(url, { signal })
}

/** One LRCLIB search. `title` (the original song title) is used to score matches. */
export async function searchLyrics(
  query: string,
  { duration, title = query, signal }: { duration?: number; title?: string; signal?: AbortSignal } = {},
): Promise<LyricsCandidate[]> {
  if (!query.trim()) return []
  const response = await get(`${API}/search?q=${encodeURIComponent(query)}`, signal)
  if (!response.ok) throw new Error(`Lyrics search failed (HTTP ${response.status})`)
  const records = (await response.json()) as LrclibRecord[]
  const candidates = records
    .filter((r) => !r.instrumental && (r.syncedLyrics || r.plainLyrics))
    .map<LyricsCandidate>((r) => ({
      id: r.id,
      trackName: r.trackName,
      artistName: r.artistName,
      albumName: r.albumName ?? '',
      duration: r.duration,
      synced: !!r.syncedLyrics,
      preview: ((r.syncedLyrics ? parseLrc(r.syncedLyrics) : parsePlain(r.plainLyrics ?? '')).find((l) => l.text)?.text ?? ''),
      titleMatch: titleMatch(r.trackName, title),
      syncedLyrics: r.syncedLyrics,
      plainLyrics: r.plainLyrics,
    }))
  return rankCandidates(candidates, duration)
}

/**
 * Finds lyrics for a song from its (messy) title: tries the queries from
 * titleQueries in turn and stops at the first synced result whose name
 * appears in the title and whose length is within 10 s. Returns all
 * candidates seen, best first (for a version picker).
 */
export async function findLyrics(
  rawTitle: string,
  { duration, signal }: { duration?: number; signal?: AbortSignal } = {},
): Promise<{ query: string; candidates: LyricsCandidate[]; confident: boolean }> {
  const seen = new Map<number, LyricsCandidate>()
  let firstHit = ''
  for (const query of titleQueries(rawTitle)) {
    const results = await searchLyrics(query, { duration, title: rawTitle, signal })
    if (results.length && !firstHit) firstHit = query
    for (const c of results) seen.set(c.id, c)
    const best = rankCandidates([...seen.values()], duration)[0]
    if (best && isConfident(best, duration)) {
      return { query, candidates: rankCandidates([...seen.values()], duration), confident: true }
    }
  }
  const candidates = rankCandidates([...seen.values()], duration)
  return { query: firstHit, candidates, confident: !!candidates[0] && isConfident(candidates[0], duration) }
}

/** Right name, synced, and about the same length: very likely the right lyrics, in time. */
export function isConfident(c: LyricsCandidate, duration?: number): boolean {
  return c.titleMatch === 1 && c.synced && (!duration || Math.abs(c.duration - duration) <= 10)
}

export function lyricsFromCandidate(c: LyricsCandidate): Lyrics {
  const synced = !!c.syncedLyrics
  return {
    source: 'lrclib',
    synced,
    lines: synced ? parseLrc(c.syncedLyrics!) : parsePlain(c.plainLyrics ?? ''),
    title: `${c.trackName} — ${c.artistName}`,
    credit: 'Lyrics from LRCLIB (lrclib.net), community-contributed',
  }
}
