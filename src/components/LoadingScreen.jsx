import { useEffect, useState } from 'react'
import { MARK_FACES, loadFaces, preloadSiteFonts } from '../lib/Fonts.js'
import './Loading.css'

// Longest the mark waits for its typeface before playing anyway (a slow or
// blocked font CDN must not hold the site hostage).
const FONT_WAIT_MS = 1000
// How long the mark holds the screen, from the moment it starts to play,
// before App mounts the page beneath it.
const SHOW_MS = 2700
// The fade-out, as set on .loading-screen.is-exiting in Loading.css. Only a
// fallback for transitionend, which can be skipped (e.g. a hidden tab).
const EXIT_MS = 600

// The timeline is split with App, which owns the page beneath:
//   1. play the mark once its fonts are in (`is-in`);
//   2. after SHOW_MS, tell App (`onShown`). App mounts the page beneath, still
//      held at frame zero, and waits until the GPU can draw it;
//   3. App sets `exiting`: the mark fades away, and App starts the page's own
//      entrance partway through, so the two don't play on top of each other;
//   4. `onDone` once the fade has finished: App unmounts this.
export default function LoadingScreen({ exiting, onShown, onDone }) {
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    let cancelled = false
    let t = 0
    loadFaces(MARK_FACES, FONT_WAIT_MS).then(() => {
      if (cancelled) return
      setEntered(true)
      preloadSiteFonts()
      t = setTimeout(() => onShown && onShown(), SHOW_MS)
    })
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [onShown])

  useEffect(() => {
    if (!exiting) return
    const t = setTimeout(() => onDone && onDone(), EXIT_MS + 150)
    return () => clearTimeout(t)
  }, [exiting, onDone])

  const handleTransitionEnd = (e) => {
    if (exiting && e.target === e.currentTarget && e.propertyName === 'opacity') onDone && onDone()
  }

  return (
    <div
      className={`loading-screen${entered ? ' is-in' : ''}${exiting ? ' is-exiting' : ''}`}
      onTransitionEnd={handleTransitionEnd}
    >
      <div className="loading-mark">
        <p className="lm-tag">Save the Date</p>
        <h1 className="lm-names">
          <span>E</span>
          <span className="lm-amp">&amp;</span>
          <span>B</span>
        </h1>
        <p className="lm-date">29 May 2027</p>
        <span className="lm-rule" />
      </div>
    </div>
  )
}
