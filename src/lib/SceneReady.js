// ---- Hold a transition until the incoming scene can actually be drawn ----
// The curtain and the loading screen both mount the next scene while it is
// still out of sight, then reveal it. Waiting for the mount's main-thread
// frame is not enough: the first time a scene is drawn, the GPU still has to
// decode and upload its photos and compile shaders for whatever it hasn't
// drawn before. That work runs in the GPU process, after the main thread has
// moved on, and while it runs the browser presents NO frames at all, so any
// animation in flight freezes and then jumps to catch up. Traced on a desktop
// (RTX 3070, Chrome): the first visit to Our Story froze the screen for
// ~240ms, starting a frame after the old double-rAF had already started the
// reveal, so the iris sat shut and then snapped open. Mobile was worse.
//
// So the transition waits, still shut, for two things:
//   1. every photo on screen in the new scene to be fetched and decoded
//      (img.decode() also gets it uploaded, ready to draw);
//   2. a short run of frames that arrive on time. A GPU stall delays the
//      page's frame callbacks just as it delays presentation, so a quiet run
//      means the backlog has drained.
// Both are capped by maxMs, so a slow network or a phone that never settles
// only ever costs a little extra time behind the curtain.

// Long enough to catch the stall, which begins a frame or two after the
// scene is committed.
const QUIET_MS = 100
// First draws stall in clusters: a big one, then often a smaller one 100-200ms
// after it ends (seen on the login's first draw, and on Our Story). Once one
// has been seen, it takes a longer quiet run to call the scene settled.
const QUIET_AFTER_STALL_MS = 220
// A frame this late counts as a hitch. Well clear of a 30Hz display (33ms),
// such as an iPhone in Low Power Mode, which never settles under a tighter
// bound.
const LATE_FRAME_MS = 50

function onScreenImages(root) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  return [...root.querySelectorAll('img')].filter((img) => {
    const r = img.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw
  })
}

function quietFrames(deadline, signal) {
  return new Promise((resolve) => {
    let last = 0
    let quietSince = 0
    let stalled = false
    const tick = (t) => {
      if (signal?.aborted) return resolve()
      if (last && t - last > LATE_FRAME_MS) stalled = true
      if (!last || t - last > LATE_FRAME_MS) quietSince = t
      last = t
      const quiet = stalled ? QUIET_AFTER_STALL_MS : QUIET_MS
      if (t - quietSince >= quiet || performance.now() >= deadline) return resolve()
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

export async function waitForScene(root, { maxMs = 900, signal } = {}) {
  const deadline = performance.now() + maxMs
  // A plain timer backs up the frame loop: rAF stops in a background tab.
  const capped = (promise) => Promise.race([
    promise,
    new Promise((resolve) => setTimeout(resolve, Math.max(0, deadline - performance.now()))),
  ])

  if (root) {
    await capped(Promise.all([
      ...onScreenImages(root).map((img) => img.decode().catch(() => {})),
      document.fonts?.ready,
    ]))
  }
  if (signal?.aborted) return
  await capped(quietFrames(deadline, signal))
}
