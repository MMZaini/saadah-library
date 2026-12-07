'use client'

import { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react'
import { isQuotaExceededError } from './utils'
import {
  ARABIC_FONT_SCALE,
  ENGLISH_FONT_FAMILIES,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEP,
  REDUCED_MOTION_QUERY,
  SETTINGS_STORAGE_KEY,
  SIDE_BY_SIDE_QUERY,
  type EnglishFontFamily,
} from './settings-bootstrap'

// Check localStorage availability
const isLocalStorageAvailable = () => {
  try {
    if (typeof window === 'undefined') return false
    const test = '__localStorage_test__'
    localStorage.setItem(test, test)
    localStorage.removeItem(test)
    return true
  } catch {
    return false
  }
}

type Settings = {
  theme: 'dark' | 'light'
  arabicFontSize: number // slider percentage (100 = default). Actual CSS = value × 1.485
  englishFontSize: number // percentage (100 = 100% = default)
  englishFontFamily: EnglishFontFamily
  alwaysShowFullHadith: boolean // whether to show full hadith text by default
  defaultLanguage: 'english' | 'arabic' // which language to show on hadith open
  sideBySide: boolean // show Arabic and English together in two columns
  reduceMotion: boolean // whether to minimize non-essential UI motion
}

type SettingsContextType = {
  settings: Settings
  updateSettings: (settings: Partial<Settings>) => void
  isSettingsOpen: boolean
  toggleSettings: () => void
  resetFontSizes: () => void
  resetArabicFontSize: () => void
  resetEnglishFontSize: () => void
  isHydrated: boolean
}

const defaultSettings: Settings = {
  theme: 'dark',
  arabicFontSize: 100,
  englishFontSize: 100,
  englishFontFamily: 'inter', // Default to inter
  alwaysShowFullHadith: false, // false = collapsed by default (current behavior)
  defaultLanguage: 'english', // english = show English by default (new users)
  sideBySide: true, // on by default; persisted per-browser like other settings
  reduceMotion: false,
}

// Clamp to the slider's valid range and snap to its step; anything that isn't a
// finite number falls back to the default.
const sanitizeFontSize = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, value)) / FONT_SIZE_STEP) *
      FONT_SIZE_STEP
    : fallback

// Only accept known keys with the right types — saved data is untrusted (old
// versions, manual edits, other tabs) and must not be spread into state.
const sanitizeSettings = (parsed: unknown, fallback: Settings): Settings => {
  const raw: Record<string, unknown> =
    parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  const family = raw.englishFontFamily
  return {
    theme: 'dark', // Always force dark mode
    arabicFontSize: sanitizeFontSize(raw.arabicFontSize, defaultSettings.arabicFontSize),
    englishFontSize: sanitizeFontSize(raw.englishFontSize, defaultSettings.englishFontSize),
    englishFontFamily:
      typeof family === 'string' &&
      Object.prototype.hasOwnProperty.call(ENGLISH_FONT_FAMILIES, family)
        ? (family as EnglishFontFamily)
        : defaultSettings.englishFontFamily,
    alwaysShowFullHadith:
      typeof raw.alwaysShowFullHadith === 'boolean'
        ? raw.alwaysShowFullHadith
        : fallback.alwaysShowFullHadith,
    defaultLanguage:
      raw.defaultLanguage === 'english' || raw.defaultLanguage === 'arabic'
        ? raw.defaultLanguage
        : fallback.defaultLanguage,
    sideBySide: typeof raw.sideBySide === 'boolean' ? raw.sideBySide : fallback.sideBySide,
    reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : fallback.reduceMotion,
  }
}

