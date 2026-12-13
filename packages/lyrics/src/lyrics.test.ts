import { describe, expect, it } from 'vitest'
import { parseLrc, parsePlain } from './lrc'
import { rankCandidates, type LyricsCandidate } from './lrclib'
import { cleanTitle, titleMatch, titleQueries } from './title'

describe('LRC parsing', () => {
  it('parses timestamps, repeated stamps, breaks and offsets', () => {
    const lines = parseLrc(
      ['[ar:Someone]', '[offset:+500]', '[00:09.78] Mujhko', '[00:13.16][01:02.50]Chorus line', '[00:20.00]', 'stray text'].join('\n'),
    )
    expect(lines.map((l) => [l.start, l.text])).toEqual([
      [9.28, 'Mujhko'],
      [12.66, 'Chorus line'],
      [19.5, ''],
      [62, 'Chorus line'],
    ])
  })

  it('keeps plain lyrics untimed', () => {
    expect(parsePlain('a\n\nb')).toEqual([
      { start: null, text: 'a' },
      { start: null, text: '' },
      { start: null, text: 'b' },
    ])
  })
})

describe('title cleaning', () => {
  it.each([
    ['Kesariya - Brahmāstra ｜ Ranbir Kapoor ｜ Alia Bhatt ｜ Pritam ｜ Arijit Singh.mp3', 'Kesariya Brahmāstra'],
    ['JAWAN： Chaleya (Hindi) ｜ Shah Rukh Khan ｜ Nayanthara.wav', 'JAWAN Chaleya'],
    ['Minnale - Vaseegara Official Video ｜ Full HD ｜ Harris Jayaraj.mp3', 'Minnale Vaseegara'],
    ['Premam Malare Video Song ｜ Rajesh Murugesan.mp3', 'Premam Malare'],
    ['Samajavaragamana Video Song (4K) (Telugu) ｜ AlaVaikunthapurramuloo.mp3', 'Samajavaragamana'],
  ])('%s → %s', (raw, expected) => {
    expect(cleanTitle(raw)).toBe(expected)
  })
})

describe('candidate ranking', () => {
  const c = (id: number, duration: number, synced: boolean, match = 1) =>
    ({ id, duration, synced, titleMatch: match }) as LyricsCandidate
  it('prefers the right track, then synced lyrics, then the closest length', () => {
    expect(rankCandidates([c(1, 200, false), c(2, 260, true), c(3, 175, true), c(4, 172, true, 0)], 172).map((x) => x.id)).toEqual([3, 2, 1, 4])
  })
})

describe('title queries and matching', () => {
  it('tries each section and dash part', () => {
    expect(titleQueries('Sathya ｜ Valai Osai ｜ Ilaiyaraaja ｜ S. P. Balasubrahmanyam.mp3')).toContain('Valai Osai')
    expect(titleQueries('Jodhaa Akbar (Tamil) - Muzhumadhi Video ｜ @A.R. Rahman.mp3')).toContain('Muzhumadhi')
    expect(titleQueries('AR Rahman Hit Songs ｜ Urvasi Urvasi Song ｜ Kadhalan Tamil Movie.mp3')).toContain('Urvasi Urvasi')
  })

  it('matches track names inside messy titles, ignoring accents and "(From …)"', () => {
    expect(titleMatch('Kesariya (From "Brahmastra")', 'Kesariya - Brahmāstra ｜ Ranbir Kapoor')).toBe(1)
    expect(titleMatch('Agar Tum Saath Ho', 'AR Rahman Hit Songs ｜ Urvasi Urvasi Song')).toBe(0)
    expect(titleMatch('Valai Osai', 'Sathya ｜ Valai Osai ｜ Ilaiyaraaja')).toBe(1)
    // A composer's name in the credits is only a weak match.
    expect(titleMatch('Ar Rahman', 'Maduraikku Pogathadi ｜ Azhagiya Tamil Magan ｜ Vijay ｜ AR Rahman')).toBe(0.5)
  })
})
