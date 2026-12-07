'use client'

import { useMemo, useState } from 'react'
import HadithCard from '@/components/HadithCard'
import { Book, BookOpen, ChevronDown, ChevronRight, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { countChapters, isGenericCategory, type BrowseCategory } from '@/lib/browse-structure'
import { useChapterTree } from '@/lib/use-chapter-tree'
import { useIncrementalList } from '@/lib/use-incremental-list'
import { cn, pluralize } from '@/lib/utils'
import {
  makeVolumeOptions,
  getVolumeLabelForValue,
  parseVolumeValue,
  type SelectedVolume,
} from '@/lib/volume-utils'
import type { BookConfig } from '@/lib/books-config'

interface GenericBookBrowserProps {
  bookId: string
  bookConfig?: BookConfig | null
  className?: string
  selectedVolume?: SelectedVolume
  onSelectedVolumeChange?: (volume: SelectedVolume) => void
  /** Remembers open categories per book (the page's browse-state key). */
  persistKey?: string
}

export default function GenericBookBrowser({
  bookId,
  bookConfig = null,
  className,
  selectedVolume: selectedVolumeProp,
  onSelectedVolumeChange,
  persistKey,
}: GenericBookBrowserProps) {
  const [internalSelectedVolume, setInternalSelectedVolume] = useState<SelectedVolume>(() => {
    if (bookConfig?.hasMultipleVolumes) return bookConfig?.volumes?.[0] || 'all'
    return bookId
  })
  const selectedVolume = selectedVolumeProp ?? internalSelectedVolume

  const volumesList = useMemo(
    () => (bookConfig?.hasMultipleVolumes ? (bookConfig.volumes ?? []) : [bookId]),
    [bookConfig, bookId],
  )
  const targetVolumeIds = useMemo(
    () => (selectedVolume === 'all' ? volumesList : [String(selectedVolume)]),
    [selectedVolume, volumesList],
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

  const volumeOptions = makeVolumeOptions(volumesList)
  const displayTitle = bookConfig?.englishName || bookId
  const categoryEntries = useMemo(() => Object.entries(structure), [structure])
  const hasStructure = categoryEntries.length > 0
  const singleGenericCategoryEntry =
    categoryEntries.length === 1 && isGenericCategory(categoryEntries[0][0], categoryEntries[0][1])
      ? categoryEntries[0]
      : null
  const showDirectChapterList = Boolean(singleGenericCategoryEntry)
  const totalHadithsCount = useMemo(
    () => categoryEntries.reduce((total, [, category]) => total + (category.totalHadiths || 0), 0),
    [categoryEntries],
  )
  const totalChapterCount = useMemo(
    () => categoryEntries.reduce((total, [, category]) => total + countChapters(category), 0),
    [categoryEntries],
  )

  const handleVolumeSelect = (raw: string) => {
    const value = parseVolumeValue(raw)
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(value)
    onSelectedVolumeChange?.(value)
  }

  const renderChapterButtons = (categoryKey: string, category: BrowseCategory) =>
    Object.entries(category.chapters).map(([chapterKey, chapterInfo]) => {
      const isSelected =
        selection?.categoryKey === categoryKey && selection.chapterKey === chapterKey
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
    })

  // The selected chapter's own volume (in "All Volumes" it may be any of them).
  const selectedChapterVolumeLabel = selectedChapter?.bookId
    ? getVolumeLabelForValue(volumesList, selectedChapter.bookId)
    : selectedVolume === 'all'
      ? 'All Volumes'
      : getVolumeLabelForValue(volumesList, selectedVolume)

  return (
    <div className={cn('space-y-6', className)}>
      <div className="rounded-xl border border-border bg-surface-1 p-6">
        <div className="mb-4 flex items-center gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2">
            <BookOpen className="h-5 w-5 text-foreground-muted" aria-hidden />
          </div>
          <div>
            <h3 className="mb-1 text-lg font-bold text-foreground">
              {showDirectChapterList ? `${displayTitle} Chapters` : `${displayTitle} Chapter Tree`}
            </h3>
            <p className="text-sm text-foreground-muted">
              {showDirectChapterList
                ? 'This section has no separate book headings, so chapters are listed directly.'
                : volumesList.length > 1
                  ? `Browse ${displayTitle} volumes individually or view the complete collection structure`
                  : `Browse the categories of ${displayTitle} and read any chapter.`}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            {volumeOptions.length > 1 ? (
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

                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <ChevronDown className="h-5 w-5 text-foreground-muted" aria-hidden />
                </div>
              </div>
            ) : (
              <div className="text-sm font-semibold text-foreground">
                {getVolumeLabelForValue(volumesList, volumeOptions[0]?.value)}
              </div>
            )}
          </div>

          {totalHadithsCount > 0 && (
            <div
              className={cn(
                'flex flex-wrap items-center gap-4 border-t border-border pt-4 transition-opacity sm:border-t-0 sm:pt-0',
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
                  {showDirectChapterList
                    ? pluralize(totalChapterCount, 'chapter')
                    : pluralize(categoryEntries.length, 'category', 'categories')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
                <span className="text-sm font-semibold text-foreground">
                  {selectedVolume === 'all'
                    ? 'All Volumes'
                    : getVolumeLabelForValue(volumesList, selectedVolume)}
                </span>
              </div>
            </div>
          )}
        </div>

        <p className="mt-4 text-sm text-foreground-muted">
          {showDirectChapterList
            ? 'Select any chapter to view its hadiths.'
            : 'Browse the complete structure of the selected book. Click on categories to expand them and view chapters. Click on any chapter to read all hadiths in that chapter.'}
        </p>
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
                  <span className="sm:hidden">
                    {showDirectChapterList ? 'Chapters' : 'Categories'}
                  </span>
                  <span className="hidden sm:inline">
                    {showDirectChapterList ? 'Chapters' : 'Categories & Chapters'}
                  </span>
                </h4>
                <p className="mt-1 hidden text-xs text-foreground-faint sm:block">
                  {showDirectChapterList
                    ? 'Select a chapter to read'
                    : 'Click to expand categories'}
                </p>
              </div>

              <div className="p-1 sm:p-2">
                {showDirectChapterList && singleGenericCategoryEntry ? (
                  <div className="space-y-1 sm:space-y-2">
                    {renderChapterButtons(
                      singleGenericCategoryEntry[0],
                      singleGenericCategoryEntry[1],
                    )}
                  </div>
                ) : (
                  categoryEntries.map(([categoryKey, categoryInfo]) => {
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
                            {renderChapterButtons(categoryKey, categoryInfo)}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>

          {/* Hadith Display */}
          <div className={cn('lg:col-span-2', !selection && 'hidden lg:block')}>
            {selection && selectedCategory && selectedChapter ? (
              <div className="space-y-4">
                {/* Back to the chapter list (mobile only — desktop keeps both panes). */}
                <button
                  type="button"
                  onClick={clearSelection}
                  className="flex items-center gap-1.5 text-sm font-medium text-foreground-muted transition-colors hover:text-foreground lg:hidden"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {showDirectChapterList ? 'Chapters' : 'Categories'}
                </button>

                {/* Chapter Header */}
                <div className="mb-8 rounded-xl border border-border bg-surface-1 p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="mb-2 text-2xl font-bold text-foreground">
                        {showDirectChapterList ? displayTitle : selectedCategory.category}
                      </h2>
                      <p className="mb-3 font-medium text-foreground-muted">
                        {selectedChapter.chapter}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="rounded-full bg-surface-2 px-3 py-1.5 font-medium text-foreground">
                          {selectedChapterVolumeLabel}
                        </span>
                        {!loadingChapter && !chapterError && (
                          <span className="rounded-full bg-surface-2 px-3 py-1.5 font-medium text-foreground">
                            {chapterHadiths.length}{' '}
                            {chapterHadiths.length === 1 ? 'Hadith' : 'Hadiths'}
                          </span>
                        )}
                      </div>
                    </div>

                    {loadingChapter && (
                      <div className="flex shrink-0 items-center gap-2 text-sm text-foreground-muted">
                        <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
                        Loading hadiths...
                      </div>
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
                          key={hadith._id ?? `${hadith.bookId ?? bookId}-${hadith.id ?? idx}`}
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
                  {showDirectChapterList
                    ? 'Select a chapter on the left to view its hadiths with complete text and Arabic content.'
                    : 'Expand a category on the left and select a chapter to view its hadiths with complete text, Arabic content, and grading information.'}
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
