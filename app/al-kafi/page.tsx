'use client'

import { lazy, Suspense } from 'react'
import SearchInterface from '@/components/SearchInterface'
import { isSearchableQuery, useServerSearch } from '@/lib/use-server-search'
import { cn } from '@/lib/utils'
import { withBasePath } from '@/lib/assets'
import { getPdfUrlForVolume } from '@/lib/book-pdfs'
import { AL_KAFI_VOLUMES } from '@/lib/books-config'
import { getCoverForBookId } from '@/lib/books'
import { useBookBrowseState, type ExploreView } from '@/lib/use-book-browse-state'
import { useDocumentTitle } from '@/lib/use-document-title'
import { Badge } from '@/components/ui/badge'
import { Loader2 } from 'lucide-react'

const AlKafiVolumeExplorer = lazy(() => import('@/components/AlKafiVolumeExplorer'))
const VolumeStructure = lazy(() => import('@/components/VolumeStructure'))
const AlKafiBookBrowser = lazy(() => import('@/components/AlKafiBookBrowser'))

// Al-Kāfi's views and routes address volumes by number (/al-kafi/volume/3/…),
// and the selected number also picks the cover's PDF.
const AL_KAFI_VOLUME_NUMBERS = AL_KAFI_VOLUMES.map((_, i) => i + 1)
const AL_KAFI_BOOK_PARAM = AL_KAFI_VOLUMES.join(',')
const BROWSE_KEY = '/al-kafi'
// Static, so the header doesn't wait for (or shift after) a books.json fetch.
const COVER = getCoverForBookId(AL_KAFI_VOLUMES[0])

// Labels describe what the reader sees: a chapter grid, a two-pane tree
// browser, and a random-hadith picker.
const VIEW_MODES: { key: ExploreView; label: string; short: string }[] = [
  { key: 'structure', label: 'Chapters', short: 'Chapters' },
  { key: 'chapters', label: 'Tree View', short: 'Tree' },
  { key: 'explorer', label: 'Random Hadith', short: 'Random' },
]

const exploreFallback = (
  <div className="flex items-center justify-center py-12">
    <Loader2 className="h-6 w-6 animate-spin text-foreground-muted" />
  </div>
)

export default function AlKafiPage() {
  const {
    query,
    results,
    totalMatches,
    truncated,
    error,
    isSearching,
    filtersOpen,
    setFiltersOpen,
    setFilterCriteria,
    clear,
  } = useServerSearch({
    placeholder: 'Search Al-Kāfi…',
    bookParam: AL_KAFI_BOOK_PARAM,
    resetKey: '/al-kafi',
  })
  useDocumentTitle('Al-Kāfi')

  const exploreVisible = !isSearchableQuery(query) && !filtersOpen
  const browse = useBookBrowseState({
    storageKey: BROWSE_KEY,
    volumes: AL_KAFI_VOLUME_NUMBERS,
    defaultVolume: 1,
    exploreVisible,
  })

  const selectedPdfUrl = getPdfUrlForVolume('Al-Kafi', browse.volume)

  return (
    <div>
      {/* Book header */}
      <section className="mx-auto mt-6 max-w-5xl px-4 sm:px-6">
        <div className="rounded-lg border border-border bg-surface-1 p-5 sm:p-6">
          <div className="flex items-start gap-5">
            {COVER &&
              (selectedPdfUrl ? (
                <a
                  href={selectedPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open selected Al-Kafi PDF"
                  className="hidden w-32 shrink-0 rounded md:block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={withBasePath(COVER)}
                    alt="Al-Kāfi"
                    width={128}
                    height={180}
                    className="w-full rounded object-cover transition-opacity hover:opacity-90"
                  />
                </a>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={withBasePath(COVER)}
                  alt="Al-Kāfi"
                  width={128}
                  height={180}
                  className="hidden w-32 shrink-0 rounded object-cover md:block"
                />
              ))}
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
                Al-Kāfi <span className="font-arabic text-foreground-muted">(الكافي)</span>
              </h1>
              <p className="mt-1 text-sm text-foreground-muted">
                By Shaykh Muḥammad b. Yaʿqūb al-Kulaynī
              </p>
              <p className="mt-3 text-sm leading-relaxed text-foreground-muted">
                One of the most significant collections of Shīʿī Ḥadīth, compiled over twenty years.
                Eight volumes covering principles of belief, jurisprudence, and miscellaneous
                teachings.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge variant="secondary">8 Volumes</Badge>
                <Badge variant="secondary">Four Major Books</Badge>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Search results */}
      <SearchInterface
        searchQuery={query}
        searchResults={results}
        isSearching={isSearching}
        onClearSearch={clear}
        searchContext="al-kafi"
        searchError={error}
        filtersOpen={filtersOpen}
        onFiltersOpenChange={setFiltersOpen}
        onFilterCriteriaChange={setFilterCriteria}
        totalMatches={totalMatches}
        truncated={truncated}
      />

      {/* Volume Explorer / Chapter Tree */}
      {exploreVisible && (
        <section className="mx-auto mt-6 max-w-5xl px-4 pb-12 sm:px-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-foreground">Explore</h2>
            <div className="flex rounded-md border border-border bg-surface-1 p-0.5">
              {VIEW_MODES.map((mode) => {
                const active = browse.ready && browse.view === mode.key
                return (
                  <button
                    type="button"
                    key={mode.key}
                    onClick={() => browse.setView(mode.key)}
                    aria-pressed={active}
                    className={cn(
                      'rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground-muted hover:text-foreground',
                    )}
                  >
                    <span className="sm:hidden">{mode.short}</span>
                    <span className="hidden sm:inline">{mode.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* The saved view/volume is restored after mount; rendering a view
              before that would load (and show) the wrong volume first. */}
          {!browse.ready ? (
            exploreFallback
          ) : (
            <Suspense fallback={exploreFallback}>
              {browse.view === 'structure' ? (
                <VolumeStructure
                  bookId="Al-Kafi"
                  bookName="Al-Kāfi"
                  volumes={AL_KAFI_VOLUME_NUMBERS}
                  baseRoute="/al-kafi"
                  selectedVolume={browse.volume}
                  onSelectedVolumeChange={browse.setVolume}
                  persistKey={BROWSE_KEY}
                  restoringScroll={browse.restoringScroll}
                  onReady={browse.onContentReady}
                />
              ) : browse.view === 'chapters' ? (
                <AlKafiBookBrowser
                  selectedVolume={browse.volume}
                  onSelectedVolumeChange={browse.setVolume}
                  persistKey={BROWSE_KEY}
                />
              ) : (
                <AlKafiVolumeExplorer
                  selectedVolume={browse.volume}
                  onSelectedVolumeChange={browse.setVolume}
                />
              )}
            </Suspense>
          )}
        </section>
      )}
    </div>
  )
}
