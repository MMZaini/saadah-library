import { NextRequest, NextResponse } from 'next/server'
import { getLocalRandomHadith } from '@/lib/data/server-repository'

// Serves one random hadith using the dataset's precomputed random.json refs,
// so clients don't have to download a multi-MB volume to show a single entry.
// `?book=` takes one id or a comma-separated list (e.g. every volume of a work).
export async function GET(request: NextRequest) {
  const bookIds = (request.nextUrl.searchParams.get('book') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)

  try {
    const hadith = await getLocalRandomHadith(bookIds)
    return NextResponse.json(hadith, {
      // Every response is different by design.
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.warn('[api/random] request failed:', error)
    return NextResponse.json(
      { error: bookIds.length ? 'No hadiths available for that book' : 'No hadiths available' },
      { status: 404 },
    )
  }
}
