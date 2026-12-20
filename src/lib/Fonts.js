// ---- Web fonts, fetched before anything animates in them ----
// @font-face rules only declare the faces; a browser downloads a face the
// first time it lays out text in it. On a first visit that meant the 230px
// monogram rose in Georgia and swapped to Playfair mid-animation, and the
// homepage names (Playfair 500, first used at the handoff) swapped while the
// loader was fading off them.
//
// "Wedding Serif" is Playfair Display with a legible "e" (src/styles/Fonts.css).

// The loading mark: E/B, the italic ampersand, the tag and the date.
export const MARK_FACES = [
  '400 1em "Wedding Serif"',
  'italic 400 1em "Wedding Serif"',
  '600 1em Inter',
  '500 1em Inter',
]

// Every face the stylesheets use. Keep in step with src/styles/Fonts.css and
// the Inter weights requested in index.html.
const SITE_FACES = [
  ...MARK_FACES,
  '500 1em "Wedding Serif"',
  '600 1em "Wedding Serif"',
  'italic 500 1em "Wedding Serif"',
  '400 1em Inter',
  '700 1em Inter',
]

// Resolves once `faces` have loaded (or failed), or after `maxMs` at most.
export function loadFaces(faces, maxMs) {
  const fonts = typeof document !== 'undefined' ? document.fonts : null
  if (!fonts?.load) return Promise.resolve()
  const all = Promise.all(faces.map((f) => fonts.load(f).catch(() => {})))
  return maxMs == null ? all : Promise.race([all, new Promise((r) => setTimeout(r, maxMs))])
}

// Warm the rest while the loading screen is up, so no scene swaps its type
// in front of a guest. Fire and forget.
export function preloadSiteFonts() {
  loadFaces(SITE_FACES)
}
