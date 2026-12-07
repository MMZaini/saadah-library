'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RotateCcw, Shuffle } from 'lucide-react'
import { fetchRandomHadith } from '@/lib/api'
import { getHadithUrl } from '@/lib/hadith-urls'
import { withBasePath } from '@/lib/assets'
import { Button } from '@/components/ui/button'

// How long the "couldn't load" state stays on the button.
const FAILURE_NOTICE_MS = 4000

/**
 * "Take me somewhere" entry point: fetches one random hadith from the tiny
 * /api/random endpoint and navigates to its page. The spinner covers the
 * fetch and the navigation (a transition, so it clears if the navigation is
 * abandoned); a failure resets the button and says so briefly.
 */
export default function RandomHadithButton() {
  const router = useRouter()
  const [fetching, setFetching] = useState(false)
  const [navigating, startNavigation] = useTransition()
  const [failed, setFailed] = useState(false)
  const failureTimerRef = useRef<number | null>(null)
  const loading = fetching || navigating

  useEffect(() => {
    return () => {
      if (failureTimerRef.current) window.clearTimeout(failureTimerRef.current)
    }
  }, [])

  const handleClick = async () => {
    if (loading) return
    if (failureTimerRef.current) window.clearTimeout(failureTimerRef.current)
    setFailed(false)
    setFetching(true)
    try {
      const hadith = await fetchRandomHadith()
      const url = withBasePath(getHadithUrl(hadith))
      startNavigation(() => router.push(url))
    } catch (err) {
      console.warn('Random hadith failed:', err)
      setFailed(true)
      failureTimerRef.current = window.setTimeout(() => setFailed(false), FAILURE_NOTICE_MS)
    } finally {
      setFetching(false)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={handleClick}
        aria-disabled={loading}
        aria-busy={loading}
        className="gap-1.5"
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : failed ? (
          <RotateCcw className="h-3.5 w-3.5 text-destructive" />
        ) : (
          <Shuffle className="h-3.5 w-3.5" />
        )}
        {failed ? 'Try again' : 'Random hadith'}
      </Button>
      <span role="status" className="sr-only">
        {failed ? 'Could not load a random hadith.' : ''}
      </span>
    </>
  )
}
