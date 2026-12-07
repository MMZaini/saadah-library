'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { alKafiApi } from '@/lib/api'
import { fetchBookStructure, fetchMultiVolumeStructure } from '@/lib/book-structure'
import { useNavigation } from '@/lib/navigation-context'
import { withBasePath } from '@/lib/assets'
import { cn, pluralize } from '@/lib/utils'
import type { SelectedVolume } from '@/lib/volume-utils'
import ChapterCard from '@/components/ChapterCard'

interface ChapterSummary {
  chapter: string
  chapterInCategoryId: number
  hadithCount: number
  // Source volume the chapter belongs to. Present in the generated structure
  // metadata and essential for "All Volumes": category IDs are per-volume, so a
  // volume-2 chapter must route to volume 2, not the selected/first volume.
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

interface BookStructureExplorerProps {
  className?: string
  selectedVolume?: SelectedVolume
  onSelectedVolumeChange?: (volume: SelectedVolume) => void
}

export default function BookStructureExplorer({
  className,
  selectedVolume: selectedVolumeProp,
  onSelectedVolumeChange,
}: BookStructureExplorerProps) {
  const router = useRouter()
  const navigation = useNavigation()

  const [internalSelectedVolume, setInternalSelectedVolume] = useState<SelectedVolume>(1)
  const selectedVolume = selectedVolumeProp ?? internalSelectedVolume
  const [volumeSummary, setVolumeSummary] = useState<VolumeSummary>({})
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const hasStructure = Object.keys(volumeSummary).length > 0

  const alKafiVolumes = Array.from({ length: 8 }, (_, i) => i + 1)
  const volumeOptions = [
    ...alKafiVolumes.map((vol) => ({ value: vol, label: `Volume ${vol}` })),
    { value: 'all' as const, label: 'All Volumes' },
  ]

  // Load volume summary (categories and chapter counts)
  useEffect(() => {
    // Ignore a response that arrives after the selection has changed again.
    let cancelled = false
    const loadVolumeSummary = async () => {
      setLoading(true)
      setError(null)
      setExpandedCategories(new Set())

      try {
        // Determine target book IDs
        const targetBookIds =
          selectedVolume === 'all'
            ? alKafiVolumes.map((vol) => `Al-Kafi-Volume-${vol}-Kulayni`)
            : [`Al-Kafi-Volume-${selectedVolume}-Kulayni`]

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
            const allVolumeHadiths = await Promise.all(
              alKafiVolumes.map((vol) => alKafiApi.getVolumeHadiths(vol)),
            )
            hadiths = allVolumeHadiths.flat()
          } else {
            hadiths = await alKafiApi.getVolumeHadiths(Number(selectedVolume))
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
                volume: hadith.volume,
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

        if (cancelled) return
        setVolumeSummary(summary)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVolume])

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
    sourceVolume?: number,
  ) => {
    // Route to the chapter's own source volume. In "All Volumes" mode the chapter
    // carries its source volume; otherwise fall back to the selected volume (and
    // only to volume 1 as a last resort when neither is available).
    const volumeForUrl = sourceVolume ?? (selectedVolume === 'all' ? 1 : selectedVolume)
    return `/al-kafi/volume/${volumeForUrl}/chapter/${categoryId}/${chapterInCategoryId}`
  }

  const handleChapterClick = (
    categoryId: string,
    chapterInCategoryId: number,
    sourceVolume?: number,
  ) => {
    // Save current scroll position before navigation
    navigation.saveScrollPosition(window.scrollY)
    router.push(withBasePath(buildChapterHref(categoryId, chapterInCategoryId, sourceVolume)))
  }

  // Warm a chapter's Al-Kāfi volume in the background on hover intent so a click
  // loads from cache instead of downloading the volume. Best-effort/no-throw.
  const prefetchChapterVolume = (sourceVolume?: number) => {
    const volume = sourceVolume ?? (selectedVolume === 'all' ? null : Number(selectedVolume))
    if (volume == null || Number.isNaN(volume)) return
    void alKafiApi.getVolumeHadiths(Number(volume)).catch(() => {})
  }

  const getTotalHadithsCount = () => {
    return Object.values(volumeSummary).reduce((total, category) => {
      return total + category.totalHadiths
    }, 0)
  }

  const handleVolumeSelect = (volume: SelectedVolume) => {
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(volume)
    onSelectedVolumeChange?.(volume)
  }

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
              <h3 className="text-primary mb-1 text-lg font-bold">Al-Kāfi Volume Explorer</h3>
              <p className="text-secondary text-sm">
                Browse Al-Kāfi volumes individually or view the complete collection structure
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative">
              <select
                value={selectedVolume}
                onChange={(e) => {
                  const raw = e.target.value
                  const val = raw === 'all' ? 'all' : isNaN(Number(raw)) ? raw : Number(raw)
                  handleVolumeSelect(val)
                }}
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
          </div>
        </div>

        {getTotalHadithsCount() > 0 && (
          <div
            className={cn(
              'border-theme flex flex-wrap items-center gap-4 border-t pt-4 transition-opacity',
              loading && 'opacity-60',
            )}
          >
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full bg-accent"></div>
              <span className="text-primary text-sm font-semibold">
                {pluralize(getTotalHadithsCount(), 'hadith')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
              <span className="text-primary text-sm font-semibold">
                {pluralize(Object.keys(volumeSummary).length, 'category', 'categories')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full bg-foreground-faint"></div>
              <span className="text-primary text-sm font-semibold">
                {selectedVolume === 'all'
                  ? 'All Al-Kāfi Volumes'
                  : `Al-Kāfi Volume ${selectedVolume}`}
              </span>
            </div>
          </div>
        )}

        <p className="text-secondary mt-4 text-sm">
          Browse the complete structure of the selected book. Click on categories to expand them and
          view chapters. Click on any chapter to read all hadiths in that chapter.
        </p>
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

      {/* Categories and Chapters */}
      {!error && hasStructure && (
        <div
          aria-busy={loading}
          className={cn(
            'space-y-6 transition-opacity',
            loading && 'pointer-events-none opacity-60',
          )}
        >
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
                    {Object.entries(category.chapters).map(([chapterKey, chapter]) => (
                      <ChapterCard
                        key={chapterKey}
                        href={withBasePath(
                          buildChapterHref(
                            category.categoryId,
                            chapter.chapterInCategoryId,
                            chapter.volume,
                          ),
                        )}
                        number={chapter.chapterInCategoryId}
                        title={chapter.chapter}
                        hadithCount={chapter.hadithCount}
                        onNavigate={() =>
                          handleChapterClick(
                            category.categoryId,
                            chapter.chapterInCategoryId,
                            chapter.volume,
                          )
                        }
                        onPrefetch={() => prefetchChapterVolume(chapter.volume)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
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
