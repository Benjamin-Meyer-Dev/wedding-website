// ---- Play one sweep of the curtain, start to finish ----
// The sweep is a CSS animation, and App.jsx used to time its end with a
// setTimeout of the same length. The two don't start together: the timer runs
// from the click, the animation from the first frame the browser manages to
// draw. On a busy device that frame can be hundreds of milliseconds late, and
// then the timer won: with a 300ms stall, Chrome swapped the page under a
// curtain that was 25% shut, and took it away again while it was still 79% shut.
// Safari and Firefox have the opposite problem. Their animation clock runs on
// through the stall, so the fade is mostly over by the time it is next drawn.
//
// So the sweep is held on its first frame until that has been drawn, and it is
// over when its animations say they have finished.

// How far past its own length a sweep may run before it is called done anyway.
// Animations and frame callbacks both stop in a background tab.
const SLACK_MS = 1000

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve) })

// Call from a layout effect, so the sweep is held before it is first drawn.
export async function playSweep(curtain, { ms, signal }) {
  const sweep = curtain?.getAnimations?.({ subtree: true }) ?? []
  if (!sweep.length) return wait(ms)

  const play = async () => {
    // the second callback runs once the first frame has been drawn
    await nextFrame()
    await nextFrame()
    if (signal.aborted) return
    sweep.forEach((anim) => anim.play())
    // `finished` rejects if the curtain is taken away mid-sweep (a sign-out)
    await Promise.all(sweep.map((anim) => anim.finished.catch(() => {})))
  }
  sweep.forEach((anim) => anim.pause())
  await Promise.race([play(), wait(ms + SLACK_MS)])
}
