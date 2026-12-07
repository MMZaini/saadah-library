'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { bookApi, Hadith } from '@/lib/api'
import { getBookConfig, getBookIdFromUrlSlug } from '@/lib/books-config'
import { withBasePath } from '@/lib/assets'
import { removeHarakat } from '@/lib/utils'
import { recordChapterVisit } from '@/lib/reading-history'
import { useIncrementalList } from '@/lib/use-incremental-list'
import HadithCard from '@/components/HadithCard'
import ScrollToTopButton from '@/components/ScrollToTopButton'
import GradingFilter, { classifyHadith } from '@/components/GradingFilter'
import ChapterNavigation from '@/components/ChapterNavigation'
import { useChapter } from '@/lib/chapter-context'
import { useChapterNavigation } from '@/lib/use-chapter-navigation'
import { usePageSearch } from '@/lib/search-context'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ArrowLeft, Loader2 } from 'lucide-react'

function resolveVolumeBookId(bookId: string, volumeParam: string): string {
  const config = getBookConfig(bookId)
  if (!config?.hasMultipleVolumes || !config.volumes?.length) return bookId

  const byExact = config.volumes.find((volumeId) => volumeId === volumeParam)
  if (byExact) return byExact

  const volumeNumber = Number(volumeParam)
  if (Number.isFinite(volumeNumber)) {
    const byNumber = config.volumes.find((volumeId) =>
      volumeId.includes(`-Volume-${volumeNumber}-`),
    )
    if (byNumber) return byNumber
  }

  return config.volumes[0]
}

