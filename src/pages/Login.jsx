import { useEffect, useId, useRef, useState } from 'react'
import { Eye, EyeOff, CircleAlert, Check, Gift } from 'lucide-react'
import heroPhoto from '../assets/home/HomePage.jpg'
import { supabase } from '../lib/Supabase'
import { SITE_OPEN, hasEarlyAccess, useDeadlinePassed } from '../lib/Deadlines.js'
import {
  forgetPassword, offerToSavePassword, readRememberChoice, rememberPassword, saveRememberChoice,
} from '../lib/RememberedPassword.js'
import { retryImage } from '../lib/RetryImage.js'
import './Login.css'

const USERNAME_DOMAIN = 'wedding.local'

// Usernames are guests' names or initials squashed together ("annatom",
// "delg", scripts/create-household-logins.mjs), so forgive however a guest
// types them: "Anna & Tom", "Ánna-Tom" and "D.E.L.G." all sign in. Keep
// in sync with slug() in that script and in supabase/create-household-logins.sql.
const normalizeUsername = (s) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64)

// The last username that signed in on this device with "Remember Me"
// ticked. localStorage, unlike the password, which past this tab is only kept
// by the browser's password manager (RememberedPassword.js): a username isn't
// a secret, and it has to outlive the tab, sign-out and the idle logout
// (clearStoredAuth leaves it alone).
const USERNAME_KEY = 'eb:username'
const readSavedUsername = () => {
  try {
    return localStorage.getItem(USERNAME_KEY) ?? ''
  } catch {
    return '' // storage blocked — the guest types it instead
  }
}
const saveUsername = (u) => {
  try {
    if (u) localStorage.setItem(USERNAME_KEY, u)
    else localStorage.removeItem(USERNAME_KEY)
  } catch {}
}

