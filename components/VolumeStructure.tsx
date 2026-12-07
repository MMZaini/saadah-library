'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { alKafiApi, thaqalaynApi } from '@/lib/api'
import { fetchBookStructure, fetchMultiVolumeStructure } from '@/lib/book-structure'
import { useNavigation } from '@/lib/navigation-context'
import { withBasePath } from '@/lib/assets'
import { cn, pluralize } from '@/lib/utils'
import ChapterCard from '@/components/ChapterCard'
import { makeVolumeOptions, getVolumeLabelForValue, SelectedVolume } from '@/lib/volume-utils'

interface ChapterSummary {
  chapter: string
  chapterInCategoryId: number
  hadithCount: number
  bookId?: string
  volume?: number
}

interface CategorySummary {
  category: string
  categoryId: string
  chapters: Record<string, ChapterSummary>
  totalHadiths: number
}

interface VolumeSummary {
  [categoryKey: string]: CategorySummary
}

interface VolumeStructureProps {
  bookId: string
  bookName: string
  volumes: (string | number)[]
  baseRoute?: string // e.g., '/al-kafi' or '/uyun-akhbar-al-rida'
  className?: string
  selectedVolume?: SelectedVolume
  onSelectedVolumeChange?: (volume: SelectedVolume) => void
}

const GENERIC_CATEGORY_NAMES = new Set(['content', 'uncategorized', 'no category'])

function normalizeCategoryName(value: string) {
  return value.toLowerCase().trim().replace(/\s+/g, ' ')
}

function isGenericCategory(categoryKey: string, category: CategorySummary) {
  return (
    GENERIC_CATEGORY_NAMES.has(normalizeCategoryName(categoryKey)) ||
    GENERIC_CATEGORY_NAMES.has(normalizeCategoryName(category.category))
  )
}

