'use client'

import Link from 'next/link'
import { Loader2, Search, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { containsArabic, getHighlightSegments } from '@/lib/search-utils'
import { getNarratorHighlightSegments } from '@/lib/data/rijal-transliteration'
import { cleanNarratorName } from '@/lib/data/rijal-display'
import type { NarratorSearchResult } from '@/lib/data/rijal-types'
import {
  isSplitNarratorView,
  markNarratorOpenedFromSearch,
  MIN_NARRATOR_QUERY_LENGTH,
} from '@/lib/use-narrator-search'

interface NarratorResultsProps {
  query: string
  results: NarratorSearchResult[]
  total: number
  selectedId: string | null
  loading: boolean
  error: string | null
  /** The query is shorter than the minimum the search accepts. */
  tooShort: boolean
  onSelect: (id: string) => void
  onClear: () => void
  /** Run the query again after a failed search. */
  onRetry: () => void
}

export default function NarratorResults({
  query,
  results,
  total,
  selectedId,
  loading,
  error,
  tooShort,
  onSelect,
  onClear,
  onRetry,
}: NarratorResultsProps) {
  const trimmed = query.trim()
  const queryIsArabic = containsArabic(trimmed)

  const highlightedName = (name: string, subtle = false) => {
    if (!trimmed) return name
    const segments = getHighlightSegments(name, trimmed, { ignoreArabicSpaces: true })
    return segments.map((segment, index) =>
      segment.highlight ? (
        <mark
          key={index}
          className={cn(
            'rounded-sm px-0.5 text-inherit',
            subtle
              ? 'bg-accent/10 underline decoration-accent/60 underline-offset-2'
              : 'bg-yellow-300/80 dark:bg-yellow-500/50',
          )}
        >
          {segment.text}
        </mark>
      ) : (
        segment.text
      ),
    )
  }

  const highlightedTransliteration = (name: string) => {
    if (!trimmed) return name
    const segments = getNarratorHighlightSegments(name, trimmed)
    return segments.map((segment, index) =>
      segment.highlight ? (
        <mark
          key={index}
          className="rounded-sm bg-yellow-300/80 px-0.5 text-inherit dark:bg-yellow-500/50"
        >
          {segment.text}
        </mark>
      ) : (
        segment.text
      ),
    )
  }

  return (
    // In the split view (lg+) the panel is sticky and only the list scrolls; on
    // phones it is part of the page and the page scrolls.
    <div className="flex flex-col rounded-lg border border-border bg-surface-1 lg:max-h-[calc(100dvh-6rem)]">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-foreground">
            Results for “{trimmed}”
          </h2>
          {!error && (
            <p className="mt-1 text-sm text-foreground-muted">
              {tooShort ? (
                `Type at least ${MIN_NARRATOR_QUERY_LENGTH} characters to search.`
              ) : loading ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  Searching…
                </span>
              ) : total > results.length ? (
                <>
                  Showing the top {results.length} of{' '}
                  <span className="font-medium text-accent">{total.toLocaleString()}</span> — add
                  more of the name to narrow it down.
                </>
              ) : (
                <>
                  <span className="font-medium text-accent">{total}</span>{' '}
                  {total === 1 ? 'narrator' : 'narrators'} found
                </>
              )}
            </p>
          )}
        </div>
        <Button variant="ghost" size="sm" className="h-8 shrink-0 gap-1.5" onClick={onClear}>
          <X className="h-3.5 w-3.5" />
          Clear
        </Button>
      </div>

      {error && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}

      <div
        className={cn(
          'min-h-0 flex-1 p-2 transition-opacity lg:overflow-y-auto',
          loading && results.length > 0 && 'opacity-60',
        )}
      >
        {error || tooShort ? null : loading && results.length === 0 ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-foreground-faint" />
          </div>
        ) : results.length > 0 ? (
          <div className="space-y-1.5">
            {results.map((result) => (
              <Link
                key={result.id}
                href={`/narrators/${encodeURIComponent(result.id)}`}
                // Up to 50 rows per search; on desktop a click opens the entry in
                // place, so prefetching every entry route would be wasted work.
                prefetch={false}
                aria-current={selectedId === result.id ? 'true' : undefined}
                onClick={(event) => {
                  // In the split view a plain click opens the entry beside the list.
                  // Modified clicks (new tab) and every click on phones, where
                  // there is no entry pane, navigate to the entry page.
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey ||
                    event.button !== 0
                  ) {
                    return
                  }
                  if (!isSplitNarratorView()) {
                    // Navigating to the entry page: let it offer "Back to search"
                    // as a real history Back.
                    markNarratorOpenedFromSearch(result.id)
                    return
                  }
                  event.preventDefault()
                  onSelect(result.id)
                }}
                className={cn(
                  'block w-full rounded-md border p-3 text-left transition-colors',
                  selectedId === result.id
                    ? 'border-accent bg-accent/10'
                    : 'border-transparent hover:border-border hover:bg-surface-2',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3
                      className="font-arabic text-lg font-semibold leading-relaxed text-foreground"
                      dir="rtl"
                    >
                      {highlightedName(cleanNarratorName(result.primaryName))}
                    </h3>
                    <p className="mt-0.5 truncate text-sm italic text-foreground-muted" dir="ltr">
                      {queryIsArabic
                        ? result.transliteratedName
                        : highlightedTransliteration(result.transliteratedName)}
                    </p>
                  </div>
                  <Badge variant="outline" className="shrink-0 tabular-nums">
                    {result.entryNumber != null || result.sourceEntryNumber != null
                      ? `#${result.entryNumber ?? result.sourceEntryNumber}`
                      : `Vol. ${result.volumeNumber}`}
                  </Badge>
                </div>
                {result.matchedIdentity && (
                  <div className="mt-2 border-t border-border pt-2">
                    <p
                      className="text-left text-[11px] font-medium uppercase tracking-wide text-foreground-faint"
                      dir="ltr"
                    >
                      Matched identity
                    </p>
                    <p
                      className="mt-0.5 line-clamp-2 text-right font-arabic text-sm leading-7 text-foreground-muted"
                      dir="rtl"
                      lang="ar"
                    >
                      {highlightedName(cleanNarratorName(result.matchedIdentity), true)}
                    </p>
                  </div>
                )}
                {!result.matchedIdentity && result.matchedDetails?.length ? (
                  <div className="mt-2 border-t border-border pt-2">
                    <p
                      className="text-left text-[11px] font-medium uppercase tracking-wide text-foreground-faint"
                      dir="ltr"
                    >
                      Matched details
                    </p>
                    <p
                      className="mt-0.5 line-clamp-2 text-right font-arabic text-sm leading-7 text-foreground-muted"
                      dir="rtl"
                      lang="ar"
                    >
                      {result.matchedDetails.map((detail, index) => (
                        <span key={`${detail}-${index}`}>
                          {index > 0 ? ' · ' : null}
                          {highlightedName(cleanNarratorName(detail), true)}
                        </span>
                      ))}
                    </p>
                  </div>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-foreground-faint">
                  <span>Vol. {result.volumeNumber}</span>
                  <span>·</span>
                  <span>
                    {result.startPage === result.endPage
                      ? `p. ${result.startPage}`
                      : `pp. ${result.startPage}-${result.endPage}`}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface-2">
              <Search className="h-5 w-5 text-foreground-faint" />
            </div>
            <h3 className="text-base font-medium text-foreground">No narrators found</h3>
            <p className="mt-1 text-sm text-foreground-muted">
              Try a shorter {queryIsArabic ? 'Arabic name' : 'English spelling'} or a known alias.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
