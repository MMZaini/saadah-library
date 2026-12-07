'use client'

import { useRef } from 'react'
import { UserSearch } from 'lucide-react'
import NarratorDetail from '@/components/narrators/NarratorDetail'
import NarratorResults from '@/components/narrators/NarratorResults'
import { useNarratorSearch } from '@/lib/use-narrator-search'
import { useDocumentTitle } from '@/lib/use-document-title'

// Starting points shown before the first search; each one returns results.
const EXAMPLE_QUERIES = ['زرارة بن أعين', 'محمد بن مسلم', 'أبو بصير', 'Zurarah', 'Aban b. Taghlib']

export default function NarratorsPage() {
  const {
    ready,
    query,
    setQuery,
    results,
    selected,
    selectedId,
    total,
    metadata,
    error,
    retry,
    detailError,
    tooShort,
    isSearching,
    isLoadingDetail,
    selectNarrator,
    clear,
  } = useNarratorSearch()
  useDocumentTitle('Narrators')
  const detailRef = useRef<HTMLDivElement>(null)
  const hasQuery = query.trim().length > 0

  // Results stay in view (sticky) while a long entry scrolls, so after picking a
  // new one bring the top of the entry back into view.
  const handleSelect = (id: string) => {
    selectNarrator(id)
    const top = detailRef.current?.getBoundingClientRect().top
    if (top !== undefined && top < 0) detailRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-5 flex flex-col gap-2 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground sm:text-2xl">Narrators</h1>
          <p className="mt-1 text-sm text-foreground-muted">
            Search al-Khoei’s Muʿjam Rijāl al-Ḥadīth by Arabic name or English transliteration.
          </p>
        </div>
        {/* Height is reserved so the counts don't shift the layout when they load. */}
        <p className="min-h-4 text-xs text-foreground-faint">
          {metadata &&
            `${metadata.counts.narrators.toLocaleString()} entries · ${metadata.counts.volumes} volumes`}
        </p>
      </div>

      {!ready ? null : !hasQuery ? (
        <div className="rounded-lg border border-border bg-surface-1 px-6 py-12 text-center sm:py-16">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface-2">
            <UserSearch className="h-5 w-5 text-foreground-muted" />
          </div>
          <h2 className="text-base font-semibold text-foreground">Find a narrator</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-foreground-muted">
            Type a name in the search field above — in Arabic, or in English with or without
            diacritics. Open a result to read the full entry and its page in the printed volume.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {EXAMPLE_QUERIES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setQuery(example)}
                dir="auto"
                className="rounded-full border border-border bg-surface-2 px-3 py-1.5 text-sm text-foreground-muted transition-colors hover:border-foreground-faint hover:text-foreground"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
          <div className="lg:sticky lg:top-[4.5rem]">
            <NarratorResults
              query={query}
              results={results}
              total={total}
              selectedId={selectedId}
              loading={isSearching}
              error={error}
              tooShort={tooShort}
              onSelect={handleSelect}
              onClear={clear}
              onRetry={retry}
            />
          </div>

          {/* The entry pane is part of the split view only; on phones a result
              opens the entry as its own page (see NarratorResults). */}
          <div ref={detailRef} className="hidden scroll-mt-[4.5rem] lg:block">
            <NarratorDetail
              narrator={selected}
              loading={isLoadingDetail}
              error={detailError}
              onRetry={selectedId ? () => selectNarrator(selectedId) : undefined}
            />
          </div>
        </div>
      )}
    </section>
  )
}