export default function Login() {
  const usernameId = useId()
  const [username, setUsername] = useState(readSavedUsername)
  const [remember, setRemember] = useState(readRememberChoice)
  const [password, setPassword] = useState('')
  // the eye flips the moment it's clicked; the box only swaps dots/letters at
  // the blur's midpoint (togglePassword below)
  const [showPassword, setShowPassword] = useState(false)
  const [pwTextShown, setPwTextShown] = useState(false)
  const [pwAnimating, setPwAnimating] = useState(false)
  // Errors surface as a toast pill at the top of the screen (no inline text).
  // `id` keys the element so back-to-back failures replay the drop-in.
  const [alert, setAlert] = useState(null) // { id, text, tone, leaving }
  const [loading, setLoading] = useState(false)
  // Before SITE_OPEN the card says when the site opens, and only the
  // early-access logins can sign in. Flips by itself at the opening.
  const siteOpen = useDeadlinePassed(SITE_OPEN)

  // tone: 'error' (red), or 'info' for the not-open-yet reply
  const showAlert = (text, tone = 'error') => setAlert({ id: Date.now(), text, tone, leaving: false })

  // Auto-dismiss: hold ~5s, play the slide-out, then unmount.
  useEffect(() => {
    if (!alert) return
    const t = alert.leaving
      ? setTimeout(() => setAlert(null), 300)
      : setTimeout(() => setAlert((a) => (a && a.id === alert.id ? { ...a, leaving: true } : a)), 5000)
    return () => clearTimeout(t)
  }, [alert])

  // ---- Enter on a PC ----
  // Enter in a field already submits (the form's own behaviour), but the page
  // loads with nothing focused, so a guest whose username is remembered, or
  // whose browser filled both boxes in, pressed Enter and nothing happened.
  const usernameRef = useRef(null)
  const passwordRef = useRef(null)
  const submitRef = useRef(null)

  // With a mouse, start in the first empty box: the password when the
  // username is remembered. Not on touch screens, where focusing a box opens
  // the keyboard over the page before the guest has asked for it.
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const box = username ? passwordRef.current : usernameRef.current
    box?.focus({ preventScroll: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // And Enter anywhere else on the login (after a click on the background,
  // say) presses Login. Controls keep their own Enter: the boxes and the
  // checkbox submit by themselves, and a focused button presses itself.
  // Clicking the button, not submitting the form, so it does nothing while
  // it's disabled mid-sign-in.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.repeat || e.isComposing || e.defaultPrevented) return
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.target instanceof Element && e.target.closest('input, button, a, select, textarea, [contenteditable]')) return
      e.preventDefault()
      submitRef.current?.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Unticking forgets the saved username at once, not at the next sign-in, so
  // walking away from the login screen leaves no trace of it. Ticking saves
  // nothing yet: a login is only saved by a sign-in that worked. (A password
  // the browser has saved is the guest's to delete there; a site can't.)
  const toggleRemember = (on) => {
    setRemember(on)
    saveRememberChoice(on)
    if (!on) saveUsername('')
  }

  // The eye starts its flip and the text starts blurring out on the same
  // click; the box swaps dots/letters at the midpoint (the eye is edge-on
  // then) and blurs back in. 300ms in all = --dur-base, the eye's flip in
  // Login.css.
  const togglePassword = () => {
    const next = !showPassword
    setShowPassword(next)
    setPwAnimating(true)
    setTimeout(() => setPwTextShown(next), 150)
    setTimeout(() => setPwAnimating(false), 300)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setAlert(null)
    const cleanUsername = normalizeUsername(username)
    // Not open yet: turn the guest away without trying their password, so a
    // right one and a wrong one get the same answer. The clock is read here as
    // well as through `siteOpen`, for the moments before its timer catches up.
    if (Date.now() < SITE_OPEN.getTime() && !hasEarlyAccess(cleanUsername)) {
      showAlert('Nice try! No unwrapping until December 25.', 'info')
      return
    }
    if (!cleanUsername || !password) {
      showAlert('Please enter your username and password.')
      return
    }
    setLoading(true)
    // remembered first: SIGNED_IN fires before signInWithPassword resolves
    rememberPassword(password)
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: `${cleanUsername}@${USERNAME_DOMAIN}`,
      password,
    })
    setLoading(false)
    if (authError) {
      forgetPassword()
      // the login is shared, so a password that used to work may be out of date
      showAlert('Invalid username or password. Someone in your family may have changed it.')
      return
    }
    // only after a sign-in that worked, so a typo is never remembered; with
    // the box unticked, forget any username saved before (e.g. by another tab)
    saveUsername(remember ? cleanUsername : '')
    // the box shows the username as we save it, not as typed ("Anna & Tom"),
    // before the form goes: Safari and Firefox save what's in the box, and
    // only fill the password in later if that matches the username we put there
    setUsername(cleanUsername)
    if (remember) offerToSavePassword(cleanUsername, password)
  }

  return (
    <section className={`scene login${siteOpen ? '' : ' login--locked'}`}>
      {alert && (
        <div
          key={alert.id}
          className={`login-alert login-alert--${alert.tone}${alert.leaving ? ' login-alert--out' : ''}`}
          role="alert"
        >
          <span className="login-alert-icon" aria-hidden="true">
            {alert.tone === 'info' ? <Gift /> : <CircleAlert />}
          </span>
          <span>{alert.text}</span>
        </div>
      )}
      <figure className="login-figure">
        <span className="login-frame">
          <img
            src={heroPhoto}
            alt="Elizabeth and Benjamin"
            className="login-img"
            width="1068"
            height="1600"
            fetchpriority="high"
            decoding="async"
            draggable={false}
            onError={retryImage}
          />
        </span>
      </figure>

      <article className="login-card glass">
        <header className="login-card-head">
          {/* the spans become two lines beside the monogram on phones */}
          <p className="login-tag rev-fall" style={{ '--rd': '130ms' }}><span>Save the</span> <span>Date</span></p>
          <h1 className="login-mono rev-pop" style={{ '--rd': '190ms' }}>
            <span>E</span>
            <span className="amp">&amp;</span>
            <span>B</span>
          </h1>
          <p className="login-date rev" style={{ '--rd': '280ms' }}><span>29 May</span> <span>2027</span></p>
        </header>

        <div className="login-rule rev-grow" style={{ '--rd': '340ms' }} />

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          {/* Until the site opens. The form stays usable for the early-access
              logins; everyone else gets the info alert on submit. */}
          {!siteOpen && (
            <p className="login-notice rev" style={{ '--rd': '355ms' }}>
              <Gift aria-hidden="true" />
              <span className="login-notice-text">
                <strong>No peeking until Christmas!</strong>
                <span className="login-notice-sub">The site is still under the tree. Come back December 25 to unwrap it.</span>
              </span>
            </p>
          )}
          {/* a div, not a wrapping label like the password's: the remember
              box is a label of its own, and labels can't nest */}
          <div className="field rev" style={{ '--rd': '370ms' }}>
            <div className="field-head">
              <label className="field-lbl" htmlFor={usernameId}>Username</label>
              {/* words first so the box sits on their right; the input stays
                  directly before the box for the CSS `input + box` states */}
              <label className="login-remember">
                <span className="login-remember-lbl">Remember Me</span>
                <input
                  type="checkbox"
                  className="login-remember-input"
                  checked={remember}
                  onChange={(e) => toggleRemember(e.target.checked)}
                />
                <span className="login-remember-box" aria-hidden="true"><Check /></span>
              </label>
            </div>
            <input
              ref={usernameRef}
              id={usernameId}
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              spellCheck="false"
              autoCapitalize="off"
              maxLength={64}
              required
            />
          </div>

          <label className="field rev" style={{ '--rd': '420ms' }}>
            <span className="field-lbl">Password</span>
            <div className="field-input-wrap">
              <input
                ref={passwordRef}
                type={pwTextShown ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={pwAnimating ? 'is-toggling' : ''}
                maxLength={128}
                required
              />
              <button
                type="button"
                className={`field-toggle${showPassword ? ' is-shown' : ''}${password ? ' is-visible' : ''}`}
                onClick={togglePassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                <Eye className="icon-eye" />
                <EyeOff className="icon-eye-off" />
              </button>
            </div>
          </label>

          <button ref={submitRef} type="submit" className="login-btn rev" style={{ '--rd': '480ms' }} disabled={loading}>
            {loading ? 'Signing In…' : 'Login'}
          </button>
        </form>
      </article>
    </section>
  )
}
