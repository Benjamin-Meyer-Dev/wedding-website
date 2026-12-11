import { Fragment, useEffect, useRef, useState } from 'react'
import { DoorOpen, Church, Car, Martini, Utensils, Music, Wine, Sparkles, MapPin } from 'lucide-react'
import heroPhoto from '../assets/HomePage.jpg'
import welcomePhoto from '../assets/Welcome.jpg'
import massPhoto from '../assets/Mass.jpg'
import travelPhoto from '../assets/Travel.jpg'
import cocktailPhoto from '../assets/Cocktail.jpg'
import dinnerPhoto from '../assets/Dinner.jpg'
import partyPhoto from '../assets/Party.jpg'
import barPhoto from '../assets/Bar.jpg'
import sparklersPhoto from '../assets/Sparklers.jpg'
import './Schedule.css'
import { isLiteMotion } from '../lib/Motion.js'
import { retryImage } from '../lib/RetryImage.js'

// One continuous timeline of the day, flowing from the afternoon ceremony
// into the evening reception. Each event's end is the next event's start
// (the last runs to midnight). `photo` is a bundled image from src/assets;
// `icon` is the Lucide icon shown in the event's timeline medallion.
const EVENTS = [
  { time: '1:30 PM', title: 'Guests Arrive', venue: 'St. Agnes Church', desc: 'Find your seat before the procession.', phase: 'ceremony', icon: 'arrive', photo: welcomePhoto },
  { time: '2:00 PM', title: 'Mass Starts', venue: 'St. Agnes Church', desc: 'The nuptial Mass begins.', phase: 'ceremony', icon: 'church', photo: massPhoto },
  { time: '3:30 PM', title: 'Travel to Reception', venue: 'En route', desc: 'A short drive over to the celebration.', phase: 'ceremony', icon: 'car', photo: travelPhoto },
  { time: '4:30 PM', title: 'Cocktail Hour', venue: 'Rebel Creek Golf Club', desc: 'Drinks & canapés out on the terrace.', phase: 'reception', icon: 'cocktail', photo: cocktailPhoto },
  { time: '6:00 PM', title: 'Dinner Starts', venue: 'Rebel Creek Golf Club', desc: 'A seated dinner is served.', phase: 'reception', icon: 'dinner', photo: dinnerPhoto },
  { time: '8:00 PM', title: 'Party Time', venue: 'Rebel Creek Golf Club', desc: 'The dance floor opens, let’s celebrate.', phase: 'reception', icon: 'music', photo: partyPhoto },
  { time: '11:30 PM', title: 'Last Call', venue: 'Rebel Creek Golf Club', desc: 'One more from the bar before we wrap.', phase: 'reception', icon: 'glass', photo: barPhoto },
  { time: '12:00 AM', title: 'Heading Home', venue: 'Rebel Creek Golf Club', desc: 'A sparkler send-off as you head home.', phase: 'reception', icon: 'home', photo: sparklersPhoto },
]

// The first reception event: on the desktop timeline the bar blends from the
// ceremony colour to the reception colour between its circle and the one
// before it (--tl-switch, Schedule.css).
const SWITCH_IDX = EVENTS.findIndex((ev) => ev.phase === 'reception')

// The desktop timeline sets every title on two lines so the labels all line up
// ("Travel to Reception" never fit on one anyway). Split at the last space:
// "Guests / Arrive", "Travel to / Reception".
const titleLines = (title) => {
  const at = title.lastIndexOf(' ')
  return at < 0 ? [title] : [title.slice(0, at), title.slice(at + 1)]
}

const ROTATE_MS = 8000   // how long each card stays up
// The comet travels for a fixed 450ms (CSS) regardless of step count. The card
// fades + zooms out over the first half, swaps at the midpoint (while hidden),
// then fades + settles back in over the second half, as the pulse arrives.
const SWAP_AT = 225
// The last event is a send-off (a moment, not a span), so it shows just its
// time; every other event shows a start–end range.
const endOf = (i) => (i < EVENTS.length - 1 ? EVENTS[i + 1].time : null)
const timeText = (i) => {
  const end = endOf(i)
  return end ? `${EVENTS[i].time} – ${end}` : EVENTS[i].time
}

