'use client'

import { useEffect, useRef, useState } from 'react'
import { useBookmarks } from '@/lib/bookmarks-context'
import { useNarratorBookmarks } from '@/lib/narrator-bookmarks-context'
import { usePageSearch } from '@/lib/search-context'
import { useDocumentTitle } from '@/lib/use-document-title'
import BookmarksNarrations from '@/components/BookmarksNarrations'
import BookmarksNarrators from '@/components/BookmarksNarrators'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Bookmark, Download, Upload, UserSearch, ScrollText, X } from 'lucide-react'

type Tab = 'narrations' | 'narrators'

function DismissButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="shrink-0 rounded-sm p-0.5 text-foreground-muted transition-colors hover:text-foreground"
    >
      <X className="h-4 w-4" />
    </button>
  )
}

export default function BookmarksPage() {
  const { bookmarks, bookmarkCount, importBookmarks } = useBookmarks()
  const { narratorBookmarks, narratorBookmarkCount, importNarratorBookmarks } =
    useNarratorBookmarks()
  const { query: searchQuery, setQuery: setSearchQuery } = usePageSearch({
    placeholder: 'Search bookmarks…',
    resetKey: 'bookmarks',
  })
  useDocumentTitle('Bookmarks')
  const [activeTab, setActiveTab] = useState<Tab>('narrations')
  const [importMessage, setImportMessage] = useState<string | null>(null)
  const [importWarning, setImportWarning] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Held in a ref so a newer import can cancel the previous timer instead of
  // having it erase the newer message early.
  const messageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearMessageTimer = () => {
    if (messageTimerRef.current) {
      clearTimeout(messageTimerRef.current)
      messageTimerRef.current = null
    }
  }

  useEffect(() => clearMessageTimer, [])

  const clearMessages = () => {
    clearMessageTimer()
    setImportMessage(null)
    setImportWarning(null)
    setError(null)
  }

  const totalCount = bookmarkCount + narratorBookmarkCount

  const handleExportBookmarks = () => {
    clearMessages()
    try {
      const exportData = {
        version: '1.1',
        bookmarks: bookmarks.map((bookmark) => ({
          id: bookmark.id,
          bookId: bookmark.bookId,
          book: bookmark.book,
          category: bookmark.category,
          chapter: bookmark.chapter,
          volume: bookmark.volume,
          timestamp: bookmark.timestamp,
          preview: bookmark.preview,
          arabicPreview: bookmark.arabicPreview,
          notes: bookmark.notes || '',
        })),
        narratorBookmarks,
      }
      const dataStr = JSON.stringify(exportData, null, 2)
      const dataBlob = new Blob([dataStr], { type: 'application/json' })
      const url = URL.createObjectURL(dataBlob)

      const link = document.createElement('a')
      link.href = url
      link.download = `saadah-bookmarks-${new Date().toISOString().split('T')[0]}.json`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Failed to export bookmarks:', err)
      setError('Failed to export bookmarks. Please try again.')
    }
  }

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    clearMessages()
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const result = e.target?.result as string
        const data = JSON.parse(result)

        const hasHadiths = Array.isArray(data.bookmarks)
        const hasNarrators = Array.isArray(data.narratorBookmarks)
        if (!hasHadiths && !hasNarrators) {
          throw new Error('Invalid bookmark file format')
        }

        const plural = (count: number, noun: string) => `${count} ${noun}${count !== 1 ? 's' : ''}`
        const skipped = (duplicates: number, invalid = 0) => {
          const notes = [
            duplicates > 0 ? `${plural(duplicates, 'duplicate')} skipped` : '',
            invalid > 0 ? `${invalid} invalid entr${invalid !== 1 ? 'ies' : 'y'} skipped` : '',
          ].filter(Boolean)
          return notes.length > 0 ? ` (${notes.join(', ')})` : ''
        }

        const parts: string[] = []
        let warning: string | null = null
        if (hasHadiths) {
          const { imported, duplicates, invalid, dropped } = importBookmarks(data.bookmarks)
          parts.push(`${plural(imported, 'narration')}${skipped(duplicates, invalid)}`)
          if (dropped > 0) {
            warning = `Bookmarks are limited to 1000 narrations, so the ${dropped} oldest ${
              dropped !== 1 ? 'were' : 'was'
            } not kept. Remove some bookmarks to make room.`
          }
        }
        if (hasNarrators) {
          const { imported, duplicates } = importNarratorBookmarks(data.narratorBookmarks)
          parts.push(`${plural(imported, 'narrator')}${skipped(duplicates)}`)
        }

        setImportMessage(`Imported ${parts.join(' and ')}.`)
        setImportWarning(warning)
        messageTimerRef.current = setTimeout(() => {
          messageTimerRef.current = null
          setImportMessage(null)
        }, 5000)
      } catch (err) {
        console.error('Failed to import bookmarks:', err)
        setError('Failed to import bookmarks. Please check the file format and try again.')
      }
    }

    reader.readAsText(file)
    event.target.value = ''
  }

  const tabs: { value: Tab; label: string; count: number; icon: typeof ScrollText }[] = [
    { value: 'narrations', label: 'Narrations', count: bookmarkCount, icon: ScrollText },
    { value: 'narrators', label: 'Narrators', count: narratorBookmarkCount, icon: UserSearch },
  ]

  return (
    <div className="hadith-reading-container mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Bookmark className="h-5 w-5 text-bookmark" />
        <h1 className="text-xl font-bold text-foreground">Bookmarks</h1>
        {totalCount > 0 && <Badge variant="secondary">{totalCount}</Badge>}
      </div>

      {/* Action buttons */}
      <div className="mb-6 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
          <Upload className="mr-1.5 h-3.5 w-3.5" />
          Import
        </Button>
        {totalCount > 0 && (
          <Button variant="outline" size="sm" onClick={handleExportBookmarks}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export
          </Button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {/* Import success */}
      {importMessage && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/10 p-3"
        >
          <p className="flex-1 text-sm text-foreground">{importMessage}</p>
          <DismissButton label="Dismiss message" onClick={() => setImportMessage(null)} />
        </div>
      )}

      {/* Import warning (e.g. the bookmark cap dropped entries) */}
      {importWarning && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2 rounded-lg border border-bookmark/30 bg-bookmark/10 p-3"
        >
          <p className="flex-1 text-sm text-foreground">{importWarning}</p>
          <DismissButton label="Dismiss warning" onClick={() => setImportWarning(null)} />
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3"
        >
          <p className="flex-1 text-sm text-destructive">{error}</p>
          <DismissButton label="Dismiss error" onClick={() => setError(null)} />
        </div>
      )}

      {totalCount === 0 ? (
        <div className="py-16 text-center">
          <Bookmark className="mx-auto mb-3 h-12 w-12 text-foreground-faint" />
          <h2 className="mb-1 text-lg font-semibold text-foreground">No bookmarks yet</h2>
          <p className="text-sm text-foreground-muted">
            Bookmark hadiths as you read, or save narrators from their entry pages.
          </p>
        </div>
      ) : (
        <>
          {/* Tabs */}
          <div className="mb-6 inline-flex rounded-lg border border-border bg-surface-1 p-1">
            {tabs.map(({ value, label, count, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setActiveTab(value)}
                aria-pressed={activeTab === value}
                className={cn(
                  'flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors',
                  activeTab === value
                    ? 'bg-surface-2 text-foreground shadow-sm'
                    : 'text-foreground-muted hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
                <Badge
                  variant={activeTab === value ? 'secondary' : 'outline'}
                  className="tabular-nums"
                >
                  {count}
                </Badge>
              </button>
            ))}
          </div>

          {/* Sections — both stay mounted so switching tabs never re-fetches. */}
          <div className={activeTab === 'narrations' ? '' : 'hidden'}>
            <BookmarksNarrations
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery('')}
            />
          </div>
          <div className={activeTab === 'narrators' ? '' : 'hidden'}>
            <BookmarksNarrators
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery('')}
            />
          </div>
        </>
      )}
    </div>
  )
}
