'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

/** What a reading page tells the TopBar breadcrumb about itself. */
export interface ChapterInfo {
  /** Shown as "Vol. N" for multi-volume books; null for single-volume books. */
  volumeId: number | null
  chapter: string
}

interface ChapterContextType {
  chapterInfo: ChapterInfo | null
  setChapterInfo: (info: ChapterInfo | null) => void
}

const ChapterContext = createContext<ChapterContextType | undefined>(undefined)

export function ChapterProvider({ children }: { children: ReactNode }) {
  const [chapterInfo, setChapterInfo] = useState<ChapterInfo | null>(null)
  const value = useMemo(() => ({ chapterInfo, setChapterInfo }), [chapterInfo])

  return <ChapterContext.Provider value={value}>{children}</ChapterContext.Provider>
}

export function useChapter() {
  const context = useContext(ChapterContext)
  if (!context) {
    throw new Error('useChapter must be used within ChapterProvider')
  }
  return context
}
