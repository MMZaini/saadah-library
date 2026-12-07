'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigation } from './navigation-context'
import type { SelectedVolume } from './volume-utils'

// Where the reader was on a book page — explore view, volume, and the open
// categories of the chapter grid / tree view — kept per book in sessionStorage,
// so returning from a chapter lands them back in place (scroll included)
// instead of on volume 1 with everything collapsed.

export type ExploreView = 'structure' | 'chapters' | 'explorer'

interface StoredBrowseState {
  view?: ExploreView
  volume?: SelectedVolume
  /**
   * Open categories (chapter grid and tree view), for the volume they belong
   * to. Not `expanded`: that field predates default-open categories, and an
   * empty list in it meant "nothing restored", not "the reader closed them".
   */
  openCategories?: { volume: SelectedVolume; keys: string[] }
}

const STORAGE_PREFIX = 'saadah-book-browse:'
const VIEWS: readonly ExploreView[] = ['structure', 'chapters', 'explorer']

const isVolumeValue = (value: unknown): value is SelectedVolume =>
  typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))

function readState(key: string): StoredBrowseState {
  if (typeof window === 'undefined') return {}
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_PREFIX + key) ?? 'null')
    if (!parsed || typeof parsed !== 'object') return {}
    const state: StoredBrowseState = {}
    if (VIEWS.includes(parsed.view)) state.view = parsed.view
    if (isVolumeValue(parsed.volume)) state.volume = parsed.volume
    const open = parsed.openCategories
    if (open && isVolumeValue(open.volume) && Array.isArray(open.keys)) {
      state.openCategories = {
        volume: open.volume,
        keys: open.keys.filter((k: unknown): k is string => typeof k === 'string'),
      }
    }
    return state
  } catch {
    return {}
  }
}

function writeState(key: string, patch: StoredBrowseState) {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({ ...readState(key), ...patch }))
  } catch {
    // Storage full or unavailable — remembering the view is best-effort.
  }
}

const sameVolume = (a: SelectedVolume, b: SelectedVolume) => String(a) === String(b)

/** The saved open categories, if they were saved for `volume`. */
export function readExpandedCategories(key: string, volume: SelectedVolume): string[] | null {
  const open = readState(key).openCategories
  return open && sameVolume(open.volume, volume) ? open.keys : null
}

export function saveExpandedCategories(key: string, volume: SelectedVolume, keys: string[]) {
  writeState(key, { openCategories: { volume, keys } })
}

interface BrowseState {
  /** The storage key this state was restored for; null until restored. */
  key: string | null
  view: ExploreView
  volume: SelectedVolume
  /** A saved scroll position is waiting for the chapter grid to render. */
  restoringScroll: boolean
}

/**
 * View mode + selected volume for a book page, restored from sessionStorage
 * after mount (it can't be read during render without breaking hydration —
 * render the explore section only once `ready`), plus scroll restoration:
 * call `onContentReady` once the restored chapter grid has rendered and the
 * saved position is applied then, not while the page is still a spinner.
 *
 * `volumes` must be referentially stable (it's an effect dependency).
 * `exploreVisible`: false while search results replace the explore section —
 * the saved position then isn't the chapter grid's, so it's dropped.
 */
export function useBookBrowseState({
  storageKey,
  volumes,
  defaultVolume,
  exploreVisible,
}: {
  storageKey: string
  volumes: readonly (string | number)[]
  defaultVolume: SelectedVolume
  exploreVisible: boolean
}) {
  const { restoreScrollPosition, saveScrollPosition } = useNavigation()
  const [state, setState] = useState<BrowseState>({
    key: null,
    view: 'structure',
    volume: defaultVolume,
    restoringScroll: false,
  })
  const pendingScrollRef = useRef(0)

  useEffect(() => {
    const saved = readState(storageKey)
    const knownVolume =
      saved.volume !== undefined &&
      (saved.volume === 'all'
        ? volumes.length > 1
        : volumes.some((volume) => sameVolume(volume, saved.volume!)))
    // Scroll is only meaningful for the chapter grid; the other views reload
    // different content (a new random hadith, no selected chapter).
    const view = saved.view ?? 'structure'
    pendingScrollRef.current = view === 'structure' ? restoreScrollPosition() : 0
    setState({
      key: storageKey,
      view,
      volume: knownVolume ? saved.volume! : defaultVolume,
      restoringScroll: pendingScrollRef.current > 0,
    })
  }, [storageKey, volumes, defaultVolume, restoreScrollPosition])

  // Checked once restored: on the very first render the shared search query
  // may still be the previous page's, about to be reset.
  const ready = state.key === storageKey
  useEffect(() => {
    if (!ready || exploreVisible) return
    pendingScrollRef.current = 0
    setState((prev) => (prev.restoringScroll ? { ...prev, restoringScroll: false } : prev))
  }, [ready, exploreVisible])

  // Remember the scroll position for the way back. Tracked from scroll events
  // rather than read in the unmount cleanup: by then the next page may already
  // have scrolled the window to the top. Scrolls after the URL has changed are
  // the next page's, so they're ignored.
  useEffect(() => {
    const path = window.location.pathname
    let lastY = restoreScrollPosition(path) || window.scrollY
    const onScroll = () => {
      if (window.location.pathname === path) lastY = window.scrollY
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      saveScrollPosition(lastY, path)
    }
  }, [storageKey, restoreScrollPosition, saveScrollPosition])

  // A change of view or volume replaces the content the position belonged to.
  const setView = useCallback(
    (view: ExploreView) => {
      pendingScrollRef.current = 0
      setState((prev) => ({ ...prev, view, restoringScroll: false }))
      writeState(storageKey, { view })
    },
    [storageKey],
  )

  const setVolume = useCallback(
    (volume: SelectedVolume) => {
      pendingScrollRef.current = 0
      setState((prev) => ({ ...prev, volume, restoringScroll: false }))
      writeState(storageKey, { volume })
    },
    [storageKey],
  )

  const onContentReady = useCallback(() => {
    const y = pendingScrollRef.current
    pendingScrollRef.current = 0
    setState((prev) => (prev.restoringScroll ? { ...prev, restoringScroll: false } : prev))
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y))
  }, [])

  return {
    ready,
    view: state.view,
    setView,
    volume: ready ? state.volume : defaultVolume,
    setVolume,
    restoringScroll: ready && state.restoringScroll,
    onContentReady,
  }
}
