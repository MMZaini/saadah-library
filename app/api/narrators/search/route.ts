import { NextRequest, NextResponse } from 'next/server'
import { searchNarrators } from '@/lib/data/rijal-server-repository'
import { MIN_NARRATOR_QUERY_LENGTH } from '@/lib/data/rijal-types'
import { normalizeSearchModes } from '@/lib/search-utils'

// Narrator names are short; anything longer is not a name and would only make
// the per-entry scan expensive.
const MAX_QUERY_LENGTH = 200

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const query = (searchParams.get('q') ?? '').slice(0, MAX_QUERY_LENGTH)
    const limit = Number(searchParams.get('limit') ?? 50)
    const modes = normalizeSearchModes(searchParams.get('mode')?.split(','))

    // Same minimum the client enforces: shorter queries match most of the index,
    // so they get the empty result shape (with metadata) instead of a full scan.
    const searchable = query.trim().length >= MIN_NARRATOR_QUERY_LENGTH ? query : ''
    const response = await searchNarrators({ query: searchable, limit, modes })
    return NextResponse.json(response, {
      // The ranking version supplied by the client is part of the URL, so a
      // ranking change cannot reuse an older response. Browsers must still
      // revalidate across reloads; the CDN may cache a versioned query.
      headers: {
        'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=86400',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Narrator search failed', results: [], total: 0 },
      { status: 500 },
    )
  }
}
