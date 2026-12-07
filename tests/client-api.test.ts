// Unit tests for the client-side data layer (lib/api.ts) with a mocked fetch.
// The module keeps session caches at module scope, so every test re-imports a
// fresh copy via vi.resetModules().
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookInfo, Hadith } from '../lib/api'

type FetchMock = ReturnType<typeof vi.fn>

const MANIFEST_URL = '/data/thaqalayn/current/manifest.json'

function jsonResponse(data: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    statusText: ok ? 'OK' : 'Error',
    json: async () => data,
  }
}

function makeHadith(overrides: Partial<Hadith>): Hadith {
  return {
    _id: 'x',
    id: 1,
    bookId: 'Test-Book',
    book: 'Test Book',
    category: 'Category A',
    categoryId: '1',
    chapter: 'Chapter One',
    author: '',
    translator: '',
    englishText: 'When Allah created the intellect',
    arabicText: 'لما خلق الله العقل',
    majlisiGrading: '',
    URL: '',
    volume: 1,
    frenchText: '',
    mohseniGrading: '',
    behbudiGrading: '',
    chapterInCategoryId: 1,
    thaqalaynSanad: '',
    thaqalaynMatn: '',
    gradingsFull: [],
    __v: 0,
    ...overrides,
  }
}

function makeBook(bookId: string, idRangeMin: number, idRangeMax: number): BookInfo {
  return {
    bookId,
    BookName: bookId,
    author: '',
    idRangeMin,
    idRangeMax,
    bookDescription: '',
    bookCover: '',
    englishName: bookId,
    translator: '',
    volume: 1,
  }
}

/** Route fetch calls by URL substring. Unrouted URLs 404. */
function installFetch(routes: Record<string, unknown>): FetchMock {
  const mock = vi.fn(async (input: string | URL) => {
    const url = String(input)
    for (const [fragment, data] of Object.entries(routes)) {
      if (url.includes(fragment)) return jsonResponse(data)
    }
    return jsonResponse({ error: 'not found' }, false, 404)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

async function freshApi() {
  vi.resetModules()
  return import('../lib/api')
}

const originalBasePath = process.env.NEXT_PUBLIC_BASE_PATH

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_BASE_PATH
})

afterEach(() => {
  vi.unstubAllGlobals()
  if (originalBasePath === undefined) {
    delete process.env.NEXT_PUBLIC_BASE_PATH
  } else {
    process.env.NEXT_PUBLIC_BASE_PATH = originalBasePath
  }
})

describe('dataset version resolution', () => {
  it('resolves runtime URLs through the current manifest version', async () => {
    const fetchMock = installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/data/thaqalayn/v-test/runtime/books.json': [makeBook('Book-A', 1, 10)],
    })

    const { thaqalaynApi } = await freshApi()
    const books = await thaqalaynApi.getAllBooks()

    expect(books).toHaveLength(1)
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/data/thaqalayn/v-test/runtime/books.json')
  })

  it('fails without memoizing when the manifest cannot be loaded, so a retry can succeed', async () => {
    let manifestUp = false
    const mock = vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.includes(MANIFEST_URL)) {
        return manifestUp ? jsonResponse({ version: 'v-test' }) : jsonResponse(null, false, 503)
      }
      if (url.includes('/data/thaqalayn/v-test/runtime/books.json')) {
        return jsonResponse([makeBook('Book-A', 1, 10)])
      }
      return jsonResponse(null, false, 404)
    })
    vi.stubGlobal('fetch', mock)

    const { thaqalaynApi } = await freshApi()
    await expect(thaqalaynApi.getAllBooks()).rejects.toThrow('manifest')

    manifestUp = true
    await expect(thaqalaynApi.getAllBooks()).resolves.toHaveLength(1)
  })

  it('prefixes runtime URLs with NEXT_PUBLIC_BASE_PATH', async () => {
    process.env.NEXT_PUBLIC_BASE_PATH = '/read'
    const fetchMock = installFetch({
      '/read/data/thaqalayn/current/manifest.json': { version: 'v-test' },
      '/read/data/thaqalayn/v-test/runtime/books.json': [],
    })

    const { thaqalaynApi } = await freshApi()
    await thaqalaynApi.getAllBooks()

    for (const call of fetchMock.mock.calls) {
      expect(String(call[0]).startsWith('/read/')).toBe(true)
    }
  })
})

describe('session caching', () => {
  it('fetches each artifact once per session', async () => {
    const fetchMock = installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/volumes/Book-A.json': [makeHadith({ bookId: 'Book-A' })],
    })

    const { thaqalaynApi } = await freshApi()
    await thaqalaynApi.getBookHadiths('Book-A')
    await thaqalaynApi.getBookHadiths('Book-A')
    await thaqalaynApi.getBookHadiths('Book-A')

    const volumeCalls = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes('/volumes/Book-A.json'),
    )
    expect(volumeCalls).toHaveLength(1)
  })

  it('does not poison the cache with a failed fetch — a retry can succeed', async () => {
    let failFirst = true
    const volume = [makeHadith({ bookId: 'Book-A' })]
    const mock = vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.includes(MANIFEST_URL)) return jsonResponse({ version: 'v-test' })
      if (url.includes('/volumes/Book-A.json')) {
        if (failFirst) {
          failFirst = false
          return jsonResponse(null, false, 503)
        }
        return jsonResponse(volume)
      }
      return jsonResponse(null, false, 404)
    })
    vi.stubGlobal('fetch', mock)

    const { thaqalaynApi } = await freshApi()
    await expect(thaqalaynApi.getBookHadiths('Book-A')).rejects.toThrow('Local data error')
    // Give the module's cache-cleanup microtask a chance to run.
    await new Promise((resolve) => setTimeout(resolve, 0))
    await expect(thaqalaynApi.getBookHadiths('Book-A')).resolves.toEqual(volume)
  })
})

