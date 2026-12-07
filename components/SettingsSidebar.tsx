'use client'

import { useSettings } from '@/lib/settings-context'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { SteppedSlider } from '@/components/ui/stepped-slider'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import { RotateCcw, ChevronDown } from 'lucide-react'
import type { EnglishFontFamily } from '@/lib/settings-bootstrap'

export default function SettingsSidebar() {
  const {
    settings,
    updateSettings,
    isSettingsOpen,
    toggleSettings,
    resetArabicFontSize,
    resetEnglishFontSize,
  } = useSettings()

  return (
    <Sheet open={isSettingsOpen} onOpenChange={toggleSettings}>
      <SheetContent side="right" className="flex flex-col overflow-hidden">
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>Customize your reading experience.</SheetDescription>
        </SheetHeader>

        <Separator className="-mx-6 w-auto" />

        <div className="-mx-6 -mb-6 flex-1 space-y-6 overflow-y-auto px-6 pb-6 pt-1">
          {/* Hadith Display */}
          <section className="space-y-3">
            <h3 className="text-sm font-medium text-foreground">Hadith Display</h3>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border px-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">Side-by-side translation</p>
                <p className="mt-0.5 text-xs text-foreground-muted">
                  Show Arabic and English together in two columns
                </p>
              </div>
              <Switch
                checked={settings.sideBySide}
                onCheckedChange={(checked) => updateSettings({ sideBySide: checked })}
              />
            </label>
            {!settings.sideBySide && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border px-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">Show Arabic by default</p>
                  <p className="mt-0.5 text-xs text-foreground-muted">
                    Display Arabic text when opening a hadith
                  </p>
                </div>
                <Switch
                  checked={settings.defaultLanguage === 'arabic'}
                  onCheckedChange={(checked) =>
                    updateSettings({ defaultLanguage: checked ? 'arabic' : 'english' })
                  }
                />
              </label>
            )}
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border px-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">Always show full text</p>
                <p className="mt-0.5 text-xs text-foreground-muted">
                  Expand all hadith text by default
                </p>
              </div>
              <Switch
                checked={settings.alwaysShowFullHadith}
                onCheckedChange={(checked) => updateSettings({ alwaysShowFullHadith: checked })}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border px-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">Reduce motion</p>
                <p className="mt-0.5 text-xs text-foreground-muted">
                  Minimize animations and transitions across the app
                </p>
              </div>
              <Switch
                checked={settings.reduceMotion}
                onCheckedChange={(checked) => updateSettings({ reduceMotion: checked })}
              />
            </label>
          </section>

          <Separator className="-mx-6 w-auto" />

          {/* Typography */}
          <section className="space-y-5">
            <h3 className="text-sm font-medium text-foreground">Typography</h3>

            {/* Arabic slider */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-foreground-muted">Arabic</span>
                <div className="flex items-center gap-2">
                  <span className="min-w-[3ch] text-right text-xs tabular-nums text-foreground-faint">
                    {settings.arabicFontSize}%
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={resetArabicFontSize}
                    title="Reset Arabic font size"
                    aria-label="Reset Arabic font size"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              <SteppedSlider
                min={75}
                max={150}
                step={5}
                value={settings.arabicFontSize}
                aria-label="Arabic font size"
                onValueChange={(v) => updateSettings({ arabicFontSize: v })}
              />
            </div>

            {/* English slider */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-foreground-muted">English</span>
                <div className="flex items-center gap-2">
                  <span className="min-w-[3ch] text-right text-xs tabular-nums text-foreground-faint">
                    {settings.englishFontSize}%
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={resetEnglishFontSize}
                    title="Reset English font size"
                    aria-label="Reset English font size"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              <SteppedSlider
                min={75}
                max={150}
                step={5}
                value={settings.englishFontSize}
                aria-label="English font size"
                onValueChange={(v) => updateSettings({ englishFontSize: v })}
              />
            </div>

            {/* English Font Family */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="english-font-family" className="text-sm text-foreground-muted">
                  English Font
                </label>
              </div>
              <div className="relative">
                <select
                  id="english-font-family"
                  className="w-full appearance-none rounded-md border border-border bg-background px-3 py-2 pr-8 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                  value={settings.englishFontFamily}
                  onChange={(e) =>
                    updateSettings({
                      englishFontFamily: e.target.value as EnglishFontFamily,
                    })
                  }
                >
                  <option value="inter">Inter (Default)</option>
                  <option value="merriweather">Merriweather (Serif)</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-foreground-muted">
                  <ChevronDown className="h-4 w-4" />
                </div>
              </div>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  )
}
