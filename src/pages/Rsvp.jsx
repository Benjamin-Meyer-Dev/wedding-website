import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Annoyed as IconAnnoyed, Check as IconCheck, X as IconX, ChevronLeft, ChevronRight, Leaf, Utensils, ZoomIn } from 'lucide-react'
import { supabase } from '../lib/Supabase'
import { useHousehold } from '../lib/HouseholdContext.jsx'
import { RSVP_LOCK, useDeadlinePassed } from '../lib/Deadlines.js'
import { isPartyMember } from '../lib/PartyMembers.js'
import Lightbox from '../components/Lightbox.jsx'
import './Rsvp.css'
import beefImg from '../assets/rsvp/Beef.jpg'
import chickenImg from '../assets/rsvp/Chicken.jpg'
import pastaImg from '../assets/rsvp/Pasta.jpg'

// Each meal's photo lives in src/assets/rsvp and is imported at the top. A meal
// with `image: null` shows a placeholder (a tinted panel with a utensils icon)
// instead, and has no photo to open.
const MEAL_OPTIONS = [
  {
    value: 'beef',
    label: 'Beef',
    desc: 'Beef tenderloin with wild mushroom demi.',
    image: beefImg,
  },
  {
    value: 'chicken',
    label: 'Chicken',
    desc: 'Pan-roasted chicken supreme with garlic cream.',
    image: chickenImg,
  },
  {
    value: 'pasta',
    label: 'Pasta',
    desc: 'Tri-colour cheese tortellini with spinach, roasted tomatoes, garlic, and pesto cream.',
    image: pastaImg,
  },
]

// Dietary checkboxes, independent of the main: a guest can tick any number.
// Stored as an array in rsvps.dietary_prefs, always in this order.
const DIETARY_OPTIONS = [
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'gluten_free', label: 'Gluten-free' },
  { value: 'dairy_free', label: 'Dairy-free' },
]

// Pasta is the only meat-free main, so ticking either of these picks it for
// the guest, and picking a meat main unticks them. Only on the action itself:
// unticking a pref or deselecting a meal leaves the other side alone.
const MEAT_FREE_PREFS = new Set(['vegetarian', 'vegan'])
const MEAT_FREE_MEAL = 'pasta'

// Allowed values, mirrored by DB CHECK constraints (migrations/0011_menu_dietary_prefs.sql).
const MEAL_VALUES = new Set(MEAL_OPTIONS.map((o) => o.value))
const MAX_NOTES = 500

// Known values only, in DIETARY_OPTIONS order. One fixed order means two
// selections can be compared with a plain join (see sameAnswer).
function cleanPrefs(value) {
  const picked = new Set(Array.isArray(value) ? value : [])
  return DIETARY_OPTIONS.filter((o) => picked.has(o.value)).map((o) => o.value)
}

// Defence in depth: the database is the real boundary (a session can hit the
// REST API directly), but we normalise here so only known-good values are sent.
function cleanNotes(value) {
  if (typeof value !== 'string') return null
  // keep tab (9) and newline (10); drop other control characters and DEL (127)
  let out = ''
  for (const ch of value) {
    const code = ch.codePointAt(0)
    if (code === 9 || code === 10 || (code >= 32 && code !== 127)) out += ch
  }
  out = out.trim()
  return out ? out.slice(0, MAX_NOTES) : null
}

function emptyDraft() {
  return { attending: null, meal_choice: null, dietary_prefs: [], dietary_notes: '' }
}

// The wedding party doesn't get to decline: both sides of their toggle accept,
// with the first chosen from the start. The database only knows "yes", so which
// of the two they picked is remembered on this device alone, by guest id.
const BEGRUDGING_KEY = 'eb:begrudging'
function readBegrudging() {
  try {
    return JSON.parse(localStorage.getItem(BEGRUDGING_KEY)) ?? {}
  } catch {
    return {}
  }
}

// The loaded answers, with every wedding party member who hasn't answered yet
// down as accepting. As a draft that differs from the database it autosaves
// like any other change, so what the card shows is what the couple gets. A
// "no" already in the database (put there by hand) is left alone.
function withPartyAccepted(answers, guests) {
  const next = { ...answers }
  for (const g of guests) {
    if (isPartyMember(g) && next[g.id].attending === null) {
      next[g.id] = { ...next[g.id], attending: 'yes' }
    }
  }
  return next
}

