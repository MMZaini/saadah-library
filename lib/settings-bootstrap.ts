/**
 * Shared between lib/settings-context.tsx (client, applies settings after
 * hydration) and app/layout.tsx (inlines SETTINGS_BOOTSTRAP_SCRIPT in <head> so the
 * same DOM state is applied BEFORE first paint, avoiding a flash of default
 * width/fonts). No React / browser APIs at module scope, so it is safe to import
 * from a server component.
 *
 * The script body mirrors the settings-context logic (validation, clamping and
 * environment defaults); keep the two in sync when changing either.
 */

export const SETTINGS_STORAGE_KEY = 'siteSettings'

/** The Arabic slider is a percentage; the actual CSS size is value * this scale. */
export const ARABIC_FONT_SCALE = 1.485

export const FONT_SIZE_MIN = 75
export const FONT_SIZE_MAX = 150
export const FONT_SIZE_STEP = 5

/** Matches the viewport at which the two-column bilingual layout fits. */
export const SIDE_BY_SIDE_QUERY = '(min-width: 1024px)'
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

export const ENGLISH_FONT_FAMILIES = {
  inter: 'var(--font-inter), system-ui, sans-serif',
  merriweather: 'var(--font-merriweather), serif',
} as const

export type EnglishFontFamily = keyof typeof ENGLISH_FONT_FAMILIES

export const SETTINGS_BOOTSTRAP_SCRIPT = `(function(){try{
var root=document.documentElement;
var saved={};
try{var raw=localStorage.getItem(${JSON.stringify(SETTINGS_STORAGE_KEY)});
if(raw){var parsed=JSON.parse(raw);if(parsed&&typeof parsed==='object')saved=parsed}}catch(e){}
function media(q){return typeof window.matchMedia==='function'&&window.matchMedia(q).matches}
function size(v){return typeof v==='number'&&isFinite(v)?Math.round(Math.min(${FONT_SIZE_MAX},Math.max(${FONT_SIZE_MIN},v))/${FONT_SIZE_STEP})*${FONT_SIZE_STEP}:100}
var families=${JSON.stringify(ENGLISH_FONT_FAMILIES)};
var sideBySide=typeof saved.sideBySide==='boolean'?saved.sideBySide:media(${JSON.stringify(SIDE_BY_SIDE_QUERY)});
var reduceMotion=typeof saved.reduceMotion==='boolean'?saved.reduceMotion:media(${JSON.stringify(REDUCED_MOTION_QUERY)});
var family=Object.prototype.hasOwnProperty.call(families,saved.englishFontFamily)?saved.englishFontFamily:'inter';
root.setAttribute('data-theme','dark');
root.setAttribute('data-motion',reduceMotion?'reduced':'full');
if(sideBySide)root.classList.add('side-by-side');else root.classList.remove('side-by-side');
root.style.setProperty('--hadith-arabic-font-size',(size(saved.arabicFontSize)*${ARABIC_FONT_SCALE})+'%');
root.style.setProperty('--hadith-english-font-size',size(saved.englishFontSize)+'%');
root.style.setProperty('--hadith-english-font-family',families[family]);
}catch(e){}})();`
