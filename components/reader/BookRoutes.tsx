'use client'

// URL → reader wiring for the chapter and hadith routes. Every book (Al-Kāfi
// included, via `bookSlug="al-kafi"`) goes through these, so the routes can't
// drift apart again.

import { useParams } from 'next/navigation'
import {
  parseCategoryId,
  parseChapterId,
  parsePositiveId,
  resolveBookRoute,
  resolveVolumeBookId,
  volumeNumberOf,
  type BookRoute,
} from '@/lib/reader-params'
import ChapterReader from '@/components/reader/ChapterReader'
import HadithReader from '@/components/reader/HadithReader'

const LIBRARY = { title: 'the library', path: '/' }

function useBookRoute(bookSlug?: string) {
  const params = useParams()
  return { params, book: resolveBookRoute(bookSlug ?? params.bookSlug) }
}

/** The canonical `/volume/<n>` segment for a resolved volume. */
function volumePathFor(book: BookRoute, volumeBookId: string, volumeParam: unknown) {
  return `${book.path}/volume/${volumeNumberOf(volumeBookId) ?? String(volumeParam)}`
}

/** `/<book>/volume/<n>/chapter/<category>/<chapter>` */
export function VolumeChapterRoute({ bookSlug }: { bookSlug?: string }) {
  const { params, book } = useBookRoute(bookSlug)
  const volumeBookId = book ? resolveVolumeBookId(book.bookId, params.volumeId) : null

  return (
    <ChapterReader
      volumeBookId={volumeBookId}
      categoryId={parseCategoryId(params.categoryId)}
      chapterInCategoryId={parseChapterId(params.chapterInCategoryId)}
      bookTitle={book?.title ?? LIBRARY.title}
      bookPath={book?.path ?? LIBRARY.path}
      chapterBasePath={
        book && volumeBookId ? `${volumePathFor(book, volumeBookId, params.volumeId)}/chapter` : ''
      }
    />
  )
}

/**
 * `/<book>/chapter/<category>/<chapter>` — single-volume books. A multi-volume
 * book's bare slug points at one volume, so an old volume-less link still
 * reads that volume (and links onward through the volume route).
 */
export function ChapterRoute() {
  const { params, book } = useBookRoute()
  const multiVolume = Boolean(book?.config.hasMultipleVolumes)
  const volumeBookId = !book
    ? null
    : multiVolume
      ? (book.config.volumes?.find((volumeId) => volumeId === book.bookId) ?? null)
      : book.config.bookId

  return (
    <ChapterReader
      volumeBookId={volumeBookId}
      categoryId={parseCategoryId(params.categoryId)}
      chapterInCategoryId={parseChapterId(params.chapterInCategoryId)}
      bookTitle={book?.title ?? LIBRARY.title}
      bookPath={book?.path ?? LIBRARY.path}
      chapterBasePath={
        !book || !volumeBookId
          ? ''
          : multiVolume
            ? `${volumePathFor(book, volumeBookId, '')}/chapter`
            : `${book.path}/chapter`
      }
    />
  )
}

/** `/<book>/volume/<n>/hadith/<id>` — the canonical hadith URL for multi-volume books. */
export function VolumeHadithRoute({ bookSlug }: { bookSlug?: string }) {
  const { params, book } = useBookRoute(bookSlug)
  const volumeBookId = book ? resolveVolumeBookId(book.bookId, params.volumeId) : null

  return (
    <HadithReader
      volumeIds={volumeBookId ? [volumeBookId] : null}
      hadithId={parsePositiveId(params.hadithId)}
      bookTitle={book?.title ?? LIBRARY.title}
      bookPath={book?.path ?? LIBRARY.path}
    />
  )
}

/**
 * `/<book>/hadith/<id>` — single-volume books, and older multi-volume links
 * without a volume, which resolve to the lowest volume holding the id.
 */
export function HadithRoute({ bookSlug }: { bookSlug?: string }) {
  const { params, book } = useBookRoute(bookSlug)
  const volumeIds = !book
    ? null
    : book.config.hasMultipleVolumes
      ? (book.config.volumes ?? null)
      : [book.config.bookId]

  return (
    <HadithReader
      volumeIds={volumeIds}
      hadithId={parsePositiveId(params.hadithId)}
      bookTitle={book?.title ?? LIBRARY.title}
      bookPath={book?.path ?? LIBRARY.path}
    />
  )
}
