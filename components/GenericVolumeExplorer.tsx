'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { fetchRandomHadith, thaqalaynApi, Hadith } from '@/lib/api'
import HadithCard from './HadithCard'
import { cn } from '@/lib/utils'
import {
  makeVolumeOptions,
  getVolumeLabelForValue,
  parseVolumeValue,
  type SelectedVolume,
} from '@/lib/volume-utils'
import type { BookConfig } from '@/lib/books-config'

export default function GenericVolumeExplorer({
  bookConfig,
  className,
  selectedVolume: selectedVolumeProp,
  onSelectedVolumeChange,
}: {
  bookConfig: BookConfig
  className?: string
  selectedVolume?: SelectedVolume
  onSelectedVolumeChange?: (volume: SelectedVolume) => void
}) {
  const [internalSelectedVolume, setInternalSelectedVolume] = useState<SelectedVolume>(() => {
    if (bookConfig?.hasMultipleVolumes) return bookConfig?.volumes?.[0] ?? 'all'
    return bookConfig?.volumes?.[0] ?? bookConfig?.bookId ?? 'all'
  })
  const selectedVolume = selectedVolumeProp ?? internalSelectedVolume

  // The hadith on screen and the selection it was drawn from (the caption
  // describes the hadith shown, not a selection that's still loading).
  const [current, setCurrent] = useState<{ hadith: Hadith; volume: SelectedVolume } | null>(null)
  // Loads on mount, so start in the loading state rather than flashing empty.
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)

  const volumesList = useMemo<string[]>(
    () =>
      bookConfig?.hasMultipleVolumes
        ? (bookConfig.volumes ?? [])
        : [bookConfig?.bookId].filter((x): x is string => !!x),
    [bookConfig],
  )
  const isMulti = !!bookConfig?.hasMultipleVolumes
  const volumeOptions = makeVolumeOptions(volumesList)
  const displayTitle = bookConfig?.englishName || bookConfig?.bookId || 'This Book'
  const volumesCount = volumesList.length || 1

  const loadRandomHadithFromVolume = async (volume: SelectedVolume) => {
    const request = ++requestRef.current
    setLoading(true)
    setError(null)

    try {
      const volumeIds = volume === 'all' ? volumesList.filter(Boolean) : [String(volume)]
      if (volumeIds.length === 0) throw new Error('No volumes available')

      let hadith: Hadith
      try {
        // Tiny API response instead of downloading the whole volume JSON. With
        // several volumes the server pools them, so every hadith is equally
        // likely (picking a volume first over-represents the short ones).
        hadith = await fetchRandomHadith(volumeIds)
      } catch {
        // Fallback: pick locally from a (cached) volume payload.
        hadith = await thaqalaynApi.getRandomHadithFromBook(
          volumeIds[Math.floor(Math.random() * volumeIds.length)],
        )
      }

      if (request !== requestRef.current) return
      setCurrent({ hadith, volume })
    } catch (err) {
      if (request !== requestRef.current) return
      console.warn('Failed to load random hadith:', err)
      setError('Failed to load hadith from this volume')
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }

  useEffect(() => {
    // load initial random hadith for the current volume
    loadRandomHadithFromVolume(selectedVolume)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleVolumeSelect = (volume: SelectedVolume) => {
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(volume)
    onSelectedVolumeChange?.(volume)
    loadRandomHadithFromVolume(volume)
  }

  const selectionLabel = (volume: SelectedVolume) =>
    volume === 'all'
      ? `All ${displayTitle} Volumes`
      : `${displayTitle} ${getVolumeLabelForValue(volumesList, volume)}`

  return (
    <div className={cn('space-y-6', className)}>
      {/* Volume Selector */}
      <div className="rounded-xl border border-border bg-surface-1 p-6">
        <div className="mb-4 flex items-center gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2">
            <svg
              className="h-5 w-5 text-foreground-muted"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden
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
            <h3 className="mb-1 text-lg font-bold text-foreground">
              {isMulti ? `${displayTitle} Volume Explorer` : `${displayTitle} Random Hadith`}
            </h3>
            <p className="text-sm text-foreground-muted">
              {isMulti
                ? `${displayTitle} consists of ${volumesCount} volumes. Select a specific volume or "All Volumes" to explore random hadiths.`
                : `Explore random hadiths from ${displayTitle}.`}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            {isMulti ? (
              <>
                <label
                  htmlFor="volume-select"
                  className="whitespace-nowrap text-sm font-semibold text-foreground-muted"
                >
                  Volume:
                </label>
                <div className="relative">
                  <select
                    id="volume-select"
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
                    {volumeOptions.map((option) => (
                      <option key={String(option.value)} value={String(option.value)}>
                        {option.label}
                      </option>
                    ))}
                  </select>

                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                    <ChevronDown className="h-4 w-4 text-foreground-muted" aria-hidden />
                  </div>
                </div>
              </>
            ) : (
              <div className="text-sm font-semibold text-foreground-muted">
                Volume:{' '}
                <span className="font-medium">
                  {getVolumeLabelForValue(volumesList, volumeOptions[0]?.value)}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (!loading) loadRandomHadithFromVolume(selectedVolume)
            }}
            aria-disabled={loading}
            className={cn(
              'rounded-lg bg-accent px-6 py-2.5 font-semibold text-accent-foreground',
              'transition-colors duration-200 hover:bg-accent/90',
              loading && 'cursor-progress opacity-70',
            )}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent-foreground/30 border-t-accent-foreground"></span>
                Loading...
              </span>
            ) : (
              'New Hadith'
            )}
          </button>
        </div>
      </div>

      {/* Hadith Display */}
      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {/* Spinner only for the first hadith; later loads keep the current one
          on screen (dimmed) so the page height doesn't jump. */}
      {loading && !current && (
        <div className="shadow-soft rounded-xl border border-border bg-surface-1 p-12">
          <div className="flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
            <span className="ml-3 text-foreground-faint">Loading hadith...</span>
          </div>
        </div>
      )}

      {!error && current && (
        <div
          aria-busy={loading}
          className={cn(
            'space-y-6 transition-opacity',
            loading && 'pointer-events-none opacity-60',
          )}
        >
          <div className="flex items-center justify-center gap-2 text-sm text-foreground-muted">
            <div className="h-2 w-2 rounded-full bg-accent/60"></div>
            <span>Random hadith from {selectionLabel(current.volume)}</span>
          </div>
          <HadithCard
            key={current.hadith._id ?? `${current.hadith.bookId}-${current.hadith.id}`}
            hadith={current.hadith}
          />
        </div>
      )}
    </div>
  )
}
