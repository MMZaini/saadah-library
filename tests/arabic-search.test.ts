import { describe, expect, it } from 'vitest'
import {
  containsArabic,
  flexibleArabicWordMatch,
  generateArabicWordVariants,
  getHighlightSegments,
  getWordSynonyms,
  isArabicQuery,
  matchesSearchMode,
  normalizeArabic,
  normalizeEnglishForSearch,
  stemEnglishWord,
} from '../lib/search-utils'
import { normalizeArabic as normalizeArabicForReleaseBuild } from '../scripts/data/shared.mjs'

describe('containsArabic / isArabicQuery', () => {
  it('detects Arabic characters anywhere in the text', () => {
    expect(containsArabic('قال الإمام')).toBe(true)
    expect(containsArabic('mixed قال text')).toBe(true)
    expect(containsArabic('english only')).toBe(false)
    expect(containsArabic('')).toBe(false)
  })

  it('classifies queries by the share of Arabic characters', () => {
    expect(isArabicQuery('الصلاة')).toBe(true)
    expect(isArabicQuery('الصلاة prayer')).toBe(true) // > 30% Arabic
    expect(isArabicQuery('prayer')).toBe(false)
    expect(isArabicQuery('   ')).toBe(false)
    expect(isArabicQuery('')).toBe(false)
  })
})

describe('normalizeArabic', () => {
  it('strips diacritics and tatweel', () => {
    expect(normalizeArabic('مُحَمَّـد')).toBe('محمد')
  })

  it('normalizes alef variants to bare alef', () => {
    expect(normalizeArabic('أإآٱ')).toBe('اااا')
  })

  it('normalizes taa marbuta to ha and alef maqsura to ya', () => {
    expect(normalizeArabic('الصلاة')).toBe('الصلاه')
    expect(normalizeArabic('موسى')).toBe('موسي')
  })

  it('folds hamza carriers to their carrier letter, as the release generator does', () => {
    expect(normalizeArabic('مؤمن')).toBe('مومن')
    expect(normalizeArabic('سائل')).toBe('سايل')
    expect(normalizeArabic('شيء')).toBe('شيء')
  })

  it('turns punctuation into word breaks and collapses whitespace', () => {
    expect(normalizeArabic('قال،  ثم؛   قال؟')).toBe('قال ثم قال')
    expect(normalizeArabic('قال:رسول الله (عليه السلام).')).toBe('قال رسول الله عليه السلام')
    expect(normalizeArabic('﴿الحمد لله﴾')).toBe('الحمد لله')
  })

  it('returns empty string for null/undefined/empty input', () => {
    expect(normalizeArabic(null)).toBe('')
    expect(normalizeArabic(undefined)).toBe('')
    expect(normalizeArabic('')).toBe('')
  })
})

describe('Arabic morphology helpers', () => {
  it('generates definite-article and prefix variants', () => {
    const variants = generateArabicWordVariants('الصلاه')
    expect(variants).toContain('صلاه')

    const withArticle = generateArabicWordVariants('صلاه')
    expect(withArticle).toContain('الصلاه')
  })

  it('passes non-Arabic words through unchanged', () => {
    expect(generateArabicWordVariants('prayer')).toEqual(['prayer'])
  })

  it('matches words through prefixes in flexible mode', () => {
    // Text has the word with the definite article; query without it.
    expect(flexibleArabicWordMatch('ان الصلاه عمود الدين', 'صلاه')).toBe(true)
    expect(flexibleArabicWordMatch('ان الصلاه عمود الدين', 'زكاه')).toBe(false)
    expect(flexibleArabicWordMatch('', 'صلاه')).toBe(false)
  })
})

describe('matchesSearchMode with Arabic queries', () => {
  const text = 'إِنَّ ٱلصَّلَاةَ عَمُودُ ٱلدِّينِ'

  it('matches exact phrases against normalized Arabic text', () => {
    expect(matchesSearchMode({ query: 'الصلاة عمود', mode: 'exactPhrase', arabicText: text })).toBe(
      true,
    )
    expect(matchesSearchMode({ query: 'عمود الصلاة', mode: 'exactPhrase', arabicText: text })).toBe(
      false,
    )
  })

  it('matches exact words in any order', () => {
    expect(matchesSearchMode({ query: 'الدين الصلاة', mode: 'exactWords', arabicText: text })).toBe(
      true,
    )
  })

  it('ignores the englishText field for Arabic queries', () => {
    expect(
      matchesSearchMode({
        query: 'الصلاة',
        mode: 'exactPhrase',
        englishText: 'prayer',
        arabicText: '',
      }),
    ).toBe(false)
  })
})

