'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { bookApi, type Hadith } from './api'
import {
  initialExpandedCategories,
  loadBrowseStructure,
  type BrowseStructure,
} from './browse-structure'
import { readExpandedCategories, saveExpandedCategories } from './use-book-browse-state'
import type { SelectedVolume } from './volume-utils'

interface ChapterSelection {
  categoryKey: string
  chapterKey: string
}

interface PersistOptions {
  /** The book page's browse-state key (see useBookBrowseState). */
  key: string
  /** The selected volume value the open categories are saved under. */
  volume: SelectedVolume
}

/**
 * State for the two-pane "Tree View" browsers: the category → chapter tree of
 * the selected volume(s), open categories, and the selected chapter's hadiths.
 *
 * A chapter is identified by its structure keys (never its title — titles
 * repeat within a category) and loaded from its own volume only, filtered by
 * that volume's category id and chapter id — "All volumes" no longer
 * downloads every volume. Late responses (a previous selection, a previous
 * volume) are dropped. With `persist`, open categories are remembered per book
 * (shared with the chapter grid) and restored when the structure loads; with
 * nothing saved, a single-section book opens (see initialExpandedCategories).
 */
export function useChapterTree(targetVolumeIds: readonly string[], persist?: PersistOptions) {
  const [structure, setStructure] = useState<BrowseStructure>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedCategories, setExpandedCategoriesState] = useState<Set<string>>(new Set())
  // Mirrors the state so toggles in the same tick build on each other and the
  // saved value is computed outside a state updater.
  const expandedRef = useRef<Set<string>>(new Set())
  const [selection, setSelection] = useState<ChapterSelection | null>(null)
  const [chapterHadiths, setChapterHadiths] = useState<Hadith[]>([])
  const [loadingChapter, setLoadingChapter] = useState(false)
  const [chapterError, setChapterError] = useState<string | null>(null)
  // Bumped on every chapter request (and structure change); a response is
  // applied only if it still belongs to the latest one.
  const chapterRequestRef = useRef(0)

  // Joined so a new array with the same volumes doesn't reload.
  const volumesKey = targetVolumeIds.join(',')
  const persistKey = persist?.key
  const persistVolume = persist?.volume

  const setExpandedCategories = useCallback((next: Set<string>) => {
    expandedRef.current = next
    setExpandedCategoriesState(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    chapterRequestRef.current++
    setLoading(true)
    setError(null)
    setSelection(null)
    setChapterHadiths([])
    setLoadingChapter(false)
    setChapterError(null)
    // Open categories stay with the old tree (kept on screen, dimmed) until the
    // load replaces both: clearing them first would flash an open book shut.

    loadBrowseStructure(volumesKey ? volumesKey.split(',') : [])
      .then((loaded) => {
        if (cancelled) return
        setStructure(loaded)
        const saved =
          persistKey && persistVolume !== undefined
            ? readExpandedCategories(persistKey, persistVolume)
            : null
        setExpandedCategories(new Set(initialExpandedCategories(loaded, saved)))
      })
      .catch((err) => {
        if (cancelled) return
        console.warn('Failed to load book structure:', err)
        setStructure({})
        setError('Failed to load the book structure.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [volumesKey, persistKey, persistVolume, setExpandedCategories])

  const toggleCategory = useCallback(
    (categoryKey: string) => {
      const next = new Set(expandedRef.current)
      if (next.has(categoryKey)) next.delete(categoryKey)
      else next.add(categoryKey)
      setExpandedCategories(next)
      if (persistKey && persistVolume !== undefined) {
        saveExpandedCategories(persistKey, persistVolume, [...next])
      }
    },
    [persistKey, persistVolume, setExpandedCategories],
  )

  const selectChapter = async (categoryKey: string, chapterKey: string) => {
    const chapter = structure[categoryKey]?.chapters[chapterKey]
    if (!chapter) return

    const request = ++chapterRequestRef.current
    setSelection({ categoryKey, chapterKey })
    setChapterHadiths([])
    setChapterError(null)
    setLoadingChapter(true)

    try {
      const volumeId =
        chapter.bookId ?? (targetVolumeIds.length === 1 ? targetVolumeIds[0] : undefined)
      if (!volumeId) throw new Error(`Unknown volume for chapter ${chapterKey}`)
      const hadiths = await bookApi.getChapterHadiths(
        volumeId,
        chapter.categoryId,
        chapter.chapterInCategoryId,
      )
      if (request !== chapterRequestRef.current) return
      setChapterHadiths([...hadiths].sort((a, b) => a.id - b.id))
    } catch (err) {
      if (request !== chapterRequestRef.current) return
      console.warn('Failed to load chapter hadiths:', err)
      setChapterError('Failed to load this chapter.')
    } finally {
      if (request === chapterRequestRef.current) setLoadingChapter(false)
    }
  }

  const clearSelection = () => {
    chapterRequestRef.current++
    setSelection(null)
    setChapterHadiths([])
    setLoadingChapter(false)
    setChapterError(null)
  }

  const selectedCategory = selection ? structure[selection.categoryKey] : undefined
  const selectedChapter = selection ? selectedCategory?.chapters[selection.chapterKey] : undefined

  return {
    structure,
    loading,
    error,
    expandedCategories,
    toggleCategory,
    selection,
    selectedCategory,
    selectedChapter,
    selectChapter,
    clearSelection,
    chapterHadiths,
    loadingChapter,
    chapterError,
  }
}
