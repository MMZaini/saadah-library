'use client'

import { useEffect } from 'react'

export const SITE_TITLE = 'Saadah Library'

// The most recently mounted title owner. Only it re-asserts its title, so two
// mounted owners can never fight over document.title.
let currentOwner: symbol | null = null

/**
 * Sets the tab title for a client-rendered page once its content is known
 * (`null` leaves the title alone, e.g. while loading). On cleanup the previous
 * title comes back — but only if the title is still ours, so it can't clobber
 * the title the next page has already set.
 */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    if (!title) return
    const owner = Symbol(title)
    currentOwner = owner
    const previous = document.title
    const next = `${title} · ${SITE_TITLE}`
    document.title = next

    // Next.js renders the layout's metadata <title> as well, and on a full page
    // load (or a streamed navigation) that commit can land after this effect and
    // reset the title. Re-assert ours for as long as this page is mounted.
    const observer = new MutationObserver(() => {
      if (currentOwner === owner && document.title !== next) document.title = next
    })
    observer.observe(document.head, { subtree: true, childList: true, characterData: true })

    return () => {
      observer.disconnect()
      if (currentOwner === owner) currentOwner = null
      if (document.title === next) document.title = previous
    }
  }, [title])
}