describe('hadith lookup', () => {
  it('finds a specific hadith by id and throws when missing', async () => {
    installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/volumes/Book-A.json': [makeHadith({ id: 7, bookId: 'Book-A' })],
    })

    const { thaqalaynApi } = await freshApi()
    const hadith = await thaqalaynApi.getSpecificHadith('Book-A', 7)
    expect(hadith.id).toBe(7)

    await expect(thaqalaynApi.getSpecificHadith('Book-A', 999)).rejects.toThrow(
      'No hadith 999 in Book-A',
    )
  })

  it('uses id ranges to fetch only the likely volume across a multi-volume book', async () => {
    const fetchMock = installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/books.json': [makeBook('Vol-1', 1, 100), makeBook('Vol-2', 101, 200)],
      '/volumes/Vol-1.json': [makeHadith({ id: 50, bookId: 'Vol-1' })],
      '/volumes/Vol-2.json': [makeHadith({ id: 150, bookId: 'Vol-2' })],
    })

    const { thaqalaynApi } = await freshApi()
    const hadith = await thaqalaynApi.findHadithAcrossBooks(['Vol-1', 'Vol-2'], 150)

    expect(hadith?.bookId).toBe('Vol-2')
    const volumeUrls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.includes('/volumes/'))
    expect(volumeUrls).toEqual(['/data/thaqalayn/v-test/runtime/volumes/Vol-2.json'])
  })

  it('falls back to out-of-range volumes so a hadith is never missed', async () => {
    installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/books.json': [makeBook('Vol-1', 1, 100), makeBook('Vol-2', 101, 200)],
      // The hadith actually lives in Vol-1 despite being outside its declared range.
      '/volumes/Vol-1.json': [makeHadith({ id: 350, bookId: 'Vol-1' })],
      '/volumes/Vol-2.json': [makeHadith({ id: 150, bookId: 'Vol-2' })],
    })

    const { thaqalaynApi } = await freshApi()
    const hadith = await thaqalaynApi.findHadithAcrossBooks(['Vol-1', 'Vol-2'], 350)
    expect(hadith?.bookId).toBe('Vol-1')
  })

  it('returns null when the hadith exists in no volume', async () => {
    installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/books.json': [makeBook('Vol-1', 1, 100)],
      '/volumes/Vol-1.json': [makeHadith({ id: 1, bookId: 'Vol-1' })],
    })

    const { thaqalaynApi } = await freshApi()
    expect(await thaqalaynApi.findHadithAcrossBooks(['Vol-1'], 42)).toBeNull()
  })
})

describe('volume-scoped helpers', () => {
  it('rejects out-of-range Al-Kāfi volume numbers', async () => {
    installFetch({ [MANIFEST_URL]: { version: 'v-test' } })
    const { alKafiApi } = await freshApi()

    expect(alKafiApi.getAlKafiVolumes()).toHaveLength(8)
    await expect(alKafiApi.getVolumeHadiths(0)).rejects.toThrow('between 1 and 8')
    await expect(alKafiApi.getVolumeHadiths(9)).rejects.toThrow('between 1 and 8')
  })
})

describe('chapter selection and cached reads', () => {
  it('peeks a volume synchronously only after it has finished loading', async () => {
    const volume = [makeHadith({ id: 1, bookId: 'Book-A' })]
    installFetch({ [MANIFEST_URL]: { version: 'v-test' }, '/volumes/Book-A.json': volume })

    const { thaqalaynApi } = await freshApi()
    expect(thaqalaynApi.peekBookHadiths('Book-A')).toBeUndefined()

    const loaded = await thaqalaynApi.getBookHadiths('Book-A')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(thaqalaynApi.peekBookHadiths('Book-A')).toBe(loaded)
    expect(thaqalaynApi.peekBookHadiths('Book-B')).toBeUndefined()
  })

  it('returns a chapter in id order', async () => {
    const { selectChapterHadiths } = await freshApi()
    const hadiths = [
      makeHadith({ id: 9, categoryId: '1', chapterInCategoryId: 0 }),
      makeHadith({ id: 3, categoryId: '1', chapterInCategoryId: 0 }),
      makeHadith({ id: 5, categoryId: '1', chapterInCategoryId: 1 }),
      makeHadith({ id: 4, categoryId: '2', chapterInCategoryId: 0 }),
    ]
    expect(selectChapterHadiths(hadiths, '1', 0).map((hadith) => hadith.id)).toEqual([3, 9])
  })

  it('filters chapter hadiths by category and chapter id', async () => {
    installFetch({
      [MANIFEST_URL]: { version: 'v-test' },
      '/volumes/Book-A.json': [
        makeHadith({ id: 1, categoryId: '1', chapterInCategoryId: 1 }),
        makeHadith({ id: 2, categoryId: '1', chapterInCategoryId: 2 }),
        makeHadith({ id: 3, categoryId: '2', chapterInCategoryId: 1 }),
      ],
    })

    const { bookApi } = await freshApi()
    const hadiths = await bookApi.getChapterHadiths('Book-A', '1', 2)
    expect(hadiths.map((hadith) => hadith.id)).toEqual([2])
  })
})