describe('English normalization and stemming', () => {
  it('strips diacritics and lowercases English transliterations', () => {
    expect(normalizeEnglishForSearch('Al-Kāfi ṢADŪQ')).toBe('al-kafi saduq')
    expect(normalizeEnglishForSearch('Ja‘far’s')).toBe("ja'far's")
    expect(normalizeEnglishForSearch(null)).toBe('')
  })

  it('stems plurals, verb forms and comparatives', () => {
    expect(stemEnglishWord('prayers')).toContain('prayer')
    expect(stemEnglishWord('carried')).toContain('carry')
    expect(stemEnglishWord('running')).toContain('run')
    expect(stemEnglishWord('narrations')).toContain('narration')
  })

  it('handles irregular plurals', () => {
    expect(stemEnglishWord('men')).toContain('man')
    expect(stemEnglishWord('people')).toContain('person')
  })

  it('leaves very short words untouched', () => {
    expect(stemEnglishWord('as')).toEqual(['as'])
  })
})

describe('Islamic-term synonyms', () => {
  it('is symmetric for the core worship terms', () => {
    expect(getWordSynonyms('prayer')).toContain('salah')
    expect(getWordSynonyms('salah')).toContain('prayer')
    expect(getWordSynonyms('PRAYER')).toContain('salah') // case-insensitive
    expect(getWordSynonyms('table')).toEqual([])
  })
})

describe('normalizeArabic agrees with the release generator', () => {
  // The server matches queries against search shards whose Arabic text was
  // pre-normalised at build time, while the client re-filters raw text. Both
  // stages must reach the same normal form or the server silently drops hits.
  const samples = [
    'قَالَ رَسُولُ اللَّهِ (صَلَّى اللَّهُ عَلَيْهِ وَآلِهِ): الْمُؤْمِنُ مِرْآةُ أَخِيهِ',
    'سَأَلْتُ أَبَا عَبْدِ اللَّهِ عَنِ السَّائِلِ، فَقَالَ؛ نَعَمْ؟',
    // Decomposed hamza/madda above (combining U+0654 / U+0653)
    'مؤمن آمن',
    '٦ـ محمّد بن يحيى عن أحمد بن محمّد. ﴿الحمد لله﴾',
    'رَضِیتُ بِاللَّهِ رَبّاً کَانَ',
    // Stray spacing accents that NFKD splits into a space + combining mark
    '¸\n837 - وَ رَوَى زُرَارَةُ ´فقال',
  ]

  it('normalizing raw text equals normalizing generator output', () => {
    for (const sample of samples) {
      expect(normalizeArabic(normalizeArabicForReleaseBuild(sample))).toBe(normalizeArabic(sample))
    }
  })

  it('matches hamza-carrier queries against pre-normalised shard text', () => {
    const shardText = normalizeArabicForReleaseBuild('قَالَ الْمُؤْمِنُ لِلسَّائِلِ')
    expect(matchesSearchMode({ query: 'المؤمن', mode: 'exactPhrase', arabicText: shardText })).toBe(
      true,
    )
    expect(
      matchesSearchMode({ query: 'السائل', mode: 'flexibleMatching', arabicText: shardText }),
    ).toBe(true)
  })

  it('matches exact words that sit next to punctuation', () => {
    const text = 'قال: رسول الله (عليه السلام) قال.'
    expect(matchesSearchMode({ query: 'قال', mode: 'exactWords', arabicText: text })).toBe(true)
    expect(matchesSearchMode({ query: 'قال رسول', mode: 'exactPhrase', arabicText: text })).toBe(
      true,
    )
    expect(matchesSearchMode({ query: 'السلام', mode: 'exactWords', arabicText: text })).toBe(true)
  })
})

describe('Arabic highlighting around punctuation', () => {
  it('highlights a word glued to punctuation without swallowing it', () => {
    expect(getHighlightSegments('قال:رسول الله (عليه السلام)', 'رسول')).toEqual([
      { text: 'قال:', highlight: false },
      { text: 'رسول', highlight: true },
      { text: ' الله (عليه السلام)', highlight: false },
    ])
    expect(getHighlightSegments('فقال(عليه السلام):', 'عليه')).toEqual([
      { text: 'فقال(', highlight: false },
      { text: 'عليه', highlight: true },
      { text: ' السلام):', highlight: false },
    ])
  })

  it('keeps diacritics inside the highlighted word', () => {
    expect(getHighlightSegments('قَالَ: الْمُؤْمِنُ مِرْآةُ', 'المؤمن')).toEqual([
      { text: 'قَالَ: ', highlight: false },
      { text: 'الْمُؤْمِنُ', highlight: true },
      { text: ' مِرْآةُ', highlight: false },
    ])
  })
})
