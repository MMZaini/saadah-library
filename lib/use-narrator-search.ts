'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { debounce } from '@/lib/performance'
import { useSearch } from '@/lib/search-context'
import type {
  NarratorEntry,
  NarratorSearchResponse,
  NarratorSearchResult,
} from '@/lib/data/rijal-types'

/** Shorter queries match most of the index, so they aren't sent at all. */
export const MIN_NARRATOR_QUERY_LENGTH = 2

/** Matches Tailwind `lg`: the width where results and entry sit side by side. */
const SPLIT_VIEW_MEDIA = '(min-width: 1024px)'

export function isSplitNarratorView(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(SPLIT_VIEW_MEDIA).matches
  )
}

interface UseNarratorSearchResult {
  /** False until this page has restored its own query (first render only). */
  ready: boolean
  query: string
  setQuery: (q: string) => void
  results: NarratorSearchResult[]
  selected: NarratorEntry | null
  selectedId: string | null
  total: number
  metadata: NarratorSearchResponse['metadata'] | null
  /** Search request failure (shown with the results). */
  error: string | null
  /** Entry request failure (shown in the entry pane). */
  detailError: string | null
  /** The query has text but is too short to search. */
  tooShort: boolean
  /** A search for the current query is pending or in flight. */
  isSearching: boolean
  isLoadingDetail: boolean
  selectNarrator: (id: string) => void
  clear: () => void
}

type SearchPayload = Pick<NarratorSearchResponse, 'results' | 'total' | 'metadata'>

// Session caches shared across remounts of the page. The endpoints already send
// long Cache-Control headers; these add a synchronous, flicker-free hit (no
// network, no re-parse) for narrators and queries already seen this session.
const DETAIL_CACHE_LIMIT = 60
const SEARCH_CACHE_LIMIT = 80
// Increment whenever matching or ordering semantics change. Including the
// version in both cache keys prevents a Fast Refresh from reusing results
// produced by older client code, while including it in the request URL busts
// browser/CDN responses produced by an older server ranking implementation.
const NARRATOR_SEARCH_RANKING_VERSION = '6'
const detailCache = new Map<string, NarratorEntry>()
const searchCache = new Map<string, SearchPayload>()
const searchCacheKey = (trimmed: string) => `${NARRATOR_SEARCH_RANKING_VERSION}:${trimmed}`

// The last search and selection, so coming back to /narrators (e.g. Back from
// an entry page) shows what the reader left, even without ?q= in the URL.
let lastQuery = ''
let lastSelectedId: string | null = null

function remember<K, V>(cache: Map<K, V>, key: K, value: V, limit: number): void {
  cache.set(key, value)
  if (cache.size > limit) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
}

/**
 * Mirror the search (?q=) and the open entry (?id=) in the URL so a search can
 * be shared or refreshed. `undefined` leaves a parameter as it is. Uses
 * history.replaceState (App Router shallow update), and only while the
 * narrators page is the current route.
 */
function updateUrl({ q, id }: { q?: string | null; id?: string | null }) {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    if (!/\/narrators\/?$/.test(url.pathname)) return
    if (q !== undefined) {
      if (q) url.searchParams.set('q', q)
      else url.searchParams.delete('q')
    }
    if (id !== undefined) {
      if (id) url.searchParams.set('id', id)
      else url.searchParams.delete('id')
    }
    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, '', url)
    }
  } catch {
    // URL sync is best-effort; never let it break the search itself.
  }
}

