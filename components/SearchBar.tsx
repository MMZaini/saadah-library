'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, Loader2, Clock, SlidersHorizontal, X } from 'lucide-react'
import { useSearchShortcuts } from '@/lib/use-search-shortcuts'
import { cn } from '@/lib/utils'

interface SearchBarProps {
  value: string
  /** Called on every input change and on history selection. Parent owns debouncing/searching. */
  onChange: (value: string) => void
  placeholder?: string
  isSearching?: boolean
  showFilterButton?: boolean
  filtersOpen?: boolean
  onFilterClick?: () => void
  /** Tailwind classes for the outer container (e.g. its width). */
  className?: string
}

/**
 * The persistent search field in the TopBar; each page decides what the query
 * means. Owns the input ref, keyboard shortcuts (Ctrl+K / "/"), and the
 * recent-search history dropdown so pages only wire value + onChange.
 */
export default function SearchBar({
  value,
  onChange,
  placeholder = 'Search hadith…',
  isSearching = false,
  showFilterButton = false,
  filtersOpen = false,
  onFilterClick,
  className,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { history, addToHistory, refreshHistory, clearHistory } = useSearchShortcuts(inputRef)
  const [showHistory, setShowHistory] = useState(false)
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Advertise the keyboard shortcut only where a keyboard is likely (pointer
  // devices). Computed after mount so SSR markup stays stable.
  const [showShortcutHint, setShowShortcutHint] = useState(false)

  useEffect(() => {
    if (typeof window.matchMedia === 'function') {
      setShowShortcutHint(window.matchMedia('(hover: hover) and (pointer: fine)').matches)
    }
  }, [])

  useEffect(
    () => () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
    },
    [],
  )

  const displayPlaceholder =
    showShortcutHint && !placeholder.includes('Ctrl') ? `${placeholder}  (Ctrl+K)` : placeholder

  const handleChange = (next: string) => {
    setShowHistory(false)
    onChange(next)
  }

  return (
    <div className={className} role="search">
      <div className="relative">
        {/* Fixed height: the clear / filter buttons must never change the bar's size. */}
        <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-1 px-2.5 transition-colors focus-within:border-foreground-faint focus-within:ring-1 focus-within:ring-foreground-faint/40">
          <Search className="h-4 w-4 shrink-0 text-foreground-faint" />
          <input
            ref={inputRef}
            placeholder={displayPlaceholder}
            aria-label={placeholder}
            enterKeyHint="search"
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            onFocus={() => {
              if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
              if (!value) {
                refreshHistory()
                setShowHistory(true)
              }
            }}
            onBlur={() => {
              if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
              blurTimerRef.current = setTimeout(() => setShowHistory(false), 200)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (value.trim()) addToHistory(value.trim())
                setShowHistory(false)
                // Close the on-screen keyboard on phones; keep focus on desktop.
                if (
                  typeof window.matchMedia === 'function' &&
                  window.matchMedia('(pointer: coarse)').matches
                ) {
                  inputRef.current?.blur()
                }
              }
              if (e.key === 'Escape') {
                setShowHistory(false)
                inputRef.current?.blur()
              }
            }}
            className="w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-foreground-faint"
          />
          {isSearching && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-foreground-muted" />
          )}
          {value && (
            <button
              type="button"
              aria-label="Clear search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                handleChange('')
                inputRef.current?.focus()
              }}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-foreground-faint transition-colors hover:bg-surface-2 hover:text-foreground-muted"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {showFilterButton && (
            <button
              type="button"
              aria-label={filtersOpen ? 'Close hadith filters' : 'Open hadith filters'}
              aria-pressed={filtersOpen}
              title={filtersOpen ? 'Close hadith filters' : 'Hadith filters'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onFilterClick}
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded border transition-colors',
                filtersOpen
                  ? 'border-accent bg-accent text-accent-foreground'
                  : 'border-border text-foreground-faint hover:bg-surface-2 hover:text-foreground-muted',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Search history dropdown */}
        {showHistory && history.length > 0 && (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-border bg-surface-1 shadow-lg">
            <div className="flex items-center justify-between px-3 py-1.5">
              <span className="text-xs font-medium text-foreground-muted">Recent searches</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={clearHistory}
                className="text-xs text-foreground-faint transition-colors hover:text-foreground-muted"
              >
                Clear
              </button>
            </div>
            {history.map((q) => (
              <button
                key={q}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleChange(q)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-surface-2"
              >
                <Clock className="h-3 w-3 shrink-0 text-foreground-faint" />
                <span className="truncate">{q}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