const SettingsContext = createContext<SettingsContextType | null>(null)

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    // Mark as hydrated and load settings from localStorage
    setIsHydrated(true)

    // Environment-aware defaults for anything the user hasn't saved yet:
    //  - side-by-side columns don't fit phones, so default it off below lg
    //  - honor the OS-level reduced-motion preference out of the box
    const environmentDefaults: Settings = {
      ...defaultSettings,
      sideBySide:
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia(SIDE_BY_SIDE_QUERY).matches
          : defaultSettings.sideBySide,
      reduceMotion:
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia(REDUCED_MOTION_QUERY).matches
          : defaultSettings.reduceMotion,
    }

    // Check if localStorage is available
    if (!isLocalStorageAvailable()) {
      setSettings(environmentDefaults)
      return
    }

    try {
      const savedSettings = localStorage.getItem(SETTINGS_STORAGE_KEY)
      if (savedSettings) {
        setSettings(sanitizeSettings(JSON.parse(savedSettings), environmentDefaults))
      } else {
        setSettings(environmentDefaults)
      }
    } catch {
      setSettings(environmentDefaults)
    }
  }, [])

  useEffect(() => {
    // Only update DOM after hydration to avoid mismatch
    if (isHydrated) {
      const root = document.documentElement
      root.setAttribute('data-theme', settings.theme)
      root.setAttribute('data-motion', settings.reduceMotion ? 'reduced' : 'full')
      root.classList.toggle('side-by-side', settings.sideBySide)

      // Set font size/family CSS custom properties
      root.style.setProperty(
        '--hadith-arabic-font-size',
        `${settings.arabicFontSize * ARABIC_FONT_SCALE}%`,
      )
      root.style.setProperty('--hadith-english-font-size', `${settings.englishFontSize}%`)
      root.style.setProperty(
        '--hadith-english-font-family',
        ENGLISH_FONT_FAMILIES[settings.englishFontFamily],
      )
    } else if (typeof document !== 'undefined') {
      // Pre-hydration: only pin the theme. The motion / side-by-side / font state
      // has already been applied from localStorage by the inline bootstrap script
      // in app/layout.tsx (see lib/settings-bootstrap.ts), so don't reset it here.
      document.documentElement.setAttribute('data-theme', 'dark')
    }
  }, [
    settings.theme,
    settings.arabicFontSize,
    settings.englishFontSize,
    settings.englishFontFamily,
    settings.alwaysShowFullHadith,
    settings.sideBySide,
    settings.reduceMotion,
    isHydrated,
  ])

  const updateSettings = useCallback(
    (newSettings: Partial<Settings>) => {
      // If called before hydration, allow the state update to proceed so UI sliders are responsive.
      // Persistence to localStorage will only be attempted when hydrated to avoid DOM/storage races.

      setSettings((prev) => {
        const updated = { ...prev, ...newSettings }

        // Immediately reflect font size changes on the root so CSS-variable-driven
        // styles respond to the slider without waiting for the hydration effect.
        // This is safe because it's a client-side mutation triggered by user input.
        try {
          if (typeof document !== 'undefined') {
            const root = document.documentElement
            if (updated.arabicFontSize !== undefined) {
              root.style.setProperty(
                '--hadith-arabic-font-size',
                `${updated.arabicFontSize * ARABIC_FONT_SCALE}%`,
              )
            }
            if (updated.englishFontSize !== undefined) {
              root.style.setProperty('--hadith-english-font-size', `${updated.englishFontSize}%`)
            }
            if (updated.englishFontFamily !== undefined) {
              root.style.setProperty(
                '--hadith-english-font-family',
                ENGLISH_FONT_FAMILIES[updated.englishFontFamily],
              )
            }
            if (updated.reduceMotion !== undefined) {
              root.setAttribute('data-motion', updated.reduceMotion ? 'reduced' : 'full')
            }
            if (updated.sideBySide !== undefined) {
              root.classList.toggle('side-by-side', updated.sideBySide)
            }
          }
        } catch {
          // Fail silently — not critical
        }

        // Persist only when hydrated and localStorage is available
        if (isHydrated && isLocalStorageAvailable()) {
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated))
          } catch (error) {
            // Try to clear the stale entry if the quota is full
            if (isQuotaExceededError(error)) {
              try {
                localStorage.removeItem(SETTINGS_STORAGE_KEY)
                localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated))
              } catch {
                // Silent fail
              }
            } else {
              console.warn('Failed to persist settings:', error)
            }
          }
        }

        return updated
      })
    },
    [isHydrated],
  )

  const toggleSettings = useCallback(() => setIsSettingsOpen((prev) => !prev), [])

  const resetFontSizes = useCallback(() => {
    updateSettings({
      arabicFontSize: 100,
      englishFontSize: 100,
    })
  }, [updateSettings])

  const resetArabicFontSize = useCallback(() => {
    updateSettings({ arabicFontSize: 100 })
  }, [updateSettings])

  const resetEnglishFontSize = useCallback(() => {
    updateSettings({ englishFontSize: 100 })
  }, [updateSettings])

  const contextValue = useMemo(
    () => ({
      settings,
      updateSettings,
      isSettingsOpen,
      toggleSettings,
      resetFontSizes,
      resetArabicFontSize,
      resetEnglishFontSize,
      isHydrated, // Expose hydration state
    }),
    [
      settings,
      updateSettings,
      isSettingsOpen,
      toggleSettings,
      resetFontSizes,
      resetArabicFontSize,
      resetEnglishFontSize,
      isHydrated,
    ],
  )

  return <SettingsContext.Provider value={contextValue}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const context = useContext(SettingsContext)
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider')
  }
  return context
}