// ---------- Lucide line-icons, one per timeline event ----------
const ICONS = { arrive: DoorOpen, church: Church, car: Car, cocktail: Martini, dinner: Utensils, music: Music, glass: Wine, home: Sparkles }
function Icon({ name }) {
  const C = ICONS[name]
  return C ? <C /> : null
}
const Pin = () => <MapPin />

export default function Schedule() {
  const [liteMotion] = useState(isLiteMotion)
  const [hovered, setHovered] = useState(null)
  const [pinned, setPinned] = useState(null)
  const [heroHover, setHeroHover] = useState(false)
  const [auto, setAuto] = useState(0)
  const [displayIdx, setDisplayIdx] = useState(0) // what the stage currently shows
  const timelineRef = useRef(null)

  // The active highlight auto-advances in the full motion tier — the desktop
  // stage and capable tablets. Lite devices keep the first event stable and
  // only move the highlight in direct response to a tap. Pauses while the guest
  // is hovering/pinning a node or hovering the hero.
  const paused = hovered != null || pinned != null || heroHover

  // Preload every card photo once so a rotated-to image is already decoded and
  // shows immediately — no placeholder flash or fade when the stage swaps.
  // Fetched one at a time, each in an idle slot: kicking off all eight at once
  // put ~600KB of decode work up against the page's entrance animation, and the
  // stage only needs the next photo 8s later anyway.
  useEffect(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, liteMotion ? 900 : 300))
    const cancelIdle = window.cancelIdleCallback || clearTimeout
    let handle = null
    let startTimer = null
    let cancelled = false
    let i = 0
    const next = () => {
      if (cancelled || i >= EVENTS.length) return
      const ev = EVENTS[i++]
      if (!ev.photo) return next()
      const img = new Image()
      img.onload = img.onerror = () => { handle = idle(next) }
      img.src = ev.photo
    }
    // Image decoding is one of the easiest ways to drop entrance frames. The
    // lite tier waits until the schedule has fully settled before preloading.
    if (liteMotion) startTimer = setTimeout(() => { handle = idle(next) }, 1000)
    else handle = idle(next)
    return () => {
      cancelled = true
      if (startTimer != null) clearTimeout(startTimer)
      if (handle != null) cancelIdle(handle)
    }
  }, [liteMotion])

  const [hidden, setHidden] = useState(() => document.hidden)
  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    // A backgrounded tab shouldn't keep swapping stage photos and restarting
    // the comet — nobody is watching, and the work still costs battery.
    if (paused || hidden || liteMotion) return
    const id = setInterval(() => setAuto((a) => (a + 1) % EVENTS.length), ROTATE_MS)
    return () => clearInterval(id)
  }, [paused, hidden, liteMotion])

  // Hover wins, then a pinned (clicked) node, then the auto-rotation.
  const activeIdx = hovered != null ? hovered : pinned != null ? pinned : auto

  // Fade the card out over the first half of the pulse's travel; swap at the
  // midpoint (while fully faded, so the change is hidden); then fade the new
  // card in over the second half, finishing as the pulse reaches the circle.
  useEffect(() => {
    if (activeIdx === displayIdx) return
    const t = setTimeout(() => setDisplayIdx(activeIdx), SWAP_AT)
    return () => clearTimeout(t)
  }, [activeIdx, displayIdx])

  // Vertical comet geometry: the horizontal bar is driven by the linear
  // --tl-progress fraction, but the stacked mobile cards have uneven heights, so
  // measure the markers' real offsets. --tl-fill (px) positions the head and
  // --tl-frac (0..1 of --tl-total) scales the fill; CSS transitions both, so the
  // comet travels to the active circle just like the horizontal one.
  // The observer is set up once and reads the live index through a ref —
  // re-subscribing a ResizeObserver on every rotation forced an extra layout
  // pass each time. Re-measures on reflow (resize / font + image loads).
  const activeRef = useRef(0)
  activeRef.current = activeIdx ?? 0
  useEffect(() => {
    const el = timelineRef.current
    if (!el) return
    const measure = () => {
      const nodes = el.querySelectorAll('.tl-node')
      if (!nodes.length) return
      const i = Math.min(activeRef.current, nodes.length - 1)
      const top = nodes[0].offsetTop
      const fill = Math.max(0, nodes[i].offsetTop - top)
      const total = Math.max(1, nodes[nodes.length - 1].offsetTop - top)
      el.style.setProperty('--tl-total', `${total}px`)
      el.style.setProperty('--tl-fill', `${fill}px`)
      el.style.setProperty('--tl-frac', `${fill / total}`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Re-position on every change of the active node (cheap: reads offsets that
  // the browser already has, no observer churn).
  useEffect(() => {
    const el = timelineRef.current
    if (!el) return
    const nodes = el.querySelectorAll('.tl-node')
    if (!nodes.length) return
    const i = Math.min(activeIdx ?? 0, nodes.length - 1)
    const top = nodes[0].offsetTop
    const fill = Math.max(0, nodes[i].offsetTop - top)
    const total = Math.max(1, nodes[nodes.length - 1].offsetTop - top)
    el.style.setProperty('--tl-fill', `${fill}px`)
    el.style.setProperty('--tl-frac', `${fill / total}`)
  }, [activeIdx])

  const covering = activeIdx !== displayIdx
  const shown = displayIdx != null ? EVENTS[displayIdx] : null
  const tone = shown ? shown.phase : 'idle'

  const toggle = (i) => setPinned((p) => (p === i ? null : i))
  const enter = (i) => { setHovered(i); setAuto(i) } // resume rotation from here on leave

  // A still mouse over a scrolling page. The node under the cursor changes, but
  // the pointer never moved, so no mouseenter/mouseleave is dispatched for it —
  // the highlight stayed on whichever node the guest had scrolled away from,
  // and because `hovered` never cleared, the rotation stayed paused with it.
  // The cursor's last position is kept and the hit test re-run on every scroll,
  // which is the same answer the browser would have given had the mouse been
  // the thing that moved. Scroll is listened for in the capture phase: it
  // doesn't bubble, and the scrolling element is `.sched` on a short viewport
  // but an ancestor on a tall one.
  const pointer = useRef(null)
  useEffect(() => {
    let frame = 0
    const resolve = () => {
      const p = pointer.current
      if (!p) return
      const under = document.elementFromPoint(p.x, p.y)
      const node = under?.closest('.tl-node')
      const idx = node ? Number(node.dataset.idx) : null
      setHovered((h) => (h === idx ? h : idx))
      if (idx != null) setAuto(idx) // matches enter(): rotation resumes from here
      setHeroHover(!!under?.closest('.sched-hero'))
    }
    const onMove = (e) => {
      // Touch and pen leave no cursor behind to re-test against.
      if (e.pointerType === 'mouse') pointer.current = { x: e.clientX, y: e.clientY }
    }
    // Out of the window entirely: the last position inside it is no longer
    // where the cursor is, and hit-testing it would hover a node blind.
    const onOut = () => { pointer.current = null }
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => { frame = 0; resolve() })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('mouseleave', onOut)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('mouseleave', onOut)
      window.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [])

  return (
    <section className="sched">
      <header className="page-head sched-head">
        <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Order of the Day</h1>
        <p className="page-sub rev" style={{ '--rd': '110ms' }}>
          From the ceremony at St. Agnes to the last dance at Rebel Creek.
        </p>
      </header>

      {/* Hovering anywhere in the hero pauses the auto-rotation. */}
      <div
        className="sched-hero"
        onMouseEnter={() => setHeroHover(true)}
        onMouseLeave={() => setHeroHover(false)}
      >
        {/* Cinematic aura that shifts colour with the active phase. */}
        <div className={`sched-aura sched-aura--${tone}`} aria-hidden="true" />

        {/* Center stage (desktop): rotating images + details. */}
        <div className={`sched-stage sched-stage--${tone}${covering ? ' is-covering' : ''} glass`} aria-hidden="true">
          <div className="stage-shell">
            <div className={`stage-photo stage-photo--${tone}`}>
              {shown ? (
                <img
                  className="stage-img"
                  key={`img-${displayIdx}`}
                  src={shown.photo}
                  alt=""
                  decoding="async"
                  draggable={false}
                  onLoad={(e) => e.currentTarget.classList.add('is-loaded')}
                  onError={(e) => { e.currentTarget.classList.remove('is-loaded'); retryImage(e) }}
                />
              ) : (
                <img className="stage-img is-loaded" src={heroPhoto} alt="" draggable={false} />
              )}
            </div>

            <div className="stage-text">
              <div className="stage-detail">
                {shown ? (
                  <>
                    <span className="stage-phase">{shown.phase === 'ceremony' ? 'Ceremony' : 'Reception'}</span>
                    <h2 className="stage-title">{shown.title}</h2>
                    <span className="stage-time">{timeText(displayIdx)}</span>
                    <p className="stage-venue"><Pin />{shown.venue}</p>
                    <p className="stage-desc">{shown.desc}</p>
                    {displayIdx < EVENTS.length - 1 && (
                      <p className="stage-next">Up next &middot; {EVENTS[displayIdx + 1].title}</p>
                    )}
                  </>
                ) : (
                  <>
                    <span className="stage-phase">The Celebration</span>
                    <h2 className="stage-title stage-title--idle">Elizabeth &amp; Benjamin</h2>
                    <p className="stage-desc">Hover along the timeline below to follow the evening, hour by hour.</p>
                  </>
                )}
              </div>
            </div>
          </div>

        </div>

        <div
          ref={timelineRef}
          className={`timeline${activeIdx != null ? ' has-active' : ''}`}
          style={{
            '--tl-count': EVENTS.length,
            '--tl-switch': SWITCH_IDX,
            '--tl-progress': activeIdx != null ? activeIdx / (EVENTS.length - 1) : 0,
          }}
          role="list"
          aria-label="Wedding day timeline"
        >
          <span className="timeline-line" aria-hidden="true" />
          <span className="timeline-progress" aria-hidden="true" />
          <span className="timeline-head" aria-hidden="true" />

          {EVENTS.map((ev, idx) => (
            <article
              className={`tl-node tl-node--${ev.phase}${activeIdx === idx ? ' is-active' : ''}${pinned === idx ? ' is-pinned' : ''}`}
              style={{ '--i': idx }}
              key={idx}
              data-idx={idx} /* read back by the scroll hit test above */
              role="listitem"
              tabIndex={0}
              aria-label={`${endOf(idx) ? `${ev.time} to ${endOf(idx)}` : ev.time}, ${ev.title}, ${ev.venue}. ${ev.desc}`}
              onMouseEnter={() => enter(idx)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => enter(idx)}
              onBlur={() => setHovered(null)}
              onClick={() => toggle(idx)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggle(idx)
                }
              }}
            >
              <span className="tl-marker" aria-hidden="true"><Icon name={ev.icon} /></span>

              <div className="tl-base">
                <span className="tl-time">{ev.time}</span>
                {/* lines are blocks on desktop, inline (space kept) on phones */}
                <span className="tl-title">
                  {titleLines(ev.title).map((line, i) => (
                    <Fragment key={i}>{i > 0 && ' '}<span className="tl-title-line">{line}</span></Fragment>
                  ))}
                </span>
              </div>

              {/* Inline detail — shown in the mobile/vertical layout only, with
                  a thumbnail of the photo the desktop stage shows. Lazy: the
                  card is display:none on desktop, so these never load there,
                  and on a phone only the cards scrolled near are fetched. */}
              <div className="tl-card glass" aria-hidden="true">
                <div className="tl-card-photo">
                  <img src={ev.photo} alt="" loading="lazy" decoding="async" draggable={false} onError={retryImage} />
                </div>
                <div className="tl-card-body">
                  <span className="tl-card-phase">{ev.phase === 'ceremony' ? 'Ceremony' : 'Reception'}</span>
                  <p className="tl-card-time">{timeText(idx)}</p>
                  <p className="tl-card-venue">{ev.venue}</p>
                  <p className="tl-card-desc">{ev.desc}</p>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="sched-legend">
          <span className="sched-legend-item">
            <span className="sched-legend-dot sched-legend-dot--ceremony" />Ceremony
          </span>
          <span className="sched-legend-sep" aria-hidden="true">&middot;</span>
          <span className="sched-legend-item">
            <span className="sched-legend-dot sched-legend-dot--reception" />Reception
          </span>
        </div>
      </div>
    </section>
  )
}
