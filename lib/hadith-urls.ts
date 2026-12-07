// Library-relative (un-basePath-ed) URLs for a hadith and its chapter.
// Extracted from HadithCard so other surfaces (random hadith, share links)
// build identical routes. Callers must wrap with withBasePath for next/link,
// raw anchors and router.push alike: /read is a middleware rewrite, not a
// Next basePath, so nothing adds it automatically.

import { Hadith } from './api'
import { getBookConfig, getBookUrlSlug } from './books-config'

function bookRoute(hadith: Hadith): { slug: string; multiVolume: boolean } {
  const bookId = hadith.bookId || ''
  const config = getBookConfig(bookId)
  if (config) {
    return { slug: getBookUrlSlug(config.bookId), multiVolume: config.hasMultipleVolumes }
  }
  // Unknown book: link by its own id. No id at all only happens for very old
  // bookmarks, which were all Al-Kāfi.
  return bookId
    ? { slug: getBookUrlSlug(bookId), multiVolume: false }
    : { slug: 'al-kafi', multiVolume: true }
}

export function getHadithUrl(hadith: Hadith): string {
  const { slug, multiVolume } = bookRoute(hadith)
  // Multi-volume books: ids restart at 1 per volume, so the volume must be in
  // the URL or the link is ambiguous.
  return multiVolume && hadith.volume
    ? `/${slug}/volume/${hadith.volume}/hadith/${hadith.id}`
    : `/${slug}/hadith/${hadith.id}`
}

export function getChapterUrl(hadith: Hadith): string {
  const { slug, multiVolume } = bookRoute(hadith)
  const chapter = `chapter/${hadith.categoryId}/${hadith.chapterInCategoryId}`
  return multiVolume ? `/${slug}/volume/${hadith.volume}/${chapter}` : `/${slug}/${chapter}`
}