export default function GenericVolumeChapterPage() {
  const router = useRouter()
  const params = useParams()
  const { setChapterInfo } = useChapter()

  const bookSlug = params.bookSlug as string
  const baseBookId = getBookIdFromUrlSlug(bookSlug)
  const volumeParam = params.volumeId as string
  const volumeBookId = resolveVolumeBookId(baseBookId, volumeParam)
  const categoryId = params.categoryId as string
  const chapterInCategoryId = parseInt(params.chapterInCategoryId as string)

  const [hadiths, setHadiths] = useState<Hadith[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [gradingFilter, setGradingFilter] = useState<Set<'sahih' | 'hasan' | 'daif' | 'other'>>(
    new Set(),
  )

  const { query: searchQuery } = usePageSearch({
    placeholder: 'Search this chapter…',
    resetKey: `${bookSlug}/${volumeParam}/${categoryId}/${chapterInCategoryId}`,
  })
  const [chapterInfo, setLocalChapterInfo] = useState<{
    category: string
    chapter: string
    hadithCount: number
    volume: number
  } | null>(null)

  const chapterNav = useChapterNavigation(volumeBookId, categoryId, chapterInCategoryId)

  useEffect(() => {
    const loadChapter = async () => {
      setLoading(true)
      setError(null)

      try {
        const allHadiths = await bookApi.getBookHadiths(volumeBookId)
        const chapterHadiths = allHadiths.filter(
          (hadith) =>
            hadith.categoryId === categoryId && hadith.chapterInCategoryId === chapterInCategoryId,
        )

        if (chapterHadiths.length === 0) {
          setError('No hadiths found for this chapter')
          return
        }

        chapterHadiths.sort((a, b) => a.id - b.id)
        const first = chapterHadiths[0]
        const info = {
          category: first.category || 'Unknown',
          chapter: first.chapter || 'Unknown',
          hadithCount: chapterHadiths.length,
          volume: first.volume || Number(volumeParam) || 0,
        }

        setHadiths(chapterHadiths)
        setGradingFilter(new Set())
        setLocalChapterInfo(info)
        setChapterInfo({
          volumeId: info.volume,
          category: info.category,
          chapter: info.chapter,
          hadithCount: info.hadithCount,
          categoryId: first.categoryId,
          chapterInCategoryId: first.chapterInCategoryId,
        })
        recordChapterVisit({
          path: `/${bookSlug}/volume/${volumeParam}/chapter/${categoryId}/${chapterInCategoryId}`,
          bookTitle: getBookConfig(baseBookId)?.englishName || first.book || baseBookId,
          chapter: info.chapter,
        })
      } catch {
        setError('Failed to load chapter content')
      } finally {
        setLoading(false)
      }
    }

    if (volumeBookId && categoryId && !Number.isNaN(chapterInCategoryId)) loadChapter()

    return () => setChapterInfo(null)
  }, [
    volumeBookId,
    volumeParam,
    baseBookId,
    bookSlug,
    categoryId,
    chapterInCategoryId,
    setChapterInfo,
  ])

  // Numbers stay the hadith's place in the whole chapter, even while the list
  // is narrowed by the grading filter or the search field.
  const chapterPositions = useMemo(
    () => new Map(hadiths.map((hadith, index) => [hadith, index + 1])),
    [hadiths],
  )

  const filteredHadiths = useMemo(() => {
    let result = hadiths
    if (gradingFilter.size > 0) {
      result = result.filter((hadith) => {
        const category = classifyHadith(hadith)
        return (
          category === 'all' || gradingFilter.has(category as 'sahih' | 'hasan' | 'daif' | 'other')
        )
      })
    }

    const q = searchQuery.trim().toLowerCase()
    if (!q) return result

    const qNoHarakat = removeHarakat(q)
    return result.filter((hadith) => {
      const english = (hadith.englishText || hadith.thaqalaynMatn || '').toLowerCase()
      const arabic = hadith.arabicText || ''
      const arabicNorm = removeHarakat(arabic).toLowerCase()
      return (
        english.includes(q) || arabic.toLowerCase().includes(q) || arabicNorm.includes(qNoHarakat)
      )
    })
  }, [hadiths, gradingFilter, searchQuery])

  // Long chapters render incrementally — mounting hundreds of cards at once
  // makes the initial paint and every reflow expensive.
  const { visibleItems, hasMore, remainingCount, sentinelRef, showAll } =
    useIncrementalList(filteredHadiths)

  const displayBookTitle = getBookConfig(baseBookId)?.englishName || bookSlug?.replace(/-/g, ' ')

  if (loading) {
    return (
      <div>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-foreground-muted" />
          <span className="ml-3 text-sm text-foreground-muted">Loading chapter...</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div>
        <div className="hadith-reading-container mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="hadith-reading-container mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {chapterInfo && (
          <div className="mb-6 rounded-lg border border-border bg-surface-1 p-5">
            <h2 className="text-xl font-bold text-foreground">{chapterInfo.chapter}</h2>
            {chapterInfo.category !== chapterInfo.chapter && (
              <p className="mt-1 text-sm text-foreground-muted">Category: {chapterInfo.category}</p>
            )}
            <div className="mt-2 flex gap-1.5">
              <Badge variant="secondary">Volume {chapterInfo.volume}</Badge>
              <Badge variant="secondary">{chapterInfo.hadithCount} Hadiths</Badge>
            </div>
          </div>
        )}

        {hadiths.length > 0 && (
          <div className="mb-5 space-y-3">
            <GradingFilter hadiths={hadiths} selected={gradingFilter} onChange={setGradingFilter} />
            {searchQuery.trim() && (
              <p className="text-xs text-foreground-muted">
                <span className="font-medium text-accent">{filteredHadiths.length}</span> of{' '}
                {hadiths.length} match &ldquo;{searchQuery}&rdquo;
              </p>
            )}
          </div>
        )}

        <div className="space-y-5">
          {visibleItems.map((hadith) => (
            <HadithCard
              key={hadith._id || hadith.id}
              hadith={hadith}
              position={chapterPositions.get(hadith)}
              positionLabel={`Hadith ${chapterPositions.get(hadith)} in this chapter`}
              highlightQuery={searchQuery}
            />
          ))}
        </div>

        {hasMore && (
          <div ref={sentinelRef} className="flex justify-center py-6">
            <Button variant="outline" size="sm" onClick={showAll}>
              Show all ({remainingCount} more)
            </Button>
          </div>
        )}

        <div className="mt-10 space-y-6 border-t border-border pt-6">
          <ChapterNavigation
            prev={chapterNav.prev}
            next={chapterNav.next}
            buildHref={(catId, chId) =>
              `/${bookSlug}/volume/${volumeParam}/chapter/${catId}/${chId}`
            }
          />
          <Button variant="outline" onClick={() => router.push(withBasePath(`/${bookSlug}`))}>
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to {displayBookTitle}
          </Button>
        </div>
      </div>
      <ScrollToTopButton />
    </div>
  )
}
