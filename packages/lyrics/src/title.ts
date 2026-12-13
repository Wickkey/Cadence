/**
 * Turns a messy song title (a filename or a YouTube video title) into lyrics
 * search queries, and judges whether a found track matches the title.
 *
 *   "Kesariya - Brahmāstra ｜ Ranbir Kapoor ｜ Pritam"  → "Kesariya Brahmāstra", "Kesariya", …
 *   "Sathya ｜ Valai Osai ｜ Ilaiyaraaja"               → "Sathya", "Valai Osai", …
 */
const NOISE = [
  /\bofficial\b/gi,
  /\b(full|lyric(al)?|music|audio|video|song|songs|hd|4k|8k|uhd|1080p|720p|remastered|hq)\b/gi,
  /\b(hit|hits|cover|version|teaser|trailer|season|\d+)\b/gi,
  /\bfrom\b\s+["“].*?["”]/gi,
  /\b(tamil|telugu|hindi|malayalam|kannada|english|lyrics?)\b/gi,
  /#\S+/g,
  /@\S+/g,
]

function stripNoise(text: string): string {
  let t = text.replace(/[([{【].*?[)\]}】]/g, ' ') // (Hindi), [Official Video], {…}
  for (const re of NOISE) t = t.replace(re, ' ')
  t = t.replace(/[-–—:：_+,"“”'’]/g, ' ')
  return t.replace(/\s+/g, ' ').trim()
}

function baseTitle(raw: string): string {
  return raw.normalize('NFKC').replace(/\.[a-z0-9]{2,4}$/i, '')
}

/** The main query: the part before the first "|" without video noise. */
export function cleanTitle(raw: string): string {
  return stripNoise(baseTitle(raw).split(/[|｜•]/)[0])
}

/**
 * Queries to try, best first: the main query, each "|" section, each " - "
 * part, and shorter prefixes of the main query. Duplicates and one-letter
 * leftovers are dropped.
 */
export function titleQueries(raw: string, max = 6): string[] {
  const base = baseTitle(raw)
  const sections = base.split(/[|｜•]/)
  const queries = [
    cleanTitle(raw),
    ...sections.map(stripNoise),
    ...sections[0].split(/\s[-–—:：]\s|[：]/).map(stripNoise),
  ]
  const words = cleanTitle(raw).split(' ')
  for (let n = Math.min(3, words.length - 1); n >= 2; n--) queries.push(words.slice(0, n).join(' '))
  const seen = new Set<string>()
  return queries.filter((q) => {
    const key = q.toLowerCase()
    if (q.length < 3 || seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, max)
}

/** Lowercase letters/digits of any script, accents removed — for loose comparison. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/**
 * How well a found track name matches the original title: 1 when it appears
 * in the first two "|" sections (where the song name lives), 0.5 when only in
 * later ones (usually credits: a composer's name can also be a track name),
 * 0 when absent.
 */
export function titleMatch(trackName: string, rawTitle: string): number {
  const track = normalizeForMatch(trackName.replace(/\(.*?\)|\[.*?\]|-\s.*$/g, ''))
  if (track.length < 3) return 0
  const sections = baseTitle(rawTitle).split(/[|｜•]/).map(normalizeForMatch)
  const at = sections.findIndex((s) => s.includes(track))
  return at < 0 ? 0 : at < 2 ? 1 : 0.5
}
