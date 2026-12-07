'use client'

import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { thaqalaynApi } from '@/lib/api'
import {
  countChapters,
  initialExpandedCategories,
  isGenericCategory,
  loadBrowseStructure,
  type BrowseChapter,
  type BrowseStructure,
} from '@/lib/browse-structure'
import { useNavigation } from '@/lib/navigation-context'
import { useIncrementalList } from '@/lib/use-incremental-list'
import { readExpandedCategories, saveExpandedCategories } from '@/lib/use-book-browse-state'
import { withBasePath } from '@/lib/assets'
import { cn, pluralize } from '@/lib/utils'
import ChapterCard from '@/components/ChapterCard'
import { Button } from '@/components/ui/button'
import {
  makeVolumeOptions,
  getVolumeLabelForValue,
  parseVolumeValue,
  type SelectedVolume,
} from '@/lib/volume-utils'

interface VolumeStructureProps {
  bookId: string
  bookName: string
  /**
   * Volume ids, or — for Al-Kāfi (`bookId` containing "Al-Kafi") — volume
   * numbers. Must be referentially stable: it's an effect dependency.
   */
  volumes: readonly (string | number)[]
  baseRoute?: string // e.g., '/al-kafi' or '/uyun-akhbar-al-rida'
  className?: string
  selectedVolume?: SelectedVolume
  onSelectedVolumeChange?: (volume: SelectedVolume) => void
  /** Storage key (see use-book-browse-state) to remember open categories under. */
  persistKey?: string
  /**
   * The page will restore a saved scroll position after `onReady`: render the
   * restored grids in full (not incrementally) so that position exists.
   */
  restoringScroll?: boolean
  /** Called once, after the first structure (or error) has rendered. */
  onReady?: () => void
}

type ChapterEntry = [chapterKey: string, chapter: BrowseChapter]

// Big categories (Al-Kāfi vol. 8 has 596 chapters in one) render in batches.
const CHAPTER_BATCH = 60

const sameVolume = (a: SelectedVolume, b: SelectedVolume) => String(a) === String(b)