const SAVE_DELAY_MS = 600 // autosave this long after the last change
const RETRY_MS = 5000     // and again this often while a save keeps failing

// The hint the database's deadline trigger puts on a late save
// (supabase/migrations/0013_rsvp_deadline.sql).
const CLOSED_HINT = 'rsvps_closed'

function sameAnswer(a, b) {
  return a.attending === b.attending
    && a.meal_choice === b.meal_choice
    && a.dietary_prefs.join() === b.dietary_prefs.join()
    && (a.dietary_notes ?? '') === (b.dietary_notes ?? '')
}

// The guests whose draft differs from what the database holds.
function changedGuests(drafts, saved) {
  return Object.keys(drafts).filter((id) => !sameAnswer(drafts[id], saved[id] ?? emptyDraft()))
}

// One guest's draft as an rsvps row, every value whitelisted before it leaves
// the browser.
function toRow(guestId, householdId, d) {
  const attending = d.attending === 'yes' || d.attending === 'no' ? d.attending : null
  const yes = attending === 'yes'
  return {
    guest_id: guestId,
    household_id: householdId,
    attending,
    meal_choice: yes && MEAL_VALUES.has(d.meal_choice) ? d.meal_choice : null,
    dietary_prefs: yes ? cleanPrefs(d.dietary_prefs) : [],
    dietary_notes: yes ? cleanNotes(d.dietary_notes) : null,
  }
}

