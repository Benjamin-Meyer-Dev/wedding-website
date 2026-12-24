import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import heroPhoto from '../assets/home/HomePage.jpg'
import { retryImage } from '../lib/RetryImage.js'
import './Home.css'

const WEDDING_DATE = new Date('2027-05-29T14:00:00-04:00') // Sat May 29, 2027

function diffToParts(target) {
  const now = new Date()
  let ms = Math.max(0, target.getTime() - now.getTime())
  const days = Math.floor(ms / 86400000); ms -= days * 86400000
  const hrs  = Math.floor(ms / 3600000);  ms -= hrs * 3600000
  const min  = Math.floor(ms / 60000);    ms -= min * 60000
  const sec  = Math.floor(ms / 1000)
  return { days, hrs, min, sec }
}

// The countdown owns its own state so the once-a-second tick re-renders these
// four numbers instead of the whole hero (photo, names, rules and all).
function Countdown() {
  const [t, setT] = useState(() => diffToParts(WEDDING_DATE))

  useEffect(() => {
    // Skip the tick while the tab is backgrounded — nothing is on screen to
    // update — and resync the moment it comes back.
    const tick = () => { if (!document.hidden) setT(diffToParts(WEDDING_DATE)) }
    const id = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  // The Days figure is centred in its column, so it sits in from the row's
  // left edge by half of whatever its column has to spare. Publish that inset
  // as --cd-pull for the CSS to pull the row left by, lining the figure up
  // with the date above. Re-measured when the column changes width (a resize)
  // or the figure does (a day ticking over, the webfont arriving).
  const rowRef = useRef(null)
  useLayoutEffect(() => {
    const row = rowRef.current
    const first = row.firstElementChild
    const [num, lbl] = first.children
    const measure = () => {
      // offsetLeft is relative to the item (position: relative) and ignores
      // the entrance animation's transform
      row.style.setProperty('--cd-pull', `${Math.min(num.offsetLeft, lbl.offsetLeft)}px`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(first)
    ro.observe(num)
    ro.observe(lbl)
    return () => ro.disconnect()
  }, [])

  const units = [
    { n: String(t.days), l: 'Days' },
    { n: String(t.hrs).padStart(2, '0'), l: 'Hours' },
    { n: String(t.min).padStart(2, '0'), l: 'Minutes' },
    { n: String(t.sec).padStart(2, '0'), l: 'Seconds' },
  ]

  return (
    <div className="home-countdown" ref={rowRef} aria-label="Time until the wedding">
      {units.map((u, i) => (
        <div className="hcd-item rev-pop" style={{ '--rd': `${590 + i * 50}ms` }} key={u.l}>
          <span className="hcd-num">{u.n}</span>
          <span className="hcd-lbl">{u.l}</span>
        </div>
      ))}
    </div>
  )
}

export default function Home() {
  return (
    <section className="scene home">
      <div className="home-stage">
        <figure className="home-figure">
          <span className="home-figure-glow" aria-hidden="true" />
          {/* The frame clips; the img pans inside it via its own transform.
              No reveal class on the img: an animated transform would override
              that pan/zoom, and the figure's own entrance carries it in. */}
          <span className="home-frame">
            <img
              src={heroPhoto}
              alt="Elizabeth and Benjamin"
              className="home-img"
              width="1068"
              height="1600"
              fetchpriority="high"
              decoding="async"
              draggable={false}
              onError={retryImage}
            />
          </span>
        </figure>

        <div className="home-copy">
          {/* home-head / home-foot are layout no-ops on desktop (display:
              contents) and become frosted backing panels on mobile, where the
              copy floats directly over the full-bleed photo. */}
          <div className="home-head">
            <h1 className="home-names">
              <span className="home-name rev-mask" style={{ '--rd': '190ms' }}>Elizabeth</span>
              <span className="home-amp">
                <span className="rev-pop" style={{ '--rd': '400ms' }}>&amp;</span>
              </span>
              <span className="home-name rev-mask" style={{ '--rd': '290ms' }}>Benjamin</span>
            </h1>

            <span className="home-rule rev-grow" style={{ '--rd': '490ms' }} />
          </div>

          <div className="home-foot">
            <p className="home-date rev" style={{ '--rd': '540ms' }}>Saturday &middot; 29 May 2027 &middot; 2:00 PM</p>

            <Countdown />
          </div>
        </div>
      </div>
    </section>
  )
}
