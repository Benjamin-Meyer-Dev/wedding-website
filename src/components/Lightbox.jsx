import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './Lightbox.css'

// How far a finger has to travel sideways, in px, before a drag counts as a
// swipe to the next photo rather than a tap to close. Short of it, the photo
// springs back to the middle.
const SWIPE_MIN = 40
// How far a press can wander before it's a drag rather than a tap. Which way
// it has gone by then decides it: sideways picks the photo up, anything else
// is left alone.
const DRAG_SLOP = 8

// Where a photo is right now - its slide offset and opacity, mid-animation or
// under a finger - so the next movement can start from exactly there.
function photoAt(el) {
  if (!el) return null
  const style = getComputedStyle(el)
  return { x: new DOMMatrixReadOnly(style.transform).m41, o: parseFloat(style.opacity) }
}

// Where a print (the thumbnail a photo opens from) lies on screen: its centre,
// how wide and tall it shows, and how far it's turned. The size and turn come
// from its parent's transform (on the Story table, the one the spill wrote on
// its slot) and its own (a hover lift), multiplied together. null when it's
// off screen (a tall table on a phone, stepped to a print far down it),
// because there's nothing on screen to fly to. `pic` is how wide the picture
// inside a mounted print shows (0 for a print that is all picture).
function printPose(print) {
  if (!print?.parentElement) return null
  const box = print.getBoundingClientRect()
  if (!box.width) return null
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return null
  const m = new DOMMatrixReadOnly(getComputedStyle(print.parentElement).transform)
    .multiply(new DOMMatrixReadOnly(getComputedStyle(print).transform))
  const scale = Math.hypot(m.a, m.b)
  const pic = print.querySelector('img')
  return {
    x,
    y,
    w: print.offsetWidth * scale,
    h: print.offsetHeight * scale,
    pic: pic ? pic.offsetWidth * scale : 0,
    r: (Math.atan2(m.b, m.a) * 180) / Math.PI,
  }
}

// Where the mouse is, as of its last move or press. A browser can't be asked
// where the pointer is, only told as it goes. null after a touch, which
// leaves nothing hovering.
let mouse = null
const noteMouse = (e) => {
  mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null
}
window.addEventListener('pointermove', noteMouse, { capture: true, passive: true })
window.addEventListener('pointerdown', noteMouse, { capture: true, passive: true })

// Whether the mouse is resting on `print` as the page will see it once the
// lightbox (`dialog`) has gone: the topmost thing under it, outside the
// lightbox, is the print and not a neighbour lying over its corner. The print
// is hidden while its photo is up, and a hidden element can't be hit, so it is
// shown for the test. That's never painted: it's hidden again before anything
// is drawn.
function restsOn(print, dialog) {
  if (!mouse || !print || !dialog) return false
  const was = print.style.visibility
  print.style.visibility = 'visible'
  const top = document.elementsFromPoint(mouse.x, mouse.y).find((el) => !dialog.contains(el))
  print.style.visibility = was
  return !!top && print.contains(top)
}

// After a close the mouse is still wherever the photo was clicked, which is
// often right over the print the photo lands on. Left alone, that print came
// down at rest and then jumped up into its hover lift the instant the lightbox
// went. So when the mouse is resting on it, it's put in its hover pose first
// (data-hover, which the page styles as it does :hover), and the photo flies
// down onto the print lifted, as it will stay.
//
// Either way it goes straight to its pose rather than over its transition -
// it's hidden at that point. One still easing out of a hover was measured part
// way, so the photo landed beside where the print ended up, and jumped.
function poseNow(print, hover) {
  print.style.transition = 'none'
  if (hover) print.dataset.hover = ''
  print.getBoundingClientRect() // takes the pose now, with no transition to it
  print.style.transition = ''
}

// ...and held there once the lightbox has gone, until the mouse next moves,
// presses or the page scrolls. By then the browser's own :hover has caught up
// and carries on from it, so the print has no gap between the two to drop
// into. Nothing on the page is held back meanwhile: hover and clicks answer at
// once, without the mouse having to move first.
function holdHover(print) {
  const events = ['pointermove', 'pointerdown', 'wheel', 'keydown']
  const done = () => {
    delete print.dataset.hover
    for (const type of events) window.removeEventListener(type, done, true)
  }
  for (const type of events) window.addEventListener(type, done, true)
}