function ChapterGrid({
  entries,
  renderAll,
  renderCard,
}: {
  entries: ChapterEntry[]
  renderAll: boolean
  renderCard: (entry: ChapterEntry) => ReactNode
}) {
  // Decided once per grid: only grids on screen while a scroll position is
  // being restored render in full.
  const [eager] = useState(renderAll)
  const { visibleItems, hasMore, remainingCount, sentinelRef, showAll } = useIncrementalList(
    entries,
    CHAPTER_BATCH,
  )
  const items = eager ? entries : visibleItems

  return (
    <>
      {/* A column is added only once each card stays roughly 320px+ wide, so
          titles don't collapse into narrow, clamped stacks. */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
        {items.map(renderCard)}
      </div>
      {!eager && hasMore && (
        <div ref={sentinelRef} className="flex justify-center pt-6">
          <Button variant="outline" size="sm" onClick={showAll}>
            Show all ({remainingCount} more)
          </Button>
        </div>
      )}
    </>
  )
}

const BookIcon = ({ className }: { className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
    />
  </svg>
)

export default function VolumeStructure({
  bookId,
  bookName,
  volumes,
  baseRoute,
  className,
  selectedVolume: selectedVolumeProp,
  onSelectedVolumeChange,
  persistKey,
  restoringScroll = false,
  onReady,
}: VolumeStructureProps) {
  const router = useRouter()
  const navigation = useNavigation()

  const [internalSelectedVolume, setInternalSelectedVolume] = useState<SelectedVolume>(() => {
    if (!volumes || volumes.length === 0) return 'all'
    return volumes[0]
  })
  const selectedVolume = selectedVolumeProp ?? internalSelectedVolume
  const [volumeSummary, setVolumeSummary] = useState<BrowseStructure>({})
  const [expandedCategories, setExpandedCategoriesState] = useState<Set<string>>(new Set())
  // Mirror, so two toggles before a re-render don't compute from a stale set.
  const expandedRef = useRef(expandedCategories)
  const setExpandedCategories = useCallback((next: Set<string>) => {
    expandedRef.current = next
    setExpandedCategoriesState(next)
  }, [])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Open categories saved for this book, applied once the first load lands.
  // `undefined` = not read yet (so a re-run of the effect can tell a real
  // selection change from React's development double-invoke).
  const pendingExpandedRef = useRef<{ volume: SelectedVolume; keys: string[] } | null | undefined>(
    undefined,
  )
  const readyRef = useRef(false)

  const isAlKafi = bookId.includes('Al-Kafi')
  const volumeOptions = makeVolumeOptions(volumes)
  const categoryEntries = useMemo(() => Object.entries(volumeSummary), [volumeSummary])
  // Stable per-category arrays: the incremental list resets when its items'
  // identity changes.
  const chapterEntries = useMemo(
    () =>
      new Map(categoryEntries.map(([key, category]) => [key, Object.entries(category.chapters)])),
    [categoryEntries],
  )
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
    () => categoryEntries.reduce((total, [, category]) => total + countChapters(category), 0),
    [categoryEntries],
  )

  // Load volume summary (categories and chapter counts)
  useEffect(() => {
    // Al-Kāfi's volumes are numbers; every other book lists runtime volume ids.
    const volumeIdFor = (volume: string | number) =>
      typeof volume === 'number' || /^\d+$/.test(volume)
        ? `Al-Kafi-Volume-${volume}-Kulayni`
        : volume
    const targetBookIds =
      selectedVolume === 'all' ? volumes.map(volumeIdFor) : [volumeIdFor(selectedVolume)]

    // On a later selection change the old structure stays on screen (dimmed)
    // with its open categories until the load replaces both together; closing
    // them first would flash a book that opens by default shut and open again.
    if (pendingExpandedRef.current === undefined) {
      const keys = persistKey ? readExpandedCategories(persistKey, selectedVolume) : null
      pendingExpandedRef.current = keys ? { volume: selectedVolume, keys } : null
    }

    // Ignore a response that arrives after the selection has changed again.
    let cancelled = false
    setLoading(true)
    setError(null)

    loadBrowseStructure(targetBookIds)
      .then((structure) => {
        if (cancelled) return
        const pending = pendingExpandedRef.current
        pendingExpandedRef.current = null
        // Set with the structure, so the first frame (and a restored scroll
        // position) already has its open grids.
        const restored = initialExpandedCategories(
          structure,
          pending && sameVolume(pending.volume, selectedVolume) ? pending.keys : null,
        )
        setVolumeSummary(structure)
        setExpandedCategories(new Set(restored))
        if (persistKey) saveExpandedCategories(persistKey, selectedVolume, restored)
      })
      .catch((err) => {
        if (cancelled) return
        console.warn('Failed to load volume structure:', err)
        setError('Failed to load structure for selected volume(s)')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [selectedVolume, bookId, volumes, persistKey, setExpandedCategories])

  useEffect(() => {
    if (loading || readyRef.current) return
    readyRef.current = true
    onReady?.()
  }, [loading, onReady])

  const toggleCategory = (categoryKey: string) => {
    const next = new Set(expandedRef.current)
    if (next.has(categoryKey)) next.delete(categoryKey)
    else next.add(categoryKey)
    setExpandedCategories(next)
    if (persistKey) saveExpandedCategories(persistKey, selectedVolume, [...next])
  }

  // URL segment of the volume a chapter belongs to.
  const volumeSegmentFor = (chapter: BrowseChapter): string | number => {
    if (chapter.volume) return chapter.volume
    const volume = selectedVolume === 'all' ? volumes[0] : selectedVolume
    if (typeof volume === 'number') return volume
    const volumeId = chapter.bookId ?? String(volume ?? '1')
    const match = volumeId.match(/-Volume-(\d+)-/)
    return match ? Number(match[1]) : volumeId
  }

  const buildChapterHref = (chapter: BrowseChapter): string => {
    if (!baseRoute) return ''
    const chapterPath = `chapter/${chapter.categoryId}/${chapter.chapterInCategoryId}`
    if (isAlKafi || volumes.length > 1) {
      return `${baseRoute}/volume/${volumeSegmentFor(chapter)}/${chapterPath}`
    }
    return `${baseRoute}/${chapterPath}`
  }

  // The runtime volume a chapter page will fetch: warmed when a card is
  // pressed. Best-effort — skipped when the volume can't be determined.
  const prefetchChapterVolume = (chapter: BrowseChapter) => {
    if (chapter.bookId) {
      thaqalaynApi.prefetchVolume(chapter.bookId)
      return
    }
    if (selectedVolume === 'all') return
    thaqalaynApi.prefetchVolume(
      typeof selectedVolume === 'number'
        ? `Al-Kafi-Volume-${selectedVolume}-Kulayni`
        : String(selectedVolume),
    )
  }

  const handleChapterClick = (chapter: BrowseChapter) => {
    // Save current scroll position before navigation
    navigation.saveScrollPosition(window.scrollY)
    const href = buildChapterHref(chapter)
    if (href) router.push(withBasePath(href))
  }

  const handleVolumeSelect = (raw: string) => {
    const value = parseVolumeValue(raw)
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(value)
    onSelectedVolumeChange?.(value)
  }

  const renderChapterCard = ([chapterKey, chapter]: ChapterEntry) => {
    const chapterHref = buildChapterHref(chapter)
    return (
      <ChapterCard
        key={chapterKey}
        href={chapterHref ? withBasePath(chapterHref) : undefined}
        number={chapter.chapterInCategoryId}
        title={chapter.chapter}
        hadithCount={chapter.hadithCount}
        onNavigate={() => handleChapterClick(chapter)}
        onPrefetch={() => prefetchChapterVolume(chapter)}
      />
    )
  }

  const isMultiVolume = volumes.length > 1
  const selectionLabel =
    selectedVolume === 'all' ? 'All Volumes' : getVolumeLabelForValue(volumes, selectedVolume)

  return (
    <div className={cn('space-y-6', className)}>
      {/* Volume Selection */}
      <div className="rounded-xl border border-border bg-surface-1 p-6">
        <div className="mb-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2">
              <BookIcon className="h-5 w-5 text-foreground-muted" />
            </div>
            <div>
              <h3 className="mb-1 text-lg font-bold text-foreground">
                {isMultiVolume ? `${bookName} Volume Explorer` : `${bookName} Chapters`}
              </h3>
              <p className="text-sm text-foreground-muted">
                {isMultiVolume
                  ? `${bookName} consists of ${volumes.length} volumes. Browse volumes individually or view the complete collection structure.`
                  : showDirectChapterGrid
                    ? 'This section has no separate book headings, so chapters are shown directly.'
                    : `Browse the categories of ${bookName} and their chapters.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {isMultiVolume ? (
              <div className="relative">
                <select
                  aria-label="Volume"
                  aria-busy={loading}
                  value={String(selectedVolume)}
                  onChange={(e) => handleVolumeSelect(e.target.value)}
                  className={cn(
                    'appearance-none border border-border bg-surface-1',
                    'rounded-xl px-4 py-3 pr-12 text-lg font-semibold text-foreground',
                    'hover:shadow-medium shadow-soft transition-all duration-200',
                    'focus:border-foreground-faint focus:outline-none focus:ring-2 focus:ring-foreground-faint/20',
                    'min-w-[200px] max-w-[300px] cursor-pointer hover:border-foreground-faint/50',
                  )}
                >
                  {volumeOptions.map((option) => (
                    <option key={String(option.value)} value={String(option.value)}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {/* Custom dropdown arrow */}
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg
                    className="h-5 w-5 text-foreground-muted"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden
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
              <div className="text-sm font-semibold text-foreground">
                {getVolumeLabelForValue(volumes, volumeOptions[0]?.value)}
              </div>
            )}
          </div>
        </div>

        {totalHadithsCount > 0 && (
          <div>
            <div
              className={cn(
                'flex flex-wrap items-center gap-4 border-t border-border pt-4 transition-opacity',
                loading && 'opacity-60',
              )}
            >
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-accent"></div>
                <span className="text-sm font-semibold text-foreground">
                  {pluralize(totalHadithsCount, 'hadith')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="text-sm font-semibold text-foreground">
                  {showDirectChapterGrid
                    ? pluralize(totalChapterCount, 'chapter')
                    : pluralize(categoryEntries.length, 'category', 'categories')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="text-sm font-semibold text-foreground">{selectionLabel}</span>
              </div>
            </div>

            <p className="mt-4 text-sm text-foreground-muted">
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
        <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-12">
          <div className="flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
            <span className="ml-3 text-foreground-muted">Loading book structure...</span>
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
            <div className="shadow-soft rounded-2xl border border-border bg-surface-1">
              <div className="flex flex-col gap-3 border-b border-border px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-lg font-bold text-foreground">Chapters</h3>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-sm font-semibold text-foreground">
                    {pluralize(singleGenericCategoryEntry[1].totalHadiths, 'hadith')}
                  </div>
                  <div className="text-xs text-foreground-muted">
                    {pluralize(countChapters(singleGenericCategoryEntry[1]), 'chapter')}
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-6">
                <ChapterGrid
                  key={String(selectedVolume)}
                  entries={chapterEntries.get(singleGenericCategoryEntry[0]) ?? []}
                  renderAll={restoringScroll}
                  renderCard={renderChapterCard}
                />
              </div>
            </div>
          )}

          {/* Categories and Chapters */}
          {!showDirectChapterGrid && (
            <div className="space-y-6">
              {categoryEntries.map(([categoryKey, category]) => {
                const expanded = expandedCategories.has(categoryKey)
                return (
                  <div
                    key={categoryKey}
                    className="hover:shadow-medium shadow-soft rounded-2xl border border-border bg-surface-1 transition-shadow duration-200"
                  >
                    {/* Category Header */}
                    <button
                      type="button"
                      onClick={() => toggleCategory(categoryKey)}
                      aria-expanded={expanded}
                      className={cn(
                        'group flex w-full items-center justify-between gap-4 px-6 py-5 transition-colors duration-200 hover:bg-surface-2',
                        expanded ? 'rounded-t-2xl' : 'rounded-2xl',
                      )}
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={cn(
                            'shrink-0 transition-transform duration-200',
                            expanded ? 'rotate-90' : 'rotate-0',
                          )}
                        >
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground-faint/20 transition-colors duration-200 group-hover:bg-foreground-faint/40">
                            <svg
                              className="h-4 w-4 text-foreground-muted"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                              aria-hidden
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
                        <h3 className="text-left text-lg font-bold text-foreground">
                          {category.category}
                        </h3>
                      </div>
                      <div className="flex shrink-0 items-center gap-4">
                        <div className="text-right">
                          <div className="text-sm font-semibold text-foreground">
                            {pluralize(category.totalHadiths, 'hadith')}
                          </div>
                          <div className="text-xs text-foreground-muted">
                            {pluralize(countChapters(category), 'chapter')}
                          </div>
                        </div>
                        <div className="h-12 w-1 rounded-full bg-foreground-faint/40"></div>
                      </div>
                    </button>

                    {/* Chapters */}
                    {expanded && (
                      <div className="rounded-b-2xl border-t border-border p-4 duration-300 animate-in slide-in-from-top-2 motion-reduce:animate-none sm:p-6">
                        <ChapterGrid
                          entries={chapterEntries.get(categoryKey) ?? []}
                          renderAll={restoringScroll}
                          renderCard={renderChapterCard}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && !hasStructure && (
        <div className="shadow-soft rounded-2xl border border-border bg-surface-1 p-12 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-2">
            <BookIcon className="h-8 w-8 text-foreground-faint" />
          </div>
          <h3 className="mb-2 text-lg font-semibold text-foreground">No chapters found</h3>
          <p className="text-foreground-muted">This selection doesn&apos;t contain any chapters.</p>
        </div>
      )}
    </div>
  )
}
