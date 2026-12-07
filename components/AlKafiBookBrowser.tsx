'use client'

import { useMemo, useState } from 'react'
import HadithCard from './HadithCard'
import { Book, BookOpen, ChevronDown, ChevronRight, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AL_KAFI_VOLUMES } from '@/lib/books-config'
import { countChapters } from '@/lib/browse-structure'
import { useChapterTree } from '@/lib/use-chapter-tree'
import { useIncrementalList } from '@/lib/use-incremental-list'
import { cn, pluralize } from '@/lib/utils'
import { parseVolumeValue, type SelectedVolume } from '@/lib/volume-utils'

interface AlKafiBookBrowserProps {
  className?: string
  selectedVolume?: SelectedVolume
  onSelectedVolumeChange?: (volume: SelectedVolume) => void
  /** Remembers open categories per book (the page's browse-state key). */
  persistKey?: string
}

const VOLUME_OPTIONS = [
  ...AL_KAFI_VOLUMES.map((_, i) => ({ value: i + 1, label: `Volume ${i + 1}` })),
  { value: 'all' as const, label: 'All Volumes' },
]

export default function AlKafiBookBrowser({
  className,
  selectedVolume: selectedVolumeProp,
  onSelectedVolumeChange,
  persistKey,
}: AlKafiBookBrowserProps) {
  const [internalSelectedVolume, setInternalSelectedVolume] = useState<SelectedVolume>(1)
  const selectedVolume = selectedVolumeProp ?? internalSelectedVolume

  const targetVolumeIds = useMemo(
    () =>
      selectedVolume === 'all' ? AL_KAFI_VOLUMES : [`Al-Kafi-Volume-${selectedVolume}-Kulayni`],
    [selectedVolume],
  )
  const {
    structure,
    loading,
    error,
    expandedCategories,
    toggleCategory,
    selection,
    selectedCategory,
    selectedChapter,
    selectChapter,
    clearSelection,
    chapterHadiths,
    loadingChapter,
    chapterError,
  } = useChapterTree(
    targetVolumeIds,
    persistKey ? { key: persistKey, volume: selectedVolume } : undefined,
  )
  const { visibleItems, hasMore, remainingCount, sentinelRef, showAll } =
    useIncrementalList(chapterHadiths)

  const categoryEntries = useMemo(() => Object.entries(structure), [structure])
  const hasStructure = categoryEntries.length > 0
  const totalHadithsCount = useMemo(
    () => categoryEntries.reduce((total, [, category]) => total + category.totalHadiths, 0),
    [categoryEntries],
  )

  const handleVolumeSelect = (volume: SelectedVolume) => {
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(volume)
    onSelectedVolumeChange?.(volume)
  }

  return (
    <div className={cn('space-y-6', className)}>
      {/* Volume Selector */}
      <div className="rounded-xl border border-border bg-surface-1 p-6">
        <div className="mb-4 flex items-center gap-4">
          <Book className="h-8 w-8 shrink-0 text-foreground-muted" />
          <div>
            <h3 className="mb-1 text-xl font-bold text-foreground">
              Al-Kāfi Complete Chapter Tree
            </h3>
            <p className="text-sm text-foreground-muted">
              Browse the complete structure of Al-Kāfi. Select a specific volume or &quot;All
              Volumes&quot;, expand categories, and select chapters to read all hadiths with full
              details including gradings.
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="relative">
              <select
                id="volume-browser-select"
                aria-label="Volume"
                aria-busy={loading}
                value={String(selectedVolume)}
                onChange={(e) => handleVolumeSelect(parseVolumeValue(e.target.value))}
                className={cn(
                  'appearance-none border border-border bg-background',
                  'rounded-lg px-4 py-2.5 pr-12 font-semibold text-foreground',
                  'transition-colors duration-200',
                  'focus:border-foreground-faint focus:outline-none focus:ring-2 focus:ring-foreground-faint/20',
                  'min-w-[130px] cursor-pointer hover:border-foreground-faint/50',
                )}
              >
                {VOLUME_OPTIONS.map((option) => (
                  <option key={String(option.value)} value={String(option.value)}>
                    {option.label}
                  </option>
                ))}
              </select>

              {/* Custom dropdown arrow */}
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <ChevronDown className="h-4 w-4 text-foreground-muted" aria-hidden />
              </div>
            </div>
          </div>

          {totalHadithsCount > 0 && (
            <div
              className={cn(
                'flex items-center gap-4 text-sm transition-opacity',
                loading && 'opacity-60',
              )}
            >
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-accent"></div>
                <span className="font-semibold text-foreground-muted">
                  {pluralize(totalHadithsCount, 'hadith')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="font-semibold text-foreground-muted">
                  {pluralize(categoryEntries.length, 'category', 'categories')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="font-semibold text-foreground-muted">
                  {selectedVolume === 'all' ? 'All Volumes' : `Volume ${selectedVolume}`}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Loading — only before there's a tree; a volume switch keeps the
          previous one on screen (dimmed). */}
      {loading && !hasStructure && (
        <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-12">
          <div className="flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
            <span className="ml-3 text-foreground-muted">Loading book structure...</span>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {!loading && !error && !hasStructure && (
        <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-12 text-center">
          <Book className="mx-auto mb-4 h-12 w-12 text-foreground-faint" />
          <h4 className="mb-2 text-lg font-medium text-foreground">No chapters found</h4>
          <p className="text-foreground-muted">This selection doesn&apos;t contain any chapters.</p>
        </div>
      )}

      {!error && hasStructure && (
        <div
          aria-busy={loading}
          className={cn(
            'grid grid-cols-1 gap-4 transition-opacity lg:grid-cols-3 lg:gap-6',
            loading && 'pointer-events-none opacity-60',
          )}
        >
          {/* Chapter Navigation — on mobile this swaps out for the hadith panel
              once a chapter is picked (see the back button below). */}
          <div className={cn('lg:col-span-1', selection && 'hidden lg:block')}>
            <div className="shadow-soft overflow-x-visible rounded-xl border border-border bg-surface-1 lg:max-h-[80vh] lg:overflow-y-auto">
              <div className="z-10 border-b border-border bg-surface-1 p-3 sm:p-4 lg:sticky lg:top-0">
                <h4 className="text-sm font-semibold text-foreground sm:text-base">
                  <span className="sm:hidden">Categories</span>
                  <span className="hidden sm:inline">Categories & Chapters</span>
                </h4>
                <p className="mt-1 hidden text-xs text-foreground-faint sm:block">
                  Click to expand categories
                </p>
              </div>

              <div className="p-1 sm:p-2">
                {categoryEntries.map(([categoryKey, categoryInfo]) => {
                  const expanded = expandedCategories.has(categoryKey)
                  return (
                    <div key={categoryKey} className="mb-1 sm:mb-2">
                      {/* Category Header */}
                      <button
                        type="button"
                        onClick={() => toggleCategory(categoryKey)}
                        aria-expanded={expanded}
                        className="flex w-full items-center gap-2 rounded-lg p-2 text-left transition-colors hover:bg-surface-2 active:bg-surface-2 sm:p-3"
                      >
                        {expanded ? (
                          <ChevronDown className="h-4 w-4 flex-shrink-0 text-foreground-faint" />
                        ) : (
                          <ChevronRight className="h-4 w-4 flex-shrink-0 text-foreground-faint" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium leading-tight text-foreground">
                            {categoryInfo.category}
                          </div>
                          <div className="mt-1 text-xs text-foreground-faint">
                            {pluralize(categoryInfo.totalHadiths, 'hadith')} •{' '}
                            {pluralize(countChapters(categoryInfo), 'chapter')}
                          </div>
                        </div>
                      </button>

                      {/* Chapters */}
                      {expanded && (
                        <div className="ml-6 mt-1 space-y-1">
                          {Object.entries(categoryInfo.chapters).map(
                            ([chapterKey, chapterInfo]) => {
                              const isSelected =
                                selection?.categoryKey === categoryKey &&
                                selection.chapterKey === chapterKey
                              return (
                                <button
                                  type="button"
                                  key={chapterKey}
                                  onClick={() => selectChapter(categoryKey, chapterKey)}
                                  aria-current={isSelected ? 'true' : undefined}
                                  className={cn(
                                    'w-full rounded border border-transparent p-2 text-left text-sm transition-colors',
                                    isSelected
                                      ? 'border-accent/25 bg-accent/10 text-foreground'
                                      : 'text-foreground-muted hover:bg-surface-2',
                                  )}
                                >
                                  <div className="leading-tight">{chapterInfo.chapter}</div>
                                  <div className="mt-1 text-xs text-foreground-faint">
                                    {pluralize(chapterInfo.hadithCount, 'hadith')}
                                  </div>
                                </button>
                              )
                            },
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Hadith Display */}
          <div className={cn('lg:col-span-2', !selection && 'hidden lg:block')}>
            {selection && selectedCategory && selectedChapter ? (
              <div className="space-y-4">
                {/* Back to the category list (mobile only — desktop keeps both panes). */}
                <button
                  type="button"
                  onClick={clearSelection}
                  className="flex items-center gap-1.5 text-sm font-medium text-foreground-muted transition-colors hover:text-foreground lg:hidden"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Categories
                </button>

                {/* Chapter Header */}
                <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-6">
                  <h4 className="mb-2 font-semibold text-foreground">
                    {selectedCategory.category}
                  </h4>
                  <h5 className="mb-4 text-foreground-muted">{selectedChapter.chapter}</h5>
                  <div className="flex min-h-[1.25rem] items-center justify-between">
                    {loadingChapter ? (
                      <div className="flex items-center gap-2 text-sm text-foreground-faint">
                        <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
                        Loading hadiths...
                      </div>
                    ) : (
                      !chapterError && (
                        <p className="text-sm text-foreground-faint">
                          {pluralize(chapterHadiths.length, 'hadith')} in this chapter
                        </p>
                      )
                    )}
                  </div>
                </div>

                {/* Hadiths */}
                <div className="space-y-6 overflow-x-visible lg:max-h-[80vh] lg:overflow-y-auto">
                  {loadingChapter ? (
                    <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-12 text-center">
                      <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
                      <p className="text-foreground-faint">Loading chapter hadiths...</p>
                    </div>
                  ) : chapterError ? (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4">
                      <p className="text-sm text-destructive">{chapterError}</p>
                    </div>
                  ) : chapterHadiths.length > 0 ? (
                    <>
                      {visibleItems.map((hadith, idx) => (
                        <HadithCard
                          key={hadith._id ?? `${hadith.bookId}-${hadith.id ?? idx}`}
                          hadith={hadith}
                          position={idx + 1}
                          positionLabel={`Hadith ${idx + 1} in this chapter`}
                        />
                      ))}
                      {hasMore && (
                        <div ref={sentinelRef} className="flex justify-center py-6">
                          <Button variant="outline" size="sm" onClick={showAll}>
                            Show all ({remainingCount} more)
                          </Button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-8 text-center">
                      <p className="text-foreground-faint">No hadiths found in this chapter.</p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-12 text-center">
                <Book className="mx-auto mb-4 h-12 w-12 text-foreground-faint" />
                <h4 className="mb-2 text-lg font-medium text-foreground">
                  Select a Chapter to Begin Reading
                </h4>
                <p className="mb-4 text-foreground-faint">
                  Expand a category on the left and select a chapter to view its hadiths with
                  complete text, Arabic content, and grading information.
                </p>
                <div className="text-sm text-foreground-faint">
                  <p className="flex items-center justify-center gap-1.5">
                    <BookOpen className="h-4 w-4" aria-hidden />
                    Each hadith includes:
                  </p>
                  <ul className="mt-2 space-y-1">
                    <li>• Complete English and Arabic text</li>
                    <li>• Chain of narration (Sanad)</li>
                    <li>• Scholarly grading and authentication</li>
                    <li>• Source references and links</li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