export default function VolumeStructure({
  bookId,
  bookName,
  volumes,
  baseRoute,
  className,
  selectedVolume: selectedVolumeProp,
  onSelectedVolumeChange,
}: VolumeStructureProps) {
  const router = useRouter()
  const navigation = useNavigation()

  const [internalSelectedVolume, setInternalSelectedVolume] = useState<SelectedVolume>(() => {
    if (!volumes || volumes.length === 0) return 'all'
    return volumes[0]
  })
  const selectedVolume = selectedVolumeProp ?? internalSelectedVolume
  const [volumeSummary, setVolumeSummary] = useState<VolumeSummary>({})
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const volumeOptions = makeVolumeOptions(volumes)
  const categoryEntries = useMemo(() => Object.entries(volumeSummary), [volumeSummary])
  const singleGenericCategoryEntry =
    categoryEntries.length === 1 && isGenericCategory(categoryEntries[0][0], categoryEntries[0][1])
      ? categoryEntries[0]
      : null
  const showDirectChapterGrid = Boolean(singleGenericCategoryEntry)
  const hasStructure = categoryEntries.length > 0
  const totalHadithsCount = useMemo(
    () => categoryEntries.reduce((total, [, category]) => total + category.totalHadiths, 0),
    [categoryEntries],
  )
  const totalChapterCount = useMemo(
    () =>
      categoryEntries.reduce(
        (total, [, category]) => total + Object.keys(category.chapters).length,
        0,
      ),
    [categoryEntries],
  )

  // Load volume summary (categories and chapter counts)
  useEffect(() => {
    // Ignore a response that arrives after the selection has changed again.
    let cancelled = false
    const loadVolumeSummary = async () => {
      setLoading(true)
      setError(null)
      setExpandedCategories(new Set())

      try {
        // Determine which book IDs to fetch structure for
        let targetBookIds: string[]
        if (selectedVolume === 'all') {
          if (bookId.includes('Al-Kafi')) {
            targetBookIds = volumes.map((vol) => `Al-Kafi-Volume-${vol}-Kulayni`)
          } else {
            targetBookIds = (volumes || []).map(String)
          }
        } else {
          if (bookId.includes('Al-Kafi')) {
            targetBookIds = [`Al-Kafi-Volume-${selectedVolume}-Kulayni`]
          } else {
            targetBookIds = [String(selectedVolume)]
          }
        }

        // Try the lightweight structure API first
        let summary: VolumeSummary | null = null
        if (targetBookIds.length === 1) {
          summary = (await fetchBookStructure(targetBookIds[0])) as VolumeSummary | null
        } else {
          summary = (await fetchMultiVolumeStructure(targetBookIds)) as VolumeSummary | null
        }

        // Fallback: download full hadiths and build summary client-side
        if (!summary || Object.keys(summary).length === 0) {
          let hadiths
          if (selectedVolume === 'all') {
            if (bookId.includes('Al-Kafi')) {
              const allVolumeHadiths = await Promise.all(
                volumes.map((vol) => alKafiApi.getVolumeHadiths(Number(vol))),
              )
              hadiths = allVolumeHadiths.flat()
            } else {
              const allVolumeHadiths = await Promise.all(
                (volumes || []).map((vol) => thaqalaynApi.getBookHadiths(String(vol))),
              )
              hadiths = allVolumeHadiths.flat()
            }
          } else {
            if (bookId.includes('Al-Kafi')) {
              hadiths = await alKafiApi.getVolumeHadiths(Number(selectedVolume))
            } else {
              hadiths = await thaqalaynApi.getBookHadiths(String(selectedVolume))
            }
          }

          if (cancelled) return
          if (!hadiths || hadiths.length === 0) {
            setError('No hadiths found for this selection')
            return
          }

          summary = {}
          hadiths.forEach((hadith) => {
            const categoryKey = hadith.category || 'Uncategorized'
            const chapterKey = hadith.chapter || 'No Chapter'
            if (!summary![categoryKey]) {
              summary![categoryKey] = {
                category: categoryKey,
                categoryId: hadith.categoryId || '',
                chapters: {},
                totalHadiths: 0,
              }
            }
            if (!summary![categoryKey].chapters[chapterKey]) {
              summary![categoryKey].chapters[chapterKey] = {
                chapter: chapterKey,
                chapterInCategoryId: hadith.chapterInCategoryId || 0,
                hadithCount: 0,
              }
            }
            summary![categoryKey].chapters[chapterKey].hadithCount++
            summary![categoryKey].totalHadiths++
          })

          // Sort chapters within each category
          Object.values(summary).forEach((category) => {
            const sortedChapters: Record<string, ChapterSummary> = {}
            Object.entries(category.chapters)
              .sort(([, a], [, b]) => a.chapterInCategoryId - b.chapterInCategoryId)
              .forEach(([k, v]) => {
                sortedChapters[k] = v
              })
            category.chapters = sortedChapters
          })
        }

        // Sort categories to ensure Introduction comes before Content
        const sortedSummary: VolumeSummary = {}
        const categoryEntries = Object.entries(summary)

        const sortCategories = (
          [keyA]: [string, CategorySummary],
          [keyB]: [string, CategorySummary],
        ) => {
          const normalizeKey = (key: string) => key.toLowerCase().trim()
          const normalizedA = normalizeKey(keyA)
          const normalizedB = normalizeKey(keyB)
          if (normalizedA.includes('introduction') && !normalizedB.includes('introduction'))
            return -1
          if (!normalizedA.includes('introduction') && normalizedB.includes('introduction'))
            return 1
          if (
            normalizedA.includes('content') &&
            !normalizedB.includes('content') &&
            !normalizedB.includes('introduction')
          )
            return -1
          if (
            !normalizedA.includes('content') &&
            normalizedB.includes('content') &&
            !normalizedA.includes('introduction')
          )
            return 1
          return normalizedA.localeCompare(normalizedB)
        }

        categoryEntries.sort(sortCategories).forEach(([key, value]) => {
          sortedSummary[key] = value
        })

        if (cancelled) return
        setVolumeSummary(sortedSummary)
      } catch (err) {
        if (cancelled) return
        console.warn('Failed to load volume structure:', err)
        setError('Failed to load structure for selected volume(s)')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadVolumeSummary()
    return () => {
      cancelled = true
    }
  }, [selectedVolume, bookId, volumes])

  const toggleCategory = (categoryKey: string) => {
    const newExpanded = new Set(expandedCategories)
    if (newExpanded.has(categoryKey)) {
      newExpanded.delete(categoryKey)
    } else {
      newExpanded.add(categoryKey)
    }
    setExpandedCategories(newExpanded)
  }

  const buildChapterHref = (
    categoryId: string,
    chapterInCategoryId: number,
    sourceBookId?: string,
    sourceVolume?: number,
  ): string => {
    if (!baseRoute) return ''

    // Resolve the chapter's source volume for the URL based on book type.
    let volumeForUrl: string | number
    if (sourceVolume) {
      volumeForUrl = sourceVolume
    } else if (selectedVolume === 'all') {
      const sourceId = sourceBookId || (volumes && volumes.length ? String(volumes[0]) : '1')
      const m = sourceId.match(/-Volume-(\d+)-/)
      volumeForUrl = m ? Number(m[1]) : sourceId
    } else {
      const asStr = String(selectedVolume)
      const m = asStr.match(/-Volume-(\d+)-/)
      if (m) volumeForUrl = Number(m[1])
      else if (!isNaN(Number(asStr))) volumeForUrl = Number(asStr)
      else volumeForUrl = selectedVolume
    }

    if (bookId.includes('Al_Kafi') || bookId.includes('Al-Kafi') || volumes.length > 1) {
      return `${baseRoute}/volume/${volumeForUrl}/chapter/${categoryId}/${chapterInCategoryId}`
    }
    return `${baseRoute}/chapter/${categoryId}/${chapterInCategoryId}`
  }

  // Resolve the runtime volume id a chapter card should warm on hover intent.
  // Mirrors buildChapterHref's volume resolution but yields the dataset bookId
  // (the artifact the chapter page fetches), not a URL segment. Best-effort:
  // returns null when the volume can't be determined, in which case we skip
  // prefetching entirely.
  const getChapterVolumeBookId = (chapter: ChapterSummary): string | null => {
    if (chapter.bookId) return chapter.bookId
    if (selectedVolume === 'all') return null
    const selected = String(selectedVolume)
    if (bookId.includes('Al-Kafi')) {
      const volumeNumber = Number(selected)
      return Number.isFinite(volumeNumber) ? `Al-Kafi-Volume-${volumeNumber}-Kulayni` : null
    }
    // Generic multi/single-volume books: selectedVolume already is the runtime id.
    return selected
  }

  const prefetchChapterVolume = (chapter: ChapterSummary) => {
    const volumeBookId = getChapterVolumeBookId(chapter)
    if (volumeBookId) thaqalaynApi.prefetchVolume(volumeBookId)
  }

  const handleChapterClick = (
    categoryId: string,
    chapterInCategoryId: number,
    sourceBookId?: string,
    sourceVolume?: number,
  ) => {
    // Save current scroll position before navigation
    navigation.saveScrollPosition(window.scrollY)
    const href = buildChapterHref(categoryId, chapterInCategoryId, sourceBookId, sourceVolume)
    if (href) router.push(withBasePath(href))
  }

  const handleVolumeSelect = (rawValue: string | number) => {
    const raw = String(rawValue)
    const value = raw === 'all' ? 'all' : isNaN(Number(raw)) ? raw : Number(raw)
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(value)
    onSelectedVolumeChange?.(value)
  }

  const renderChapterCard = (
    category: CategorySummary,
    chapterKey: string,
    chapter: ChapterSummary,
  ) => {
    const chapterHref = buildChapterHref(
      category.categoryId,
      chapter.chapterInCategoryId,
      chapter.bookId,
      chapter.volume,
    )
    return (
      <ChapterCard
        key={chapterKey}
        href={chapterHref ? withBasePath(chapterHref) : undefined}
        number={chapter.chapterInCategoryId}
        title={chapter.chapter}
        hadithCount={chapter.hadithCount}
        onNavigate={() =>
          handleChapterClick(
            category.categoryId,
            chapter.chapterInCategoryId,
            chapter.bookId,
            chapter.volume,
          )
        }
        onPrefetch={() => prefetchChapterVolume(chapter)}
      />
    )
  }

  const renderChapterGrid = (category: CategorySummary) => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {Object.entries(category.chapters).map(([chapterKey, chapter]) =>
        renderChapterCard(category, chapterKey, chapter),
      )}
    </div>
  )

  return (
    <div className={cn('space-y-6', className)}>
      {/* Volume Selection */}
      <div className="rounded-xl border border-border bg-surface-1 p-6">
        <div className="mb-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-2">
              <svg
                className="h-5 w-5 text-foreground-muted"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                />
              </svg>
            </div>
            <div>
              <h3 className="text-primary mb-1 text-lg font-bold">
                {showDirectChapterGrid ? `${bookName} Chapters` : `${bookName} Volume Explorer`}
              </h3>
              <p className="text-secondary text-sm">
                {showDirectChapterGrid
                  ? 'This section has no separate book headings, so chapters are shown directly.'
                  : `${bookName} consists of ${volumes.length} volume${volumes.length === 1 ? '' : 's'}. Browse volumes individually or view the complete collection structure`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {volumes.length > 1 ? (
              <div className="relative">
                <select
                  value={selectedVolume}
                  onChange={(e) => handleVolumeSelect(e.target.value)}
                  disabled={loading}
                  className={cn(
                    'border-theme bg-card appearance-none border',
                    'text-primary rounded-xl px-4 py-3 pr-12 text-lg font-semibold',
                    'hover:shadow-medium shadow-soft transition-all duration-200',
                    'focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-600/20',
                    'min-w-[200px] max-w-[300px] cursor-pointer hover:border-zinc-600/50',
                    loading && 'cursor-not-allowed opacity-50',
                  )}
                >
                  {volumeOptions.map((option) => (
                    <option key={String(option.value)} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {/* Custom dropdown arrow */}
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg
                    className="text-secondary h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </div>
              </div>
            ) : (
              <div className="text-sm font-semibold">
                {getVolumeLabelForValue(volumes, volumeOptions[0]?.value)}
              </div>
            )}
          </div>
        </div>

        {totalHadithsCount > 0 && (
          <div>
            <div
              className={cn(
                'border-theme flex flex-wrap items-center gap-4 border-t pt-4 transition-opacity',
                loading && 'opacity-60',
              )}
            >
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-accent"></div>
                <span className="text-primary text-sm font-semibold">
                  {pluralize(totalHadithsCount, 'hadith')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="text-primary text-sm font-semibold">
                  {showDirectChapterGrid
                    ? pluralize(totalChapterCount, 'chapter')
                    : pluralize(categoryEntries.length, 'category', 'categories')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="text-primary text-sm font-semibold">
                  {selectedVolume === 'all'
                    ? bookId.includes('Al-Kafi')
                      ? 'All Al-Kāfi Volumes'
                      : `All Volumes`
                    : getVolumeLabelForValue(volumes, selectedVolume)}
                </span>
              </div>
            </div>

            <p className="text-secondary mt-4 text-sm">
              {showDirectChapterGrid
                ? 'Browse chapters directly. Click any chapter to read all hadiths in that chapter.'
                : 'Browse the complete structure of the selected book. Click on categories to expand them and view chapters. Click on any chapter to read all hadiths in that chapter.'}
            </p>
          </div>
        )}
      </div>

      {/* Loading State — only before there's anything to show; reloads keep the
          previous structure on screen (dimmed) so the page doesn't collapse. */}
      {loading && !hasStructure && (
        <div className="border-theme bg-card shadow-soft rounded-xl border p-12">
          <div className="flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-zinc-400"></div>
            <span className="text-secondary ml-3">Loading book structure...</span>
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="shadow-soft rounded-xl border border-destructive/30 bg-destructive/10 p-6">
          <p className="text-destructive">{error}</p>
        </div>
      )}

      {!error && hasStructure && (
        <div
          aria-busy={loading}
          className={cn('transition-opacity', loading && 'pointer-events-none opacity-60')}
        >
          {/* Direct chapters for structures whose only top-level category is a generic wrapper. */}
          {showDirectChapterGrid && singleGenericCategoryEntry && (
            <div className="border-theme bg-card shadow-soft rounded-2xl border">
              <div className="flex flex-col gap-3 border-b border-border px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-primary text-lg font-bold">Chapters</h3>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-primary text-sm font-semibold">
                    {pluralize(singleGenericCategoryEntry[1].totalHadiths, 'hadith')}
                  </div>
                  <div className="text-secondary text-xs">
                    {pluralize(
                      Object.keys(singleGenericCategoryEntry[1].chapters).length,
                      'chapter',
                    )}
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-6">{renderChapterGrid(singleGenericCategoryEntry[1])}</div>
            </div>
          )}

          {/* Categories and Chapters */}
          {!showDirectChapterGrid && (
            <div className="space-y-6">
              {Object.entries(volumeSummary).map(([categoryKey, category]) => (
                <div
                  key={categoryKey}
                  className="border-theme hover:shadow-medium bg-card shadow-soft rounded-2xl border transition-shadow duration-200"
                >
                  {/* Category Header */}
                  <button
                    type="button"
                    onClick={() => toggleCategory(categoryKey)}
                    aria-expanded={expandedCategories.has(categoryKey)}
                    className={cn(
                      'hover:bg-card-hover group flex w-full items-center justify-between px-6 py-5 transition-colors duration-200',
                      expandedCategories.has(categoryKey) ? 'rounded-t-2xl' : 'rounded-2xl',
                    )}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`transition-transform duration-200 ${expandedCategories.has(categoryKey) ? 'rotate-90' : 'rotate-0'}`}
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 transition-all duration-200 group-hover:bg-zinc-700">
                          <svg
                            className="h-4 w-4 text-zinc-400"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M9 5l7 7-7 7"
                            />
                          </svg>
                        </div>
                      </div>
                      <h3 className="text-primary text-left text-lg font-bold transition-colors group-hover:text-foreground">
                        {category.category}
                      </h3>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-primary text-sm font-semibold">
                          {pluralize(category.totalHadiths, 'hadith')}
                        </div>
                        <div className="text-secondary text-xs">
                          {pluralize(Object.keys(category.chapters).length, 'chapter')}
                        </div>
                      </div>
                      <div className="h-12 w-1 rounded-full bg-zinc-700"></div>
                    </div>
                  </button>

                  {/* Chapters */}
                  {expandedCategories.has(categoryKey) && (
                    <div className="border-theme rounded-b-2xl border-t p-4 duration-300 animate-in slide-in-from-top-2 sm:p-6">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                        {Object.entries(category.chapters).map(([chapterKey, chapter]) =>
                          renderChapterCard(category, chapterKey, chapter),
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && Object.keys(volumeSummary).length === 0 && (
        <div className="border-theme bg-card shadow-soft rounded-2xl border p-12 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-800">
            <svg
              className="h-8 w-8 text-zinc-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
              />
            </svg>
          </div>
          <h3 className="text-primary mb-2 text-lg font-semibold">No chapters found</h3>
          <p className="text-secondary">This selection doesn&apos;t contain any chapters.</p>
        </div>
      )}
    </div>
  )
}
