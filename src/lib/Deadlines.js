import { useEffect, useState } from 'react'

// The site's deadlines, as exact moments in Waterloo time. April is daylight
// time there (EDT, UTC-4), hence the -04:00; December is standard time (EST,
// UTC-5).

// The site opens at 12:00 AM on December 25. Until then the login turns guests
// away (with a notice saying when to come back), and a session already on a
// device is signed out, so none of the pages can be reached. Only the logins in
// EARLY_ACCESS get in before then. This is the page's lock alone: the database
// doesn't know about it.
export const SITE_OPEN = new Date('2026-12-25T00:00:00-05:00')

// Usernames (the part of the login's email before the @) let in before
// SITE_OPEN: the test login and the couple's own, for checking the site ahead
// of the opening. Written as the login normalises them (lowercase letters and
// digits only; see normalizeUsername in Login.jsx).
const EARLY_ACCESS = ['test', 'benjaminelizabeth']
export const hasEarlyAccess = (username) => EARLY_ACCESS.includes(username)

// RSVPs lock at the end of April 1 (12:00 AM on April 2), so "respond by
// April 1" includes the whole day. This only locks the page: the database
// turns late saves away on its own (supabase/migrations/0013_rsvp_deadline.sql),
// so a change here must be made there too.
export const RSVP_LOCK = new Date('2027-04-02T00:00:00-04:00')

// The "Book in Our Hotel Block" button on the Travel page switches off at the
// end of April 14 (12:00 AM on April 15), so "book by April 14" includes the
// whole day.
export const HOTEL_BLOCK_LOCK = new Date('2027-04-15T00:00:00-04:00')

// setTimeout's ceiling (~24.8 days). A longer wait would fire at once, so a
// far-off deadline is approached in steps of this.
const MAX_WAIT = 2 ** 31 - 1

// True once `deadline` has passed, flipping by itself if the page is open at
// the moment it does. A laptop asleep or a phone tab in the background can hold
// a timer back past the deadline, so it looks again whenever the page returns.
export function useDeadlinePassed(deadline) {
  const at = deadline.getTime()
  const [passed, setPassed] = useState(() => Date.now() >= at)

  useEffect(() => {
    if (passed) return
    let timer
    const check = () => {
      clearTimeout(timer)
      const left = at - Date.now()
      if (left <= 0) setPassed(true)
      else timer = setTimeout(check, Math.min(left, MAX_WAIT))
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [at, passed])

  return passed
}