export default function Rsvp() {
  const { householdId, guests, loading: householdLoading, error: householdError } = useHousehold()
  const [drafts, setDrafts] = useState({})
  const [saved, setSaved] = useState({}) // what the database holds, per guest
  const [rsvpsLoading, setRsvpsLoading] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [savedAt, setSavedAt] = useState(null)
  // From RSVP_LOCK on, every card is read-only: the answers still show, but
  // nothing can be changed. The database says so too if this device's clock
  // is behind, and its word counts (see save()).
  const [serverClosed, setServerClosed] = useState(false)
  const locked = useDeadlinePassed(RSVP_LOCK) || serverClosed
  // For save(), which runs outside renders (see below): `saved` as it stands
  // mid-save, the latest drafts, and the save's own bookkeeping.
  const savedRef = useRef({})
  const live = useRef(null)
  live.current = { drafts, householdId, locked }
  const saveState = useRef({ running: false, again: false, retry: 0, mounted: true })
  const [begrudging, setBegrudging] = useState(readBegrudging) // guest id -> true
  const [active, setActive] = useState(0)        // which guest the carousel is showing
  const [extrasAnimating, setExtrasAnimating] = useState(false)
  const swipeRef = useRef(null) // touch start {x, y} for swipe-to-change-card
  // The meal photo blown up in the lightbox, or null. Just the one photo,
  // faded up in place: it doesn't fly out of its tile like the Story prints
  // do, and there's no swiping on to the other meals.
  const [zoom, setZoom] = useState(null)
  const zoomPhotos = useMemo(() => (zoom ? [zoom] : []), [zoom])
  const closeZoom = useCallback(() => setZoom(null), [])
  const viewportRef = useRef(null) // carousel viewport — height follows the active slide

  // Pin the viewport's height to the ACTIVE slide and keep it pinned as that
  // slide resizes (meal section expanding, textarea growing). height:auto
  // can't animate, so an explicit pixel height + the CSS transition on
  // .rsvp-viewport is what lets the deck glide between a tall accepting card
  // and a short declined one instead of snapping.
  const safeActiveIdx = Math.min(active, Math.max(0, guests.length - 1))
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    const slide = vp.querySelectorAll('.rsvp-slide')[safeActiveIdx]
    if (!slide) return
    const setH = () => { vp.style.height = `${slide.offsetHeight}px` }
    setH()
    const ro = new ResizeObserver(setH)
    ro.observe(slide)
    return () => ro.disconnect()
  }, [safeActiveIdx, guests.length, rsvpsLoading, householdLoading])

  // On a guest change, glide the scene back to the top: on mobile the user may
  // be scrolled deep into a tall accepting card when they page, and the next
  // guest's name + accept/decline toggle live at the top of the new card.
  useEffect(() => {
    viewportRef.current?.closest('.scene')?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [safeActiveIdx])

  useEffect(() => {
    if (householdLoading || !householdId || guests.length === 0) return
    let cancelled = false
    setRsvpsLoading(true)
    setLoadError(null)

    supabase
      .from('rsvps')
      .select('guest_id, attending, meal_choice, dietary_prefs, dietary_notes')
      .eq('household_id', householdId)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setLoadError(error)
          setRsvpsLoading(false)
          return
        }
        const next = {}
        for (const g of guests) next[g.id] = emptyDraft()
        for (const row of data ?? []) {
          next[row.guest_id] = {
            attending: row.attending ?? null,
            meal_choice: row.meal_choice ?? null,
            dietary_prefs: cleanPrefs(row.dietary_prefs),
            dietary_notes: row.dietary_notes ?? '',
          }
        }
        savedRef.current = next
        setSaved(next)
        // past the deadline nothing can be saved, so show only what was
        setDrafts(Date.now() < RSVP_LOCK.getTime() ? withPartyAccepted(next, guests) : next)
        setRsvpsLoading(false)
      })

    return () => { cancelled = true }
  }, [householdLoading, householdId, guests])

  const isDirty = useMemo(() => changedGuests(drafts, saved).length > 0, [drafts, saved])

  // Once locked, the cards show what was saved. An edit still waiting on its
  // autosave at the deadline would otherwise stay on screen, looking kept.
  useEffect(() => {
    if (locked) setDrafts(savedRef.current)
  }, [locked])

  const setField = (guestId, field, value) => {
    if (locked) return
    setDrafts((d) => {
      const next = { ...(d[guestId] ?? emptyDraft()), [field]: value }
      if (field === 'attending' && value !== 'yes') {
        next.meal_choice = null
        next.dietary_prefs = []
        next.dietary_notes = ''
      }
      return { ...d, [guestId]: next }
    })
  }

  const toggleDiet = (guestId, current, value) => {
    const adding = !current.includes(value)
    const next = adding ? [...current, value] : current.filter((v) => v !== value)
    setField(guestId, 'dietary_prefs', cleanPrefs(next))
    if (adding && MEAT_FREE_PREFS.has(value)) setField(guestId, 'meal_choice', MEAT_FREE_MEAL)
  }

  const pickMeal = (guestId, draft, value) => {
    const next = draft.meal_choice === value ? null : value
    setField(guestId, 'meal_choice', next)
    if (next && next !== MEAT_FREE_MEAL) {
      setField(guestId, 'dietary_prefs', draft.dietary_prefs.filter((v) => !MEAT_FREE_PREFS.has(v)))
    }
  }

  // An answer can be switched but never taken back: tapping the side already
  // chosen does nothing (it used to clear it, leaving the guest unanswered).
  const setAttendance = (guestId, current, value) => {
    if (locked || value === current) return
    // The extras panel already animates the card's height. Let the viewport
    // follow those ResizeObserver updates directly so a second height easing
    // does not trail behind every frame of the open/close transition.
    if ((current === 'yes') !== (value === 'yes')) setExtrasAnimating(true)
    setField(guestId, 'attending', value)
  }

  // The wedding party's toggle: either side is a yes.
  const acceptAs = (guestId, current, grudging) => {
    if (locked) return
    setAttendance(guestId, current, 'yes')
    const next = { ...begrudging, [guestId]: grudging }
    setBegrudging(next)
    try { localStorage.setItem(BEGRUDGING_KEY, JSON.stringify(next)) } catch {}
  }

  const finishExtrasAnimation = (event) => {
    if (event.target === event.currentTarget && event.propertyName === 'grid-template-rows') {
      setExtrasAnimating(false)
    }
  }

  // ---- Saving ----
  // Only guests whose answers changed are sent. The household shares one
  // login, so two phones can be filling in different cards at once, and
  // sending every card let each phone overwrite the other's answers with its
  // own stale copy (as did a tab left open from an earlier visit).
  // The save also runs from timers, page hide and unmount, so it reads the
  // latest state through refs rather than a render's closure.
  const save = useCallback(async () => {
    const s = saveState.current
    clearTimeout(s.retry)
    // One request at a time: two in flight can land out of order and leave the
    // older answer in the database. A save asked for meanwhile is picked up by
    // the loop below, with whatever the drafts are by then.
    if (s.running) { s.again = true; return }
    s.running = true
    let error = null
    let sent = false
    do {
      s.again = false
      const { drafts: now, householdId: hid, locked: closed } = live.current
      // Past the deadline there's nothing to send (the clock is checked here
      // as well, for the moments before the lock's own timer catches up).
      if (closed || Date.now() >= RSVP_LOCK.getTime()) break
      const ids = changedGuests(now, savedRef.current)
      if (!hid || ids.length === 0) break
      setSaving(true)
      ;({ error } = await supabase
        .from('rsvps')
        .upsert(ids.map((id) => toRow(id, hid, now[id])), { onConflict: 'guest_id' }))
      if (error) break
      sent = true
      savedRef.current = { ...savedRef.current, ...Object.fromEntries(ids.map((id) => [id, now[id]])) }
    } while (s.again)
    s.running = false
    setSaving(false)
    // The database turning a save away for the deadline isn't a failure to
    // retry: this device's clock is behind, so lock the page as it would have.
    if (error?.hint === CLOSED_HINT) {
      error = null
      setServerClosed(true)
    }
    setSaveError(error)
    // The browser's own log line is only "400"; this one carries the reason.
    if (error) console.error('RSVP save failed:', error.code, error.message, error.details ?? '')
    if (sent) {
      setSaved(savedRef.current)
      setSavedAt(Date.now())
    }
    // The note promises another go, so keep trying while the page is open.
    if (error && s.mounted) s.retry = setTimeout(save, RETRY_MS)
  }, [])

  // Autosave shortly after the last change.
  useEffect(() => {
    if (!isDirty) return
    const timer = setTimeout(save, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [drafts, isDirty, save])

  // Leaving inside that delay (another page, switching apps, closing the tab)
  // used to drop the last change with the cancelled timer: save it now.
  useEffect(() => {
    const s = saveState.current
    s.mounted = true
    const onVisibility = () => { if (document.visibilityState === 'hidden') save() }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', save)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', save)
      s.mounted = false
      save()
    }
  }, [save])

  if (householdError) {
    return (
      <section className="scene rsvp">
        <div className="rsvp-inner">
          <p className="rsvp-error">We couldn't find your invitation. Please reach out to Elizabeth or Benjamin.</p>
        </div>
      </section>
    )
  }

  if (householdLoading || rsvpsLoading) {
    return <section className="scene rsvp" aria-busy="true" />
  }

  // Blank cards here would look unanswered, and editing one would save over
  // the real answer, so show nothing editable.
  if (loadError) {
    return (
      <section className="scene rsvp">
        <div className="rsvp-inner">
          <p className="rsvp-error">We couldn't load your RSVP. Please refresh the page to try again.</p>
        </div>
      </section>
    )
  }

  if (guests.length === 0) {
    return (
      <section className="scene rsvp">
        <div className="rsvp-inner">
          <p className="rsvp-error">No guests found for your invitation.</p>
        </div>
      </section>
    )
  }

  const total = guests.length
  const safeActive = Math.min(active, total - 1)
  // "Saving…" covers the debounce wait as well as the request, so once the
  // note has appeared it never blanks between edits.
  const saveNote = saveError
    ? "Couldn't save. We'll try again."
    : saving || isDirty ? 'Saving…' : savedAt ? 'All saved ✓' : ''
  const go = (delta) => {
    setExtrasAnimating(false)
    setActive((a) => Math.max(0, Math.min(total - 1, Math.min(a, total - 1) + delta)))
  }

  // Touch swipe (mobile): a clear horizontal drag flips to the prev/next guest,
  // mirroring the arrows. We never preventDefault, so a vertical drag still
  // scrolls the page; we only act on touch-end when the move is decidedly
  // horizontal and past a small threshold (so taps on buttons aren't swipes).
  const onTouchStart = (e) => {
    if (total <= 1) return
    const t = e.touches[0]
    swipeRef.current = { x: t.clientX, y: t.clientY }
  }
  const onTouchEnd = (e) => {
    const start = swipeRef.current
    swipeRef.current = null
    if (!start || total <= 1) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1)
  }

  return (
    <section className="scene rsvp">
      <div className="rsvp-inner">
        <header className="page-head rsvp-head">
          <h1 className="page-title rev" style={{ '--rd': '70ms' }}>Will You Join Us?</h1>
          <p className="page-sub rev" style={{ '--rd': '110ms' }}>
            {locked ? (
              <>
                Our RSVPs are now closed. If anything has changed, please reach
                out to Elizabeth or Benjamin.
              </>
            ) : (
              <>
                Kindly respond by April 1, 2027. If we haven't heard from you by
                then, we'll understand that you can't make it, and you'll be dearly missed.
              </>
            )}
          </p>
        </header>

        <div className="rsvp-deck">
          {/* Desktop-only paging: the wrapper has no box (display: contents) so
              the arrows flank the viewport. On mobile this is hidden — the
              in-card arrows inside each .rsvp-card-head take over. */}
          {total > 1 && (
            <div className="rsvp-pager">
              <button type="button" className="rsvp-nav rsvp-nav--prev" onClick={() => go(-1)} disabled={safeActive === 0} aria-label="Previous guest">
                <ChevronLeft />
              </button>
              <button type="button" className="rsvp-nav rsvp-nav--next" onClick={() => go(1)} disabled={safeActive === total - 1} aria-label="Next guest">
                <ChevronRight />
              </button>
            </div>
          )}

          <div className={`rsvp-viewport${extrasAnimating ? ' is-content-resizing' : ''}`} ref={viewportRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {/* one step = a slide (100% of the track) plus the gap after it */}
            <div className="rsvp-track" style={{ transform: `translateX(calc(-${safeActive} * (100% + var(--slide-gap))))` }}>
              {guests.map((mm, i) => {
                const d = drafts[mm.id] ?? emptyDraft()
                const att = d.attending
                const isActive = i === safeActive
                // Which side of the toggle is lit. For the wedding party both
                // sides accept; one marked "no" by hand gets the usual toggle.
                const party = isPartyMember(mm) && att !== 'no'
                const side = party && att && begrudging[mm.id] ? 'no' : att
                return (
                  <div className="rsvp-slide" key={mm.id} inert={!isActive ? '' : undefined} aria-hidden={!isActive}>
                    <div className={`rsvp-card${att ? ' is-answered' : ''}`}>
                      <div className="rsvp-card-head">
                        {/* mobile-only paging: the arrows live inside the card,
                            flanking the name (desktop hides these and uses the
                            deck-level arrows beside the card instead) */}
                        {total > 1 && (
                          <button type="button" className="rsvp-nav rsvp-nav--card" onClick={() => go(-1)} disabled={safeActive === 0} aria-label="Previous guest">
                            <ChevronLeft />
                          </button>
                        )}
                        <div className="rsvp-card-who">
                          {total > 1 && <span className="rsvp-count">Guest {i + 1} of {total}</span>}
                          <h2 className="rsvp-name">{mm.first_name}</h2>
                        </div>

                        <div className={`rsvp-toggle rsvp-toggle--${side || 'none'}${locked ? ' is-locked' : ''}`} role="radiogroup" aria-label={`${mm.first_name}'s response`}>
                          <span className="rsvp-toggle-thumb" aria-hidden="true" />
                          <button
                            type="button"
                            role="radio"
                            aria-checked={side === 'yes'}
                            disabled={locked}
                            className="rsvp-toggle-opt rsvp-toggle-opt--yes"
                            onClick={() => (party ? acceptAs(mm.id, att, false) : setAttendance(mm.id, att, 'yes'))}
                          >
                            <IconCheck /> Joyfully Accepts
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={side === 'no'}
                            disabled={locked}
                            className="rsvp-toggle-opt rsvp-toggle-opt--no"
                            onClick={() => (party ? acceptAs(mm.id, att, true) : setAttendance(mm.id, att, 'no'))}
                          >
                            {party ? <><IconAnnoyed /> Begrudgingly Accepts</> : <><IconX /> Regretfully Declines</>}
                          </button>
                        </div>
                        {total > 1 && (
                          <button type="button" className="rsvp-nav rsvp-nav--card" onClick={() => go(1)} disabled={safeActive === total - 1} aria-label="Next guest">
                            <ChevronRight />
                          </button>
                        )}
                      </div>

                      <div
                        className={`rsvp-extras${att === 'yes' ? ' is-open' : ''}`}
                        inert={att !== 'yes' ? '' : undefined}
                        onTransitionEnd={finishExtrasAnimation}
                      >
                        <div className="rsvp-extras-inner">
                          <fieldset className="rsvp-meals">
                            <legend className="rsvp-field-lbl rsvp-menu-label">Choose a meal</legend>
                            <div
                              className="rsvp-meal-grid"
                              role="radiogroup"
                              aria-label={`${mm.first_name}'s meal choice`}
                            >
                              {MEAL_OPTIONS.map(({ value, label, desc, image }) => {
                                const selected = d.meal_choice === value
                                return (
                                  <button
                                    key={value}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    // aria-disabled, not disabled: once locked the
                                    // photo can still be opened, just not picked
                                    aria-disabled={locked || undefined}
                                    className={`rsvp-meal-tile${selected ? ' is-on' : ''}${image ? ' has-image' : ''}`}
                                    data-meal={value}
                                    onClick={(e) => {
                                      // A click on the photo blows it up; anywhere
                                      // else on the tile picks the meal. The keyboard
                                      // (Enter / Space) always picks.
                                      if (image && e.target.closest('.rsvp-meal-image')) {
                                        setZoom(image)
                                        return
                                      }
                                      if (locked) return
                                      pickMeal(mm.id, d, value)
                                    }}
                                  >
                                    <span
                                      className="rsvp-meal-image"
                                      style={image ? { backgroundImage: `url(${image})` } : undefined}
                                    >
                                      {image
                                        ? <span className="rsvp-meal-zoom" aria-hidden="true"><ZoomIn /></span>
                                        : <Utensils aria-hidden="true" />}
                                    </span>
                                    <span className="rsvp-meal-veil" />
                                    <span className="rsvp-meal-text">
                                      <span className="rsvp-meal-lbl">
                                        {label}
                                        {/* the meat-free main: a leaf marks it vegetarian */}
                                        {value === MEAT_FREE_MEAL && (
                                          <span className="rsvp-meal-veg" role="img" aria-label="Vegetarian" title="Vegetarian">
                                            <Leaf aria-hidden="true" />
                                          </span>
                                        )}
                                      </span>
                                      <span className="rsvp-meal-desc">{desc}</span>
                                    </span>
                                  </button>
                                )
                              })}
                            </div>
                          </fieldset>

                          <fieldset className="rsvp-diet">
                            <legend className="rsvp-field-lbl rsvp-menu-label">Dietary needs (optional)</legend>
                            <div className="rsvp-diet-grid">
                              {DIETARY_OPTIONS.map(({ value, label }) => {
                                const on = d.dietary_prefs.includes(value)
                                return (
                                  <label key={value} className={`rsvp-diet-opt${on ? ' is-on' : ''}${locked ? ' is-locked' : ''}`}>
                                    <input
                                      type="checkbox"
                                      className="rsvp-diet-input"
                                      checked={on}
                                      disabled={locked}
                                      onChange={() => toggleDiet(mm.id, d.dietary_prefs, value)}
                                    />
                                    <span className="rsvp-diet-box" aria-hidden="true"><IconCheck /></span>
                                    <span className="rsvp-diet-lbl">{label}</span>
                                  </label>
                                )
                              })}
                            </div>
                          </fieldset>

                          {/* once locked, an empty box would only invite typing
                              that can't be kept, so it goes */}
                          {!(locked && !d.dietary_notes) && (
                            <label className="rsvp-field">
                              <span className="rsvp-field-lbl">Other dietary restrictions or allergies (optional)</span>
                              <textarea
                                value={d.dietary_notes}
                                onChange={(e) => setField(mm.id, 'dietary_notes', e.target.value)}
                                readOnly={locked}
                                rows={2}
                                maxLength={500}
                                placeholder="Allergies, intolerances, anything else we should know."
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {total > 1 && (
          <div className="rsvp-dots" role="tablist" aria-label="Guests">
            {guests.map((mm, i) => {
              const a = (drafts[mm.id] ?? emptyDraft()).attending
              return (
                <button
                  key={mm.id}
                  type="button"
                  role="tab"
                  aria-selected={i === safeActive}
                  className={`rsvp-dot${i === safeActive ? ' is-on' : ''}${a ? ' is-done' : ''}`}
                  onClick={() => setActive(i)}
                  aria-label={`Go to ${mm.first_name}`}
                />
              )
            })}
          </div>
        )}

        {/* Always in the DOM (a live region must exist before its text
            changes), but out of the layout (Rsvp.css), so showing it never
            moves the page. */}
        <p className={`rsvp-savenote${saveNote ? ' is-on' : ''}`} aria-live="polite">
          <span className="rsvp-savenote-text">{saveNote}</span>
        </p>
      </div>
      {/* Out here, not beside the tile: React bubbles events out of a portal up
          the component tree, so inside the deck a tap in the lightbox would
          also reach the tile's click and the carousel's swipe. */}
      {zoom && <Lightbox photos={zoomPhotos} index={0} onClose={closeZoom} />}
    </section>
  )
}
