'use client'

import { useEffect, useCallback, useState, RefObject } from 'react'

const HISTORY_KEY = 'saadah-search-history'
const MAX_HISTORY = 10

/**
 * Retrieves search history from localStorage
 */
function getHistory(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
      : []
  } catch {
    return []
  }
}

const MIN_HISTORY_LENGTH = 3

/**
 * Saves a query to search history (most recent first, deduped, max 10).
 * Exported so the search hooks can record queries when a search actually
 * runs — the app searches live on debounce, so waiting for an Enter press
 * would leave the history empty for most users. Because of that, a query that
 * extends (or is a prefix of) the most recent entry replaces it instead of
 * being added, so typing "salat" in bursts stores one entry, not "sal", "sala"…
 */
export function saveSearchToHistory(query: string) {
  const trimmed = query.trim()
  if (typeof window === 'undefined' || trimmed.length < MIN_HISTORY_LENGTH) return
  try {
    const prev = getHistory()
    const lower = trimmed.toLowerCase()
    const latest = prev[0]?.trim().toLowerCase()
    const continuesLatest =
      latest !== undefined && (lower.startsWith(latest) || latest.startsWith(lower))
    const rest = (continuesLatest ? prev.slice(1) : prev).filter(
      (q) => q.trim().toLowerCase() !== lower,
    )
    const updated = [trimmed, ...rest].slice(0, MAX_HISTORY)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated))
  } catch {
    // Storage full or unavailable
  }
}

/**
 * Hook for keyboard shortcuts and search history.
 *
 * - Ctrl+K / Cmd+K or "/" focuses the search input
 * - Saves submitted queries to localStorage history
 * - Returns recent history for dropdown display
 */
export function useSearchShortcuts(inputRef: RefObject<HTMLInputElement | null>) {
  const [history, setHistory] = useState<string[]>([])

  // Load history on mount
  useEffect(() => {
    setHistory(getHistory())
  }, [])

  // Keyboard shortcut: Ctrl+K or "/" to focus search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null
      const isInput =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"]') !== null)
      const hasModifier = e.ctrlKey || e.altKey || e.metaKey

      // "/" only triggers on its own, outside inputs and open dialogs
      if (e.key === '/' && !hasModifier && !isInput && !document.querySelector('[role="dialog"]')) {
        e.preventDefault()
        inputRef.current?.focus()
        return
      }

      // Ctrl+K / Cmd+K works from anywhere
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [inputRef])

  const addToHistory = useCallback((query: string) => {
    saveSearchToHistory(query)
    setHistory(getHistory())
  }, [])

  // Entries can be written outside this hook instance (the live-search hook
  // records queries as they run), so callers re-read before showing the list.
  const refreshHistory = useCallback(() => {
    setHistory(getHistory())
  }, [])

  const clearHistory = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(HISTORY_KEY)
    }
    setHistory([])
  }, [])

  return { history, addToHistory, refreshHistory, clearHistory }
}
