import { waitForScene } from './SceneReady.js'

// ---- Changing between the page's layouts as the window is resized ----
// The desktop and stacked layouts swap in one frame, on a media query, and the
// browser treats much of what that touches as new: an element that was
// display:none plays its entrance again, and one placed by a transition sets
// off from where the OLD layout had it. On the schedule the long line wiped
// itself out and redrew, while the comet's fill slid across from the other axis
// as a second, stray line. So a switch is settled instead: every entrance and
// transition it set off is jumped to its end, and the finished layout fades in
// as one (html[data-switching], Scene.css).
//
// html[data-resizing] is on for as long as the window's width is changing, for
// styles that should follow a resize exactly rather than ease after it.

// Where a page's layout changes shape. `scene` limits one to the pages it
// matters on; the rest barely change there.
const SWITCHES = [
  { query: '(min-width: 1201px)' },
  // a tablet turned on its side changes motion tier too (Motion.js), which
  // swaps the entrances' animation names and so replays them
  { query: '(max-width: 900px) and (pointer: coarse)' },
  { query: '(max-width: 700px)', scene: '.story, .faq' },
]
// Longest the new layout waits to be drawable (SceneReady.js); usually ~100ms.
const SWITCH_WAIT_MS = 400
// How long after the last resize event the width counts as still.
const RESIZE_END_MS = 200
// Longer than the fade it covers (--dur-slow, Global.css).
const SWITCH_END_MS = 700

const root = typeof document !== 'undefined' ? document.documentElement : null

// Jump whatever is running in `el` to its last frame. The ambient loops never
// end, so they are left to carry on.
function settle(el) {
  for (const anim of el.getAnimations({ subtree: true })) {
    if (anim.effect?.getComputedTiming().endTime !== Infinity) anim.finish()
  }
}

let switching = null
async function switchLayout() {
  const app = document.querySelector('.app')
  const page = app?.querySelector(':scope > .main, :scope > .scene')
  // Held, the scene is out of sight and its entrance is still to come (Scene.css).
  if (!page || app.classList.contains('is-held')) return
  switching?.abort() // a second switch mid-fade starts it over
  const { signal } = (switching = new AbortController())
  root.dataset.switching = 'held'
  // Not the navbar, whose glide to its new width is meant to be seen.
  settle(page)
  // The first draw of a layout can stall the GPU for longer than half the fade.
  await waitForScene(page, { maxMs: SWITCH_WAIT_MS, signal })
  if (signal.aborted) return
  root.dataset.switching = 'fade'
  setTimeout(() => { if (!signal.aborted) delete root.dataset.switching }, SWITCH_END_MS)
}

export function installLayoutSwitch() {
  if (!root) return () => {}

  let width = window.innerWidth
  let resizeTimer = 0
  const onResize = () => {
    // a phone's toolbar coming and going resizes the height alone, mid-scroll
    if (window.innerWidth === width) return
    width = window.innerWidth
    root.dataset.resizing = ''
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => { delete root.dataset.resizing }, RESIZE_END_MS)
  }
  window.addEventListener('resize', onResize)

  // One frame can cross several of these. They are reported before that
  // frame's callbacks run and before it is painted, so the switch waits for the
  // callback: it happens once, and the unsettled layout is never seen.
  let frame = 0
  const watched = SWITCHES.map(({ query, scene }) => {
    const mql = window.matchMedia(query)
    const onChange = () => {
      if (frame || (scene && !document.querySelector(scene))) return
      frame = requestAnimationFrame(() => { frame = 0; switchLayout() })
    }
    mql.addEventListener?.('change', onChange)
    return () => mql.removeEventListener?.('change', onChange)
  })

  return () => {
    window.removeEventListener('resize', onResize)
    watched.forEach((unwatch) => unwatch())
    cancelAnimationFrame(frame)
    clearTimeout(resizeTimer)
    switching?.abort()
  }
}
