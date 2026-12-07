'use client'

import { useState, useEffect, useCallback } from 'react'
import { books } from '@/lib/books'
import BookCard from '@/components/BookCard'
import ContinueReading from '@/components/ContinueReading'
import RandomHadithButton from '@/components/RandomHadithButton'
import SearchInterface from '@/components/SearchInterface'
import { isSearchableQuery, useServerSearch } from '@/lib/use-server-search'

export default function Page() {
  // Book-scope pre-filter selected from the search filters (global search only).
  const [scopeBookParam, setScopeBookParam] = useState('')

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
    placeholder: 'Search all books…',
    bookParam: scopeBookParam,
    resetKey: '/',
  })

  // The TopBar brand title clears the home search when already on home.
  useEffect(() => {
    const handle = () => clear()
    window.addEventListener('clearSearch', handle)
    return () => window.removeEventListener('clearSearch', handle)
  }, [clear])

  const handleBookScopeChange = useCallback((ids: string[]) => {
    setScopeBookParam(ids.join(','))
  }, [])

  return (
    <div>
      {/* Search results (renders nothing when the query is empty) */}
      <SearchInterface
        searchQuery={query}
        searchResults={results}
        isSearching={isSearching}
        onClearSearch={clear}
        searchContext="all-books"
        searchError={error}
        onBookScopeChange={handleBookScopeChange}
        filtersOpen={filtersOpen}
        onFiltersOpenChange={setFiltersOpen}
        onFilterCriteriaChange={setFilterCriteria}
        totalMatches={totalMatches}
        truncated={truncated}
      />

      {/* Book grid — wider than the TopBar's frame, with generous margins, so
          the covers have room on large screens. */}
      {!isSearchableQuery(query) && !filtersOpen && (
        <section className="mx-auto mt-8 max-w-[1800px] px-4 pb-12 sm:mt-12 sm:px-8 sm:pb-16 md:px-16 lg:px-20 xl:px-32">
          <ContinueReading />

          <div className="mb-6 flex items-end justify-between gap-3 sm:mb-8">
            <div>
              <h2 className="mb-2 text-xl font-bold text-foreground sm:text-2xl">Browse Books</h2>
              <p className="text-sm text-foreground-faint">
                <span className="sm:hidden">Tap any book to explore</span>
                <span className="hidden sm:inline">Click on any book to explore its hadiths</span>
              </p>
            </div>
            <RandomHadithButton />
          </div>

          {/* As many columns as fit with each card at least 17.5rem (compact
              card, below lg) or 21.25rem (large cover, see BookCard) — so a card
              never gets squeezed until its title and author stack into a narrow
              column. The container caps this at three columns (two below xl). */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-4 gap-y-8 sm:gap-8 sm:gap-y-12 md:gap-12 md:gap-y-16 lg:grid-cols-[repeat(auto-fill,minmax(21.25rem,1fr))] lg:gap-16 xl:gap-24">
            {books.map((b) => (
              <BookCard key={b.id} book={b} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
