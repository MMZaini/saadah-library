import { describe, expect, it } from 'vitest'
import { latestChapterPerBook, type ReadingHistoryEntry } from '../lib/reading-history'

const entry = (path: string, timestamp: number): ReadingHistoryEntry => ({
  path,
  bookTitle: path.split('/')[1],
  chapter: path,
  timestamp,
})

describe('latestChapterPerBook', () => {
  it('keeps only the most recent chapter of each book', () => {
    const result = latestChapterPerBook([
      entry('/al-kafi/volume/1/chapter/2/3', 30),
      entry('/al-kafi/volume/5/chapter/1/1', 50),
      entry('/al-tawhid/chapter/1/1', 40),
      entry('/al-kafi/volume/2/chapter/1/9', 10),
    ])
    expect(result.map((e) => e.path)).toEqual([
      '/al-kafi/volume/5/chapter/1/1',
      '/al-tawhid/chapter/1/1',
    ])
  })

  it('caps the list at three books, newest first', () => {
    const result = latestChapterPerBook([
      entry('/a/chapter/1/1', 1),
      entry('/b/chapter/1/1', 2),
      entry('/c/chapter/1/1', 3),
      entry('/d/chapter/1/1', 4),
    ])
    expect(result.map((e) => e.path)).toEqual([
      '/d/chapter/1/1',
      '/c/chapter/1/1',
      '/b/chapter/1/1',
    ])
  })

  it('treats book slugs case-insensitively', () => {
    const result = latestChapterPerBook([
      entry('/Al-Tawhid/chapter/1/1', 1),
      entry('/al-tawhid/chapter/2/1', 2),
    ])
    expect(result).toHaveLength(1)
    expect(result[0].path).toBe('/al-tawhid/chapter/2/1')
  })
})
