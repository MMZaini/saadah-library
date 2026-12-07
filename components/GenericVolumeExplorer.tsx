'use client'

import { useState, useEffect } from 'react'
import { fetchRandomHadith, thaqalaynApi, Hadith } from '@/lib/api'
import HadithCard from './HadithCard'
import { cn } from '@/lib/utils'
import { makeVolumeOptions, getVolumeLabelForValue } from '@/lib/volume-utils'
import type { SelectedVolume } from '@/lib/volume-utils'
import { BookConfig } from '@/lib/books-config'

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

  const [randomHadith, setRandomHadith] = useState<Hadith | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const volumesList: string[] = bookConfig?.hasMultipleVolumes
    ? (bookConfig.volumes ?? [])
    : [bookConfig?.bookId].filter((x): x is string => !!x)
  const isMulti = !!bookConfig?.hasMultipleVolumes
  const volumeOptions = makeVolumeOptions(volumesList)
  const displayTitle = bookConfig?.englishName || bookConfig?.bookId || 'This Book'
  const volumesCount = (Array.isArray(volumesList) && volumesList.length) || 1

  const loadRandomHadithFromVolume = async (volume: SelectedVolume) => {
    setLoading(true)
    setError(null)
    setRandomHadith(null)

    try {
      let bookId: string
      if (volume === 'all') {
        const candidates = (volumesList || []).filter(Boolean)
        if (candidates.length === 0) throw new Error('No volumes available')
        bookId = candidates[Math.floor(Math.random() * candidates.length)]
      } else {
        bookId = String(volume)
      }

      let hadith: Hadith
      try {
        // Tiny API response instead of downloading the whole volume JSON.
        hadith = await fetchRandomHadith(bookId)
      } catch {
        // Fallback: pick locally from the (cached) volume payload.
        hadith = await thaqalaynApi.getRandomHadithFromBook(bookId)
      }

      setRandomHadith(hadith)
    } catch (err) {
      console.warn('Failed to load random hadith:', err)
      setError('Failed to load hadith from this volume')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // load initial random hadith for the first volume
    loadRandomHadithFromVolume(selectedVolume)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleVolumeSelect = (volume: SelectedVolume) => {
    if (selectedVolumeProp === undefined) setInternalSelectedVolume(volume)
    onSelectedVolumeChange?.(volume)
    loadRandomHadithFromVolume(volume)
  }

  return (
    <div className={cn('space-y-6', className)}>
      {/* Volume Selector */}
      <div className="rounded-xl border border-border bg-surface-1 p-6">
        <div className="mb-4 flex items-center gap-4">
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
            <h3 className="mb-1 text-lg font-bold text-foreground">
              {displayTitle} Volume Explorer
            </h3>
            <p className="text-sm text-foreground-muted">
              {displayTitle} consists of {volumesCount} volume{volumesCount === 1 ? '' : 's'}.
              Select a specific volume or &quot;All Volumes&quot; to explore random hadiths.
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
                    value={selectedVolume}
                    onChange={(e) =>
                      handleVolumeSelect(e.target.value === 'all' ? 'all' : e.target.value)
                    }
                    disabled={loading}
                    className={cn(
                      'appearance-none border border-border bg-background',
                      'rounded-lg px-4 py-2.5 pr-12 font-semibold text-foreground',
                      'transition-colors duration-200',
                      'focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-600/20',
                      'min-w-[130px] cursor-pointer hover:border-zinc-600/50',
                      loading && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    {volumeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>

                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                    <svg
                      className="h-4 w-4 text-foreground-muted"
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
            onClick={() => loadRandomHadithFromVolume(selectedVolume)}
            disabled={loading}
            className={cn(
              'rounded-lg bg-accent px-6 py-2.5 font-semibold text-accent-foreground',
              'transition-colors duration-200 hover:bg-accent/90',
              loading && 'cursor-not-allowed opacity-50',
            )}
          >
            {loading ? (
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"></div>
                Loading...
              </div>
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

      {loading && (
        <div className="border-theme bg-card shadow-soft rounded-xl border p-12">
          <div className="flex items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-foreground-muted"></div>
            <span className="text-muted ml-3">Loading hadith...</span>
          </div>
        </div>
      )}

      {!loading && !error && randomHadith && (
        <>
          <div className="flex items-center justify-center gap-2 text-sm text-foreground-muted">
            <div className="h-2 w-2 rounded-full bg-accent/60"></div>
            <span>
              Random hadith from{' '}
              {selectedVolume === 'all'
                ? `All ${displayTitle} Volumes`
                : `${displayTitle} ${getVolumeLabelForValue(volumesList, selectedVolume)}`}
            </span>
          </div>
          <HadithCard hadith={randomHadith} />
        </>
      )}
    </div>
  )
}
