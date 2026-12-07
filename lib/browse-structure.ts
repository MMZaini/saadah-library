// Category → chapter structure as the book-browsing views (chapter grid, tree
// view) consume it. Wraps lib/book-structure.ts: picks the single- or
// multi-volume structure, falls back to building it from full volume payloads,
// orders categories, and resolves each chapter's per-volume category id.

import {
  buildStructureFromHadiths,
  fetchBookStructure,
  fetchMultiVolumeStructure,
  type BookStructureMap,
  type CategoryMeta,
  type ChapterMeta,
} from './book-structure'
import { thaqalaynApi } from './api'

/**
 * A chapter plus the category id *of its own volume*. Merged multi-volume
 * structures combine same-titled categories whose ids differ per volume
 * (ʿUyūn's "Content" is category 2 in volume 1 but category 1 in volume 2), so
 * the category's `categoryId` is only right for one of them; routes and
 * chapter filters must use this one.
 */
export interface BrowseChapter extends ChapterMeta {
  categoryId: string
}

export interface BrowseCategory extends Omit<CategoryMeta, 'chapters'> {
  /** Keyed by an opaque id (see ChapterMeta) — display `chapter.chapter`. */
  chapters: Record<string, BrowseChapter>
}

export type BrowseStructure = Record<string, BrowseCategory>

const GENERIC_CATEGORY_NAMES = new Set(['content', 'uncategorized', 'no category'])

const normalizeCategoryName = (value: string) => value.toLowerCase().trim().replace(/\s+/g, ' ')

/** A placeholder wrapper ("Content") rather than a real book heading. */
export function isGenericCategory(categoryKey: string, category: BrowseCategory): boolean {
  return (
    GENERIC_CATEGORY_NAMES.has(normalizeCategoryName(categoryKey)) ||
    GENERIC_CATEGORY_NAMES.has(normalizeCategoryName(category.category))
  )
}

/** "Introduction", "Author's Introduction" — shared by ordering and default-open. */
const isIntroduction = (categoryKey: string) =>
  normalizeCategoryName(categoryKey).includes('introduction')

const categoryRank = (key: string) => {
  if (isIntroduction(key)) return 0
  if (key.toLowerCase().includes('content')) return 1
  return 2
}

/**
 * The categories a browsing view starts with open. `saved` is the reader's own
 * choice for this selection, kept as long as it exists (an empty list means
 * they closed everything) minus keys this structure doesn't have. Without one,
 * a book that is a single section once an introduction is set aside —
 * Kitāb al-Muʾmin's one heading, "Introduction" + "Content" — opens in full,
 * since there is nothing to choose between; anything larger starts closed.
 */
export function initialExpandedCategories(
  structure: BrowseStructure,
  saved: readonly string[] | null,
): string[] {
  const keys = Object.keys(structure)
  if (saved) return saved.filter((key) => keys.includes(key))
  return keys.filter((key) => !isIntroduction(key)).length <= 1 ? keys : []
}

/**
 * Introduction first, then a generic "Content" section, otherwise the book's
 * own (dataset) order — the sort is stable, so real book headings keep their
 * sequence.
 */
function orderCategories(structure: BrowseStructure): BrowseStructure {
  return Object.fromEntries(
    Object.entries(structure).sort(([a], [b]) => categoryRank(a) - categoryRank(b)),
  )
}

/**
 * Volumes whose own structure is needed to resolve chapter category ids: those
 * in a category that spans several volumes (only those can carry a wrong id).
 */
export function volumesInSharedCategories(structure: BookStructureMap): string[] {
  const shared = new Set<string>()
  for (const category of Object.values(structure)) {
    const volumeIds = new Set<string>()
    for (const chapter of Object.values(category.chapters)) {
      if (chapter.bookId) volumeIds.add(chapter.bookId)
    }
    if (volumeIds.size > 1) volumeIds.forEach((id) => shared.add(id))
  }
  return [...shared]
}

/**
 * Orders categories and gives every chapter its own volume's category id,
 * looked up (by category title) in that volume's structure when available.
 */
export function toBrowseStructure(
  structure: BookStructureMap,
  volumeStructures: ReadonlyMap<string, BookStructureMap | null>,
): BrowseStructure {
  const result: BrowseStructure = {}
  for (const [categoryKey, category] of Object.entries(structure)) {
    const chapters: Record<string, BrowseChapter> = {}
    for (const [chapterKey, chapter] of Object.entries(category.chapters)) {
      const ownCategoryId = chapter.bookId
        ? volumeStructures.get(chapter.bookId)?.[categoryKey]?.categoryId
        : undefined
      chapters[chapterKey] = { ...chapter, categoryId: ownCategoryId ?? category.categoryId }
    }
    result[categoryKey] = { ...category, chapters }
  }
  return orderCategories(result)
}

async function resolve(
  structure: BookStructureMap,
  volumeStructure: (volumeId: string) => Promise<BookStructureMap | null>,
): Promise<BrowseStructure> {
  const byVolume = new Map(
    await Promise.all(
      volumesInSharedCategories(structure).map(
        async (volumeId) => [volumeId, await volumeStructure(volumeId).catch(() => null)] as const,
      ),
    ),
  )
  return toBrowseStructure(structure, byVolume)
}

/**
 * Structure for one volume, or the merged structure of several ("All
 * volumes"). Uses the lightweight generated structure when available and only
 * downloads the full volumes as a fallback. Resolves to `{}` when the volumes
 * hold no hadith.
 */
export async function loadBrowseStructure(volumeIds: readonly string[]): Promise<BrowseStructure> {
  if (volumeIds.length === 0) return {}

  const generated =
    volumeIds.length === 1
      ? await fetchBookStructure(volumeIds[0])
      : await fetchMultiVolumeStructure([...volumeIds])

  if (generated && Object.keys(generated).length > 0) {
    // Per-volume structures are small and cached (prefetchAllStructures).
    return resolve(generated, (volumeId) => fetchBookStructure(volumeId))
  }

  const perVolume = await Promise.all(
    volumeIds.map(
      async (volumeId) => [volumeId, await thaqalaynApi.getBookHadiths(volumeId)] as const,
    ),
  )
  const merged = buildStructureFromHadiths(perVolume.flatMap(([, hadiths]) => hadiths))
  const volumeStructures = new Map(
    perVolume.map(([volumeId, hadiths]) => [volumeId, buildStructureFromHadiths(hadiths)]),
  )
  return toBrowseStructure(merged, volumeStructures)
}

export const countChapters = (category: BrowseCategory) => Object.keys(category.chapters).length
