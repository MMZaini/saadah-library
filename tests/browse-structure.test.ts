import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildStructureFromHadiths, type BookStructureMap } from '../lib/book-structure'
import {
  initialExpandedCategories,
  toBrowseStructure,
  volumesInSharedCategories,
} from '../lib/browse-structure'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

function runtimeJson<T>(...parts: string[]): T {
  const manifest = JSON.parse(
    readFileSync(join(repoRoot, 'public/data/thaqalayn/current/manifest.json'), 'utf8'),
  ) as { version: string }
  return JSON.parse(
    readFileSync(
      join(repoRoot, 'public/data/thaqalayn', manifest.version, 'runtime', ...parts),
      'utf8',
    ),
  ) as T
}

const UYUN = ['Uyun-akhbar-al-Rida-Volume-1-Saduq', 'Uyun-akhbar-al-Rida-Volume-2-Saduq']

const volumeStructure = (volumeId: string) =>
  runtimeJson<BookStructureMap>('structures', `${volumeId}.json`)

function mergedStructure(volumeIds: string[]): BookStructureMap {
  const all = runtimeJson<Record<string, { structure: BookStructureMap }>>('structures', 'all.json')
  const entry = all[`__merged__:${[...volumeIds].sort().join('|')}`]
  expect(entry, 'merged structure missing from all.json').toBeDefined()
  return entry.structure
}

describe('toBrowseStructure', () => {
  // ʿUyūn's "Content" is category 2 in volume 1 but category 1 in volume 2; the
  // merged structure carries only one id, which broke volume-2 chapter links
  // and chapter filters in "All volumes".
  it("gives chapters in a category shared across volumes their own volume's id", () => {
    const merged = mergedStructure(UYUN)
    expect(volumesInSharedCategories(merged).sort()).toEqual(UYUN)

    const browse = toBrowseStructure(merged, new Map(UYUN.map((id) => [id, volumeStructure(id)])))
    const chapters = Object.values(browse.Content.chapters)
    const idsByVolume = (volumeId: string) =>
      new Set(chapters.filter((c) => c.bookId === volumeId).map((c) => c.categoryId))

    expect(idsByVolume(UYUN[0])).toEqual(new Set(['2']))
    expect(idsByVolume(UYUN[1])).toEqual(new Set(['1']))
  })

  it('agrees with the hadiths themselves when built from full volumes (API fallback)', () => {
    const perVolume = UYUN.map((id) => [id, runtimeJson<never[]>('volumes', `${id}.json`)] as const)
    const merged = buildStructureFromHadiths(perVolume.flatMap(([, hadiths]) => hadiths))
    const browse = toBrowseStructure(
      merged,
      new Map(perVolume.map(([id, hadiths]) => [id, buildStructureFromHadiths(hadiths)])),
    )
    const hadiths = perVolume.flatMap(([, h]) => h) as Array<{
      bookId: string
      categoryId: string
      chapterInCategoryId: number
    }>
    for (const category of Object.values(browse)) {
      for (const chapter of Object.values(category.chapters)) {
        const matches = hadiths.filter(
          (h) =>
            h.bookId === chapter.bookId &&
            h.categoryId === chapter.categoryId &&
            h.chapterInCategoryId === chapter.chapterInCategoryId,
        )
        expect(matches.length, `${chapter.bookId} ${chapter.chapter}`).toBe(chapter.hadithCount)
      }
    }
  })

  it('keeps the dataset order of real book headings, Introduction first', () => {
    const kafi = Object.keys(
      toBrowseStructure(
        mergedStructure(Array.from({ length: 8 }, (_, i) => `Al-Kafi-Volume-${i + 1}-Kulayni`)),
        new Map(),
      ),
    )
    expect(kafi[0]).toBe('Introduction')
    expect(kafi[1]).toBe('The Book of Intelligence and Ignorance')
    expect(kafi.at(-1)).toBe('The Book - Garden (of Flowers)')

    const faqihVol2 = Object.keys(
      toBrowseStructure(volumeStructure('Man-La-Yahduruh-al-Faqih-Volume-2-Saduq'), new Map()),
    )
    expect(faqihVol2).toEqual([
      'Book of Zakat',
      'Book of Fasting',
      'Book of Pilgrimage and Its Virtues',
    ])
  })
})

describe('initialExpandedCategories', () => {
  const browse = (volumeIds: string[]) =>
    toBrowseStructure(
      volumeIds.length === 1 ? volumeStructure(volumeIds[0]) : mergedStructure(volumeIds),
      new Map(),
    )
  const defaults = (...volumeIds: string[]) => initialExpandedCategories(browse(volumeIds), null)

  it('opens a book that is a single section, titled or generic', () => {
    expect(defaults('Kitab-al-Mumin-Ahwazi')).toEqual(['The Believer’s Distinctions'])
    expect(defaults('Al-Kafi-Volume-8-Kulayni')).toEqual(['The Book - Garden (of Flowers)'])
    expect(defaults('Maani-al-Akhbar-Saduq')).toEqual(['Content'])
  })

  it('opens an introduction together with the one section it introduces', () => {
    for (const volumeId of [
      'Al-Tawhid-Saduq',
      'Kamil-al-Ziyarat-Qummi',
      'Kitab-al-Ghayba-Numani',
      'Kitab-al-Zuhd-Ahwazi',
      'Uyun-akhbar-al-Rida-Volume-1-Saduq',
    ]) {
      expect(defaults(volumeId), volumeId).toEqual(['Introduction', 'Content'])
    }
    expect(defaults('Kamal-al-Din-wa-Tamam-al-Nima-Saduq')).toEqual([
      "Author's Introduction",
      'The Occultations and the Proofs',
    ])
    // ʿUyūn's "All volumes": volume 2's Content merges into volume 1's.
    expect(defaults(...UYUN)).toEqual(['Introduction', 'Content'])
  })

  it('leaves books with several sections closed', () => {
    expect(defaults('Al-Kafi-Volume-1-Kulayni')).toEqual([])
    expect(defaults('Thawab-al-Amal-wa-iqab-al-Amal-Saduq')).toEqual([])
    expect(defaults('Nahj-al-Balagha-Radi')).toEqual([])
    expect(defaults('Man-La-Yahduruh-al-Faqih-Volume-2-Saduq')).toEqual([])
  })

  it("keeps the reader's own choice, even when they closed everything", () => {
    const structure = browse(['Uyun-akhbar-al-Rida-Volume-1-Saduq'])
    expect(initialExpandedCategories(structure, [])).toEqual([])
    expect(initialExpandedCategories(structure, ['Content'])).toEqual(['Content'])
    // Keys this structure doesn't have (another volume's, an older dataset's) drop out.
    expect(initialExpandedCategories(structure, ['Gone', 'Introduction'])).toEqual(['Introduction'])
  })

  it('opens nothing in an empty structure', () => {
    expect(initialExpandedCategories({}, null)).toEqual([])
  })
})
