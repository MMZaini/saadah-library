import { describe, expect, it } from 'vitest'
import type { Hadith } from '@/lib/api'
import { getChapterUrl, getHadithUrl } from '@/lib/hadith-urls'
import {
  parseCategoryId,
  parseChapterId,
  parsePositiveId,
  resolveBookRoute,
  resolveVolumeBookId,
  volumeNumberOf,
} from '@/lib/reader-params'

const hadith = (overrides: Partial<Hadith>) =>
  ({
    id: 7,
    bookId: '',
    volume: 1,
    categoryId: '2',
    chapterInCategoryId: 3,
    ...overrides,
  }) as Hadith

describe('hadith and chapter URLs', () => {
  it('puts the volume in multi-volume URLs', () => {
    const kafi = hadith({ bookId: 'Al-Kafi-Volume-3-Kulayni', volume: 3 })
    expect(getHadithUrl(kafi)).toBe('/al-kafi/volume/3/hadith/7')
    expect(getChapterUrl(kafi)).toBe('/al-kafi/volume/3/chapter/2/3')

    const uyun = hadith({ bookId: 'Uyun-akhbar-al-Rida-Volume-2-Saduq', volume: 2 })
    expect(getHadithUrl(uyun)).toBe('/uyun-akhbar-al-rida/volume/2/hadith/7')
    expect(getChapterUrl(uyun)).toBe('/uyun-akhbar-al-rida/volume/2/chapter/2/3')
  })

  it('uses the short slug and no volume for single-volume books', () => {
    const nahj = hadith({ bookId: 'Nahj-al-Balagha-Radi' })
    expect(getHadithUrl(nahj)).toBe('/nahj-al-balagha/hadith/7')
    expect(getChapterUrl(nahj)).toBe('/nahj-al-balagha/chapter/2/3')
  })

  it('keeps chapter id 0', () => {
    expect(getChapterUrl(hadith({ bookId: 'Al-Khisal-Saduq', chapterInCategoryId: 0 }))).toBe(
      '/al-khisal/chapter/2/0',
    )
  })
})

describe('reader URL params', () => {
  it('accepts only whole numbers', () => {
    expect(parsePositiveId('12')).toBe(12)
    expect(parsePositiveId('0')).toBeNull()
    expect(parsePositiveId('12abc')).toBeNull()
    expect(parsePositiveId('1.5')).toBeNull()
    expect(parsePositiveId(undefined)).toBeNull()
    expect(parseChapterId('0')).toBe(0)
    expect(parseChapterId('-1')).toBeNull()
    expect(parseCategoryId('04')).toBe('04')
    expect(parseCategoryId('x')).toBeNull()
  })

  it('resolves book slugs to their config, title and canonical path', () => {
    expect(resolveBookRoute('al-kafi')).toMatchObject({ title: 'Al-Kāfi', path: '/al-kafi' })
    expect(resolveBookRoute('Al-Amali-Mufid')).toMatchObject({
      bookId: 'Al-Amali-Mufid',
      title: 'Al-Amālī (Mufīd)',
      path: '/al-amali-mufid',
    })
    expect(resolveBookRoute('uyun-akhbar-al-rida')).toMatchObject({
      bookId: 'Uyun-akhbar-al-Rida-Volume-1-Saduq',
      path: '/uyun-akhbar-al-rida',
    })
    expect(resolveBookRoute('no-such-book')).toBeNull()
  })

  it('resolves a volume segment, or null for a volume the book does not have', () => {
    expect(resolveVolumeBookId('Al-Kafi', '3')).toBe('Al-Kafi-Volume-3-Kulayni')
    expect(resolveVolumeBookId('Al-Kafi', 'Al-Kafi-Volume-8-Kulayni')).toBe(
      'Al-Kafi-Volume-8-Kulayni',
    )
    expect(resolveVolumeBookId('Al-Kafi', '9')).toBeNull()
    expect(resolveVolumeBookId('Al-Kafi', 'abc')).toBeNull()
    expect(resolveVolumeBookId('Uyun-akhbar-al-Rida-Volume-1-Saduq', '2')).toBe(
      'Uyun-akhbar-al-Rida-Volume-2-Saduq',
    )
    // A single-volume book is its own only volume.
    expect(resolveVolumeBookId('Nahj-al-Balagha-Radi', '1')).toBe('Nahj-al-Balagha-Radi')
    expect(volumeNumberOf('Al-Kafi-Volume-3-Kulayni')).toBe(3)
    expect(volumeNumberOf('Nahj-al-Balagha-Radi')).toBeNull()
  })
})
