import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Home as IconHome,
  BookHeart as IconStory,
  Users as IconParty,
  CalendarDays as IconSchedule,
  Map as IconTravel,
  MessageCircleQuestion as IconFaq,
  Gift as IconRegistry,
  Mail as IconRsvp,
  LogOut as IconSignOut,
  Settings as IconSettings,
} from 'lucide-react'
import SettingsDialog from './SettingsDialog.jsx'
import './Navbar.css'

// Shown centered in the bar on mobile (where the full nav collapses to a burger)
// so the guest always sees which page they're on.
const PAGE_LABELS = {
  home: 'Home',
  story: 'Our Story',
  party: 'Wedding Party',
  schedule: 'Schedule',
  travel: 'Travel',
  faq: 'FAQ',
  registry: 'Registry',
  rsvp: 'RSVP',
}

// `page` is the page actually on screen — it drives both the link highlight
// and the mobile centre label, so both update at the curtain's covered
// midpoint rather than before the page visibly changes.
// `mainRef` is the <main> holding that page, switched off while the menu is open.
export default function NavBar({ page, mainRef, onNavigate, onSignOut }) {
  const [open, setOpen] = useState(false)
  // owned here rather than in App so opening it re-renders only the bar, not
  // the page underneath
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openSettings = () => setSettingsOpen(true)
  // True while the drawer is open AND for the length of its close animation, so
  // the page stays frozen until the panel has fully settled (see the page and
  // scroll locks below). Both run --dur-base (300ms, Global.css); the 420ms unlock
  // below leaves margin past the close.
  const [locked, setLocked] = useState(false)
  const headerRef = useRef(null)
  const drawerRef = useRef(null)

  // Publish the navbar's live height so pages can offset their content to sit a
  // fixed 15px below it (consumed as --content-top in global.css). Re-measures
  // on resize and after the display font loads — both change the bar's height.
  useLayoutEffect(() => {
    const el = headerRef.current
    if (!el || typeof window === 'undefined') return
    const setH = () =>
      document.documentElement.style.setProperty('--topbar-h', `${Math.round(el.offsetHeight)}px`)
    setH()
    const ro = new ResizeObserver(setH)
    ro.observe(el)
    document.fonts?.ready?.then(setH)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mql = window.matchMedia('(min-width: 1201px)')
    const onChange = (e) => { if (e.matches) setOpen(false) }
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (open) { setLocked(true); return }
    if (!locked) return
    const t = setTimeout(() => setLocked(false), 420)
    return () => clearTimeout(t)
  }, [open, locked])

  // Switch the page off under the open menu: `inert` stops taps, focus, typing
  // and swipes anywhere in it, the travel map's iframe included (its events
  // never reach this window, so the scroll lock below can't catch them). Held
  // through the close too, so a double tap on a menu item can't land its second
  // tap on whatever was behind it. Set on the element rather than through App's
  // state, so opening the menu still re-renders only the bar.
  useEffect(() => {
    const main = mainRef?.current
    if (!locked || !main) return
    main.inert = true
    return () => { main.inert = false }
  }, [locked, mainRef])

  // Freeze scrolling (desktop wheel, touch drag, and the scrolling keys) while
  // the drawer is open or animating. Done with cancelled events rather than
  // `overflow: hidden` because every page scrolls in its own container, and
  // toggling overflow on them would clip decor and fight the scrollbar gutters.
  useEffect(() => {
    if (!locked || typeof window === 'undefined') return
    const SCROLL_KEYS = new Set([
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar',
    ])
    // The drawer itself is exempt: on a short screen (a phone in landscape) the
    // menu is taller than the space below the bar and scrolls internally, and a
    // blanket preventDefault on touchmove would freeze that too. A touch's
    // target is fixed at touchstart, so this tests where the drag BEGAN.
    const inDrawer = (e) => {
      const el = drawerRef.current
      return !!el && e.target instanceof Node && el.contains(e.target)
    }
    // ...but only while the drawer can actually move that way. Once it's at an
    // end (or when it fits and doesn't scroll at all) the browser hands the
    // gesture on to whatever is behind it, and `overscroll-behavior` only
    // stops that for a box that overflows. `dy` > 0 means scrolling down.
    const drawerCanScroll = (dy) => {
      const el = drawerRef.current?.querySelector('.topbar-drawer-inner')
      if (!el || dy === 0) return false
      return dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1
    }
    const blockIfStuck = (e, dy) => {
      if (inDrawer(e) && drawerCanScroll(dy)) return
      if (e.cancelable) e.preventDefault()
    }
    let touchY = 0
    const onTouchStart = (e) => { touchY = e.touches[0]?.clientY ?? 0 }
    const blockTouch = (e) => {
      const y = e.touches[0]?.clientY ?? touchY
      blockIfStuck(e, touchY - y)
      touchY = y
    }
    const blockWheel = (e) => blockIfStuck(e, e.deltaY)
    const blockKeys = (e) => {
      if (!SCROLL_KEYS.has(e.key)) return
      // Leave typing and button/link activation (space, enter) alone.
      const t = e.target
      if (t?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(t?.tagName)) return
      e.preventDefault()
    }
    window.addEventListener('wheel', blockWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', blockTouch, { passive: false })
    window.addEventListener('keydown', blockKeys)
    return () => {
      window.removeEventListener('wheel', blockWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', blockTouch)
      window.removeEventListener('keydown', blockKeys)
    }
  }, [locked])

  const handleNavigate = (target) => {
    setOpen(false)
    onNavigate?.(target)
  }

  return (
    <header className={`topbar${open ? ' is-open' : ''}`} ref={headerRef}>
      <div className="topbar-inner">
        <button
          type="button"
          className="topbar-monogram"
          onClick={() => handleNavigate('home')}
          aria-label="Home"
        >
          <span>E</span>
          <span className="amp">&amp;</span>
          <span>B</span>
        </button>

        <span className="topbar-current" aria-hidden="true">{PAGE_LABELS[page] ?? ''}</span>

        <nav className="topbar-nav">
          <button
            type="button"
            className={`topbar-link${page === 'home' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('home')}
          >
            Home
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'story' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('story')}
          >
            Our Story
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'party' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('party')}
          >
            Wedding Party
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'schedule' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('schedule')}
          >
            Schedule
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'travel' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('travel')}
          >
            Travel
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'faq' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('faq')}
          >
            FAQ
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'registry' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('registry')}
          >
            Registry
          </button>
          <button
            type="button"
            className={`topbar-link${page === 'rsvp' ? ' is-active' : ''}`}
            onClick={() => handleNavigate('rsvp')}
          >
            RSVP
          </button>
        </nav>

        <div className="topbar-right">
          {onSignOut && (
            <button
              type="button"
              className="topbar-signout topbar-settings"
              onClick={openSettings}
              aria-label="Settings"
            >
              <IconSettings />
              <span className="topbar-signout-lbl">Settings</span>
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              className="topbar-signout"
              onClick={onSignOut}
              aria-label="Sign out"
            >
              <IconSignOut />
              <span className="topbar-signout-lbl">Sign Out</span>
            </button>
          )}
          <button
            type="button"
            className="topbar-burger"
            onClick={() => setOpen(o => !o)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            <span /><span /><span />
          </button>
        </div>
      </div>

      <div className="topbar-drawer" role="menu" ref={drawerRef}>
        <div className="topbar-drawer-track">
          <div className="topbar-drawer-inner">
            <button
              type="button"
              className={`topbar-drawer-link${page === 'home' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('home')}
            >
              <span className="topbar-drawer-link-icon"><IconHome /></span>
              <span className="topbar-drawer-link-lbl">Home</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'story' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('story')}
            >
              <span className="topbar-drawer-link-icon"><IconStory /></span>
              <span className="topbar-drawer-link-lbl">Our Story</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'party' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('party')}
            >
              <span className="topbar-drawer-link-icon"><IconParty /></span>
              <span className="topbar-drawer-link-lbl">Wedding Party</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'schedule' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('schedule')}
            >
              <span className="topbar-drawer-link-icon"><IconSchedule /></span>
              <span className="topbar-drawer-link-lbl">Schedule</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'travel' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('travel')}
            >
              <span className="topbar-drawer-link-icon"><IconTravel /></span>
              <span className="topbar-drawer-link-lbl">Travel</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'faq' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('faq')}
            >
              <span className="topbar-drawer-link-icon"><IconFaq /></span>
              <span className="topbar-drawer-link-lbl">FAQ</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'registry' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('registry')}
            >
              <span className="topbar-drawer-link-icon"><IconRegistry /></span>
              <span className="topbar-drawer-link-lbl">Registry</span>
            </button>
            <button
              type="button"
              className={`topbar-drawer-link${page === 'rsvp' ? ' is-active' : ''}`}
              onClick={() => handleNavigate('rsvp')}
            >
              <span className="topbar-drawer-link-icon"><IconRsvp /></span>
              <span className="topbar-drawer-link-lbl">RSVP</span>
            </button>
            {onSignOut && (
              <button
                type="button"
                className="topbar-drawer-link is-settings"
                onClick={() => { setOpen(false); openSettings() }}
              >
                <span className="topbar-drawer-link-icon"><IconSettings /></span>
                <span className="topbar-drawer-link-lbl">Settings</span>
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                className="topbar-drawer-link is-signout"
                onClick={() => { setOpen(false); onSignOut() }}
              >
                <span className="topbar-drawer-link-icon"><IconSignOut /></span>
                <span className="topbar-drawer-link-lbl">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </div>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </header>
  )
}