export function useNarratorSearch(): UseNarratorSearchResult {
  const { query, setQuery, isSearching, setIsSearching, configurePlaceholder, configureFilters } =
    useSearch()
  const [results, setResults] = useState<NarratorSearchResult[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selected, setSelected] = useState<NarratorEntry | null>(null)
  const [total, setTotal] = useState(0)
  const [metadata, setMetadata] = useState<NarratorSearchResponse['metadata'] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  // The query the current `results` answer; until it matches the typed query
  // the list is pending (never a premature "No narrators found").
  const [resultsQuery, setResultsQuery] = useState<string | null>(null)
  // The shared TopBar query may still hold another page's text on the first
  // render; searches start only once this page has set its own query.
  const [initialized, setInitialized] = useState(false)
  const requestSeqRef = useRef(0)
  const detailSeqRef = useRef(0)
  // Entry to open with the next results (from ?id= or the last session state).
  const preferredIdRef = useRef<string | null>(null)

  useEffect(() => {
    configurePlaceholder('Search narrators…')
    configureFilters(false)
    return () => configureFilters(false)
  }, [configurePlaceholder, configureFilters])

  // Restore the query (and open entry) from the URL, else from this session.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const urlQuery = params.get('q')
    preferredIdRef.current = params.get('id') ?? (urlQuery === null ? lastSelectedId : null)
    setQuery(urlQuery ?? lastQuery)
    setInitialized(true)
  }, [setQuery])

  useEffect(() => {
    let cancelled = false
    async function loadMetadata() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/api/narrators/search`)
        const data = (await res.json()) as NarratorSearchResponse
        if (!cancelled && data.metadata) setMetadata(data.metadata)
      } catch {
        // Search still works without the metadata count in the header.
      }
    }
    void loadMetadata()
    return () => {
      cancelled = true
    }
  }, [])

  const resetSelection = useCallback(() => {
    detailSeqRef.current += 1
    setSelected(null)
    setSelectedId(null)
    setDetailError(null)
    setIsLoadingDetail(false)
  }, [])

  const fetchDetail = useCallback(async (id: string) => {
    const requestSeq = ++detailSeqRef.current
    setSelectedId(id)
    setDetailError(null)
    lastSelectedId = id
    updateUrl({ id })

    const cached = detailCache.get(id)
    if (cached) {
      setSelected(cached)
      setIsLoadingDetail(false)
      return
    }

    setIsLoadingDetail(true)
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/api/narrators/${encodeURIComponent(id)}`,
      )
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error || 'Narrator lookup failed')
      if (requestSeq !== detailSeqRef.current) return
      remember(detailCache, id, data as NarratorEntry, DETAIL_CACHE_LIMIT)
      setSelected(data)
    } catch {
      if (requestSeq !== detailSeqRef.current) return
      setSelected(null)
      setDetailError('Could not load this narrator entry. Please try again.')
    } finally {
      if (requestSeq === detailSeqRef.current) setIsLoadingDetail(false)
    }
  }, [])

  const applyResults = useCallback(
    (trimmed: string, payload: SearchPayload) => {
      setResultsQuery(trimmed)
      setResults(payload.results)
      setTotal(payload.total)
      setMetadata(payload.metadata)
      setError(null)
      lastQuery = trimmed
      updateUrl({ q: trimmed })

      // The entry pane only exists in the split view; on phones a result is
      // opened as its own page, so nothing is fetched until the reader picks one.
      const preferredId = preferredIdRef.current
      preferredIdRef.current = null
      const nextId = isSplitNarratorView() ? (preferredId ?? payload.results[0]?.id ?? null) : null
      if (nextId) {
        void fetchDetail(nextId)
      } else {
        resetSelection()
        lastSelectedId = null
        updateUrl({ id: null })
      }
    },
    [fetchDetail, resetSelection],
  )

  const runSearch = useMemo(
    () =>
      debounce(async (trimmed: string) => {
        const requestSeq = ++requestSeqRef.current
        try {
          const params = new URLSearchParams({
            q: trimmed,
            limit: '50',
            ranking: NARRATOR_SEARCH_RANKING_VERSION,
          })
          const res = await fetch(
            `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/api/narrators/search?${params.toString()}`,
          )
          const data = (await res.json()) as NarratorSearchResponse & { error?: string }
          if (!res.ok || data.error) throw new Error(data.error || 'Narrator search failed')
          if (requestSeq !== requestSeqRef.current) return

          const payload = { results: data.results, total: data.total, metadata: data.metadata }
          remember(searchCache, searchCacheKey(trimmed), payload, SEARCH_CACHE_LIMIT)
          applyResults(trimmed, payload)
        } catch {
          if (requestSeq !== requestSeqRef.current) return
          setResultsQuery(trimmed)
          setResults([])
          setTotal(0)
          resetSelection()
          setError('Narrator search failed. Please try again.')
        } finally {
          if (requestSeq === requestSeqRef.current) setIsSearching(false)
        }
      }, 250),
    [applyResults, resetSelection, setIsSearching],
  )

  // On unmount, drop pending work so a late response can't touch another page.
  useEffect(
    () => () => {
      runSearch.cancel()
      requestSeqRef.current += 1
      detailSeqRef.current += 1
      setIsSearching(false)
    },
    [runSearch, setIsSearching],
  )

  const trimmedQuery = query.trim()
  const tooShort = trimmedQuery.length > 0 && trimmedQuery.length < MIN_NARRATOR_QUERY_LENGTH
  const isPending =
    trimmedQuery.length >= MIN_NARRATOR_QUERY_LENGTH && trimmedQuery !== resultsQuery

  useEffect(() => {
    if (!initialized) return
    // Any response still in flight is for an older query now.
    requestSeqRef.current += 1

    if (trimmedQuery.length < MIN_NARRATOR_QUERY_LENGTH) {
      runSearch.cancel()
      setResultsQuery(null)
      setResults([])
      setTotal(0)
      setError(null)
      setIsSearching(false)
      resetSelection()
      lastQuery = trimmedQuery
      lastSelectedId = null
      updateUrl({ q: null, id: null })
      return
    }

    // A query already answered this session is applied at once, without the
    // debounce, so going back to it (or returning to the page) is instant.
    const cached = searchCache.get(searchCacheKey(trimmedQuery))
    if (cached) {
      runSearch.cancel()
      setIsSearching(false)
      applyResults(trimmedQuery, cached)
      return
    }

    setIsSearching(true)
    runSearch(trimmedQuery)
  }, [initialized, trimmedQuery, runSearch, applyResults, resetSelection, setIsSearching])

  const clear = useCallback(() => {
    // The query effect resets results, selection and the URL.
    setQuery('')
  }, [setQuery])

  return {
    ready: initialized,
    query,
    setQuery,
    results,
    selected,
    selectedId,
    total,
    metadata,
    error,
    detailError,
    tooShort,
    isSearching: isSearching || isPending,
    isLoadingDetail,
    selectNarrator: fetchDetail,
    clear,
  }
}