// Shared by the Story page's favourites and the RSVP page's meal photos.
// `photos` are image URLs; `index` is the one on show, and `onStep(±1)` asks
// the page to move it. `printFor(i)`, optional, returns the element photo `i`
// was opened from (or null), which the photo flies out of and back onto.
// Without it the photo fades up in place and fades away again.
//
// Given a single photo (the RSVP meal photos), there is nothing to step to,
// so it is just the photo, larger: a tap or click anywhere closes it, it
// can't be dragged, and there are no step cursors and no count.
//
// Rendered through a portal rather than in place: `.main` and the scene both
// clip their overflow, and a page's entrance animation makes it a containing
// block for anything fixed inside it. React still bubbles events from a portal
// up the component tree, so render it outside anything with its own click or
// touch handlers (the RSVP carousel's swipe, a meal tile's click).
//
// There are no buttons. With a mouse, a click on the photo closes it (the same
// gesture that opened it), and a click anywhere else steps through the photos:
// the previous one from the left half of the screen, the next from the right.
// The arrow keys step too, and Escape closes. On a touch screen a tap anywhere
// closes, and stepping is done by swiping sideways: the photo follows the
// finger, and when let go it either slides on to the next photo or springs
// back to the middle.
//
// Stepping slides: the photo on show leaves one way while the next comes in
// from the other, both starting from wherever they are at that moment. That's
// what lets a slide pick up from a drag, and a quick second press turn the
// first slide round mid-way instead of jumping.
//
// Opening lifts the photo off its print on the table: it grows out of the
// print's spot, straightening as it comes, while the backdrop fades in. Closing
// flies it back onto the print for the photo on show at the time, which might
// not be the one it was opened from. With no print on screen to use, it fades
// and scales in and out instead.
export default function Lightbox({ photos, index, onClose, onStep, printFor }) {
  const single = photos.length < 2
  const dialogRef = useRef(null)
  const stageRef = useRef(null)
  // The photo on show - the one a drag moves.
  const photoRef = useRef(null)
  const drag = useRef(null)
  const swiped = useRef(false)
  // Whether the last press was a finger (or pen) rather than a mouse. A tap
  // from one always closes.
  const touch = useRef(false)
  // The slide under way: which photo is leaving, which way, and where each of
  // the two starts from. Back to null the moment it lands - a photo at rest
  // carries no animation, which is what leaves it free to be dragged.
  const [slide, setSlide] = useState(null)
  // Opening and closing. `phase` runs start -> opening -> open -> closing.
  // `start` is only the first render: nothing has been painted yet, and the
  // photo has to be measured at rest before it can be sent back to the print
  // it starts from. `pose` puts the photo over its print (null fades it
  // instead), and `from` is where a close starts: wherever the photo had got
  // to when it was called.
  const [motion, setMotion] = useState({ phase: 'start', pose: null, from: null })
  const { phase } = motion
  // The print a close is landing on, when it went into its hover pose for it.
  const hovered = useRef(null)

  // The offset, turn and scale that put the photo on show, as it sits at
  // rest, exactly over print `i`, as the custom properties lb-open and
  // lb-close read. The stage is measured rather than the photo: it is the
  // photo's own box, without whatever transform the photo is part-way through.
  // A photo that hasn't loaded yet has no size to scale from, so it fades, as
  // does one with no print to fly from.
  const poseFor = useCallback((i) => {
    const p = printPose(printFor?.(i))
    const photo = photoRef.current
    const stage = stageRef.current
    if (!p || !photo?.naturalWidth || !stage) return null
    const box = stage.getBoundingClientRect()
    const w = photo.offsetWidth
    const pad = parseFloat(getComputedStyle(photo).paddingLeft) || 0
    // A print with a mount shows the whole photo. The pictures are matched,
    // not the mounts: the photo's mount is thinner than a print's once scaled
    // down, so matching their outsides left the photo's picture a few px
    // bigger than the print's, and the last stretch of the close - one fading
    // into the other - showed the picture doubled. Matched like this, the
    // photo's mount lands inside the print's, white on white.
    const s = p.pic ? p.pic / (w - 2 * pad) : p.w / w
    return {
      '--zx': `${(p.x - box.left - box.width / 2).toFixed(1)}px`,
      '--zy': `${(p.y - box.top - box.height / 2).toFixed(1)}px`,
      '--zr': `${p.r.toFixed(2)}deg`,
      '--zs': s.toFixed(4),
    }
  }, [printFor])

  // Measured before the first paint, so the photo's first frame is already on
  // the print. Runs once: `index` here is the photo it was opened on.
  useLayoutEffect(() => {
    setMotion({ phase: 'opening', pose: poseFor(index), from: null })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Focus moves into the dialog once, on open.
  useEffect(() => { dialogRef.current?.focus() }, [])

  // The page behind isn't frozen by setting `overflow: hidden` on its scene,
  // as it used to be. It has no need: the lightbox is portalled outside the
  // scene, so a wheel over it has nothing to scroll, and `touch-action` keeps a
  // finger from panning. And it did harm. Turning the scene's scrolling back
  // on as the lightbox went made the browser rebuild the whole scrolling page
  // - a stall right as the photo landed, and on phones a flash of the page.

  // The print under the photo on show is hidden while the photo is up, so the
  // photo looks picked up off the table, not copied from it. On a fly-back it
  // fades in underneath as the photo lands, so the photo can fade off onto the
  // real print.
  // A layout effect, so the print is never shown or hidden a frame late.
  const lift = phase !== 'closing' ? 'up' : motion.pose ? 'landing' : null
  useLayoutEffect(() => {
    const print = printFor?.(index)
    if (!print || !lift) return
    print.dataset.lifted = lift
    return () => { delete print.dataset.lifted }
  }, [index, lift, printFor])

  const close = useCallback(() => {
    if (phase === 'closing') return
    drag.current = null
    // Start from wherever the photo is right now - mid-slide, mid-drag, or
    // still opening - including its turn and scale, not just its offset.
    const photo = photoRef.current
    let from = null
    if (photo) {
      const style = getComputedStyle(photo)
      from = { '--close-t': style.transform, '--close-o': style.opacity }
      photo.style.transform = ''
      delete photo.dataset.drag
    }
    setSlide(null)
    // Before the pose is measured, so the photo flies to the print as it will
    // sit once it's down: lifted, if the mouse is resting on it.
    const print = printFor?.(index)
    if (print) {
      const hover = restsOn(print, dialogRef.current)
      poseNow(print, hover)
      if (hover) hovered.current = print
    }
    setMotion({ phase: 'closing', pose: poseFor(index), from })
  }, [phase, index, poseFor, printFor])

  // The close is over: hand the page back. Once only, as the photo's animation
  // ending and the backstop below can both get here.
  const finished = useRef(false)
  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    const print = hovered.current
    if (print) {
      // The mouse may have moved off it while the photo was flying down.
      if (restsOn(print, dialogRef.current)) holdHover(print)
      else delete print.dataset.hover
    }
    onClose()
  }, [onClose])

  // The close is finished when the photo's animation ends. This timer is a
  // backstop in case that event never arrives, so the lightbox can't stay
  // stuck on screen, frozen and ignoring input.
  useEffect(() => {
    if (phase !== 'closing') return
    const t = setTimeout(finish, 1000)
    return () => clearTimeout(t)
  }, [phase, finish])

  const go = useCallback((d) => {
    const count = photos.length
    if (count < 2 || phase === 'closing') return
    // Stepping before the opening has finished cuts it short. The photo
    // slides out from wherever it has got to.
    if (phase !== 'open') setMotion((m) => ({ ...m, phase: 'open' }))
    const current = photoRef.current
    const next = (index + d + count) % count
    // The photo coming in may still be on screen, leaving from a step a moment
    // ago in the other direction. If so it turns round from where it is rather
    // than starting again from the edge.
    const back = slide && slide.out === next
      ? photoAt(dialogRef.current?.querySelector('.lb-photo--out'))
      : null
    const from = photoAt(current) ?? { x: 0, o: 1 }
    // Let go of a dragged photo. Its slide-out starts from the same offset in
    // this same frame, so it doesn't move.
    if (current) {
      current.style.transform = ''
      delete current.dataset.drag
    }
    setSlide({ out: index, dir: d, from, back })
    onStep(d)
  }, [index, photos.length, slide, phase, onStep])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, go])

  // A drag that didn't make it to a swipe: back to the middle, eased by the
  // transition in Lightbox.css that data-drag was holding off.
  const settle = () => {
    drag.current = null
    const el = photoRef.current
    if (!el || el.dataset.drag == null) return
    delete el.dataset.drag
    el.style.transform = ''
  }

  const onPointerDown = (e) => {
    touch.current = e.pointerType !== 'mouse'
    // Reset here, not only in onClick: a touch that moved usually gets no
    // click at all, which would leave the flag set to swallow the next tap.
    swiped.current = false
    // Drop any drag still held: a second finger means a pinch, not a swipe,
    // and a mouse let go outside the window never sent its pointerup.
    settle()
    // A lone photo has nowhere to be swiped to, so it isn't picked up.
    if (single || phase === 'closing' || !e.isPrimary || e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, sideways: null, base: 0 }
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d || !e.isPrimary) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.sideways == null) {
      if (dx * dx + dy * dy < DRAG_SLOP * DRAG_SLOP) return
      // It moved, so whatever happens next, it wasn't a tap to close.
      swiped.current = true
      d.sideways = Math.abs(dx) > Math.abs(dy)
      if (!d.sideways) return
      // Picked up mid-slide (or mid-open): that animation ends here, and the
      // photo carries on from wherever it had got to.
      const el = photoRef.current
      if (!el) return
      d.base = photoAt(el).x
      el.dataset.drag = ''
      if (slide) setSlide(null)
      if (phase === 'opening') setMotion((m) => ({ ...m, phase: 'open' }))
    }
    if (!d.sideways) return
    const el = photoRef.current
    if (el) el.style.transform = `translateX(${(d.base + dx).toFixed(1)}px)`
  }
  const onPointerUp = (e) => {
    const d = drag.current
    if (!d || !e.isPrimary) return
    drag.current = null
    if (!d.sideways) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) >= SWIPE_MIN) go(dx < 0 ? 1 : -1)
    else settle()
  }
  const onClick = (e) => {
    if (phase === 'closing') return
    if (swiped.current) { swiped.current = false; return }
    if (single || touch.current || e.target.closest('.lb-photo')) close()
    else go(e.clientX < window.innerWidth / 2 ? -1 : 1)
  }

  // The photo on show, plus the one leaving while a slide runs. Kept in index
  // order so a photo that changes role keeps its place among the DOM nodes: a
  // node React has to move gets its animation restarted, and can blank for a
  // frame while it's put back.
  const layers = [index]
  if (slide && slide.out !== index) layers.push(slide.out)
  layers.sort((a, b) => a - b)

  // What the photo on show is doing, if anything: a slide wins over the
  // opening it cut short; a close clears any slide.
  const showing = slide ? ' lb-photo--in'
    : phase === 'opening' || phase === 'closing'
      ? ` lb-photo--${phase}${motion.pose ? '' : ' is-fade'}`
      : ''

  return createPortal(
    <div
      className="lightbox"
      data-phase={phase}
      data-single={single || undefined}
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${index + 1} of ${photos.length}`}
      tabIndex={-1}
      ref={dialogRef}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={settle}
      onPointerLeave={settle}
    >
      <div className="lb-veil" aria-hidden="true" />
      <figure className="lb-frame">
        <div className="lb-stage" ref={stageRef}>
          {layers.map((i) => {
            const leaving = i !== index
            const start = leaving ? slide.from : slide?.back
            return (
              <img
                key={i}
                ref={leaving ? undefined : photoRef}
                className={`lb-photo${leaving ? ' lb-photo--out' : showing}`}
                src={photos[i]}
                alt=""
                aria-hidden={leaving || undefined}
                draggable={false}
                style={{
                  ...(slide && {
                    '--dir': slide.dir,
                    '--from': start ? `${start.x}px` : undefined,
                    '--from-o': start ? start.o : undefined,
                  }),
                  ...(!leaving && motion.pose),
                  ...(!leaving && motion.from),
                }}
                // The incoming photo landing ends the slide. The outgoing one
                // finishes at the same moment and goes with it. The opening and
                // closing animations end their phases the same way.
                onAnimationEnd={leaving ? undefined : (e) => {
                  const name = e.animationName
                  if (name === 'lb-in') setSlide(null)
                  else if (name === 'lb-open' || name === 'lb-open-fade') {
                    setMotion((m) => (m.phase === 'opening' ? { ...m, phase: 'open' } : m))
                  } else if (name === 'lb-close' || name === 'lb-close-fade') finish()
                }}
              />
            )
          })}
        </div>
        {/* Pinned to the foot of the screen (Lightbox.css), not under the photo,
            so it stays in one place while photos of different shapes slide
            past. Not for a lone photo: "1 / 1" says nothing. */}
        {!single && <figcaption className="lb-count">{index + 1} / {photos.length}</figcaption>}
      </figure>
    </div>,
    document.body
  )
}
