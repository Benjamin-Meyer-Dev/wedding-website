import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Eye, EyeOff, Mail, Settings as IconSettings, X } from 'lucide-react'
import { supabase, verifyPassword } from '../lib/Supabase'
import { recallPassword, rememberPassword } from '../lib/RememberedPassword.js'
import EmailLinkPrompt from './EmailLinkPrompt.jsx'
import './EmailPrompt.css'
import './Settings.css'

const MIN_PASSWORD = 6 // Supabase's floor; a stricter project setting surfaces as its own error

// Household settings: shows the login's username (read-only — usernames are
// assigned, see supabase/create-household-logins.sql), brings back the "email
// me the website link" popup, and changes the password.
// Shares the popup look of EmailLinkPrompt (EmailPrompt.css).
// `welcome`: opened for the guest on their first visit (FirstVisitPrompts.jsx)
// rather than from the menu. It adds a line saying why, and where to find
// Settings again, plus a "Not now" button. `handoff`: it opens as the email
// popup closes, so the card waits for that one to clear (EmailPrompt.css).
export default function SettingsDialog({ onClose, welcome = false, handoff = false }) {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  // filled from sign-in when this tab has it (RememberedPassword.js)
  const [current, setCurrent] = useState(recallPassword)
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  // which of the three boxes are showing their password, each on its own eye
  const [shown, setShown] = useState({})
  // which boxes are mid show/hide blur (.is-toggling in Settings.css)
  const [toggling, setToggling] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)
  const [closing, setClosing] = useState(false)
  // "Email me the link": this card fades out as the email popup takes over,
  // and is unmounted (`gone`) once it has
  const [emailOpen, setEmailOpen] = useState(false)
  const [gone, setGone] = useState(false)
  const timersRef = useRef([])
  const cardRef = useRef(null)
  const bodyRef = useRef(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const e = data.session?.user?.email ?? ''
      setEmail(e)
      setUsername(e.split('@')[0])
    })
  }, [])

  // same height-glide as EmailLinkPrompt when the form swaps to the done note
  useLayoutEffect(() => {
    const card = cardRef.current
    const body = bodyRef.current
    if (!card || !body) return
    const setH = () => { card.style.height = `${body.offsetHeight}px` }
    setH()
    const ro = new ResizeObserver(setH)
    ro.observe(body)
    return () => ro.disconnect()
  }, [])

  const close = () => {
    if (closing) return
    setClosing(true)
    timersRef.current.push(setTimeout(onClose, 320))
  }

  // Swap to the email popup rather than stack it on this one. Settings is
  // finished with once it's open: closing that popup closes Settings too.
  const openEmail = () => {
    if (closing) return
    document.activeElement?.blur?.()
    setClosing(true)
    setEmailOpen(true)
    timersRef.current.push(setTimeout(() => setGone(true), 320))
  }

  useEffect(() => () => timersRef.current.forEach(clearTimeout), [])

  // the sign-in page's show/hide (togglePassword in Login.jsx): the text blurs
  // out, the box swaps between dots and letters while it's hidden, then blurs
  // back in. 300ms in all = --dur-base, the eye's flip, with the swap at the
  // midpoint; each half matches the color / text-shadow transition in Settings.css.
  const toggleShown = (key) => {
    setToggling((t) => ({ ...t, [key]: true }))
    timersRef.current.push(
      setTimeout(() => setShown((s) => ({ ...s, [key]: !s[key] })), 150),
      setTimeout(() => setToggling((t) => ({ ...t, [key]: false })), 300),
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!current || !next || !confirm) return setError('Please fill in all three fields.')
    if (next.length < MIN_PASSWORD) return setError(`Your new password needs at least ${MIN_PASSWORD} characters.`)
    if (next !== confirm) return setError('The new passwords don’t match.')
    if (next === current) return setError('That’s already your password.')

    setBusy(true)
    setError(null)
    // the household login is shared, so prove the current password before
    // changing it — checked on a separate client so this session is untouched
    if (!(await verifyPassword(email, current))) {
      setBusy(false)
      return setError('Your current password is incorrect.')
    }
    const { error: updateError } = await supabase.auth.updateUser({ password: next })
    setBusy(false)
    if (updateError) return setError(updateError.message || 'Couldn’t update your password. Please try again.')
    rememberPassword(next)

    document.activeElement?.blur?.()
    setDone(true)
    timersRef.current.push(setTimeout(close, 1800))
  }

  // A password box with an eye at its right end that shows or hides that one
  // password - the sign-in page's eye (Login.jsx), which likewise only appears
  // once the box has something in it, and is left out of the tab order there
  // too. A div, not a span, round the two: `.elp-field span` styles labels.
  const pwInput = (key, value, setValue, label, autoComplete) => {
    const isShown = Boolean(shown[key])
    return (
      <label className="elp-field">
        <span>{label}</span>
        <div className="stg-pw">
          <input
            type={isShown ? 'text' : 'password'}
            value={value}
            autoComplete={autoComplete}
            maxLength={128}
            className={toggling[key] ? 'is-toggling' : ''}
            onChange={(e) => { setValue(e.target.value); setError(null) }}
          />
          <button
            type="button"
            className={`stg-eye${isShown ? ' is-shown' : ''}${value ? ' is-visible' : ''}`}
            onClick={() => toggleShown(key)}
            aria-label={`${isShown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            tabIndex={-1}
          >
            <Eye className="icon-eye" />
            <EyeOff className="icon-eye-off" />
          </button>
        </div>
      </label>
    )
  }

  // portalled to <body>: the navbar that owns this is transformed, which would
  // otherwise trap the fixed overlay inside the bar
  return createPortal(
    <>
      {!gone && (
        <div
          className={`elp-overlay${handoff ? ' elp-overlay--handoff' : ''}${closing ? ' elp-overlay--out' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
        >
          {/* closes from the X only: no outside-click or Escape, so a stray tap
              can't throw away a half-typed password */}
          <div className={`elp-card${done ? ' elp-card--sent' : ''}`} ref={cardRef}>
            <div className="elp-body" ref={bodyRef}>
              {done ? (
                <div className="elp-sent">
                  <Check aria-hidden="true" />
                  <p>Password updated!</p>
                </div>
              ) : (
                <>
                  <button type="button" className="stg-close" onClick={close} disabled={busy} aria-label="Close settings">
                    <X />
                  </button>
                  <h2 className="elp-title">Settings</h2>
                  {welcome && (
                    <p className="elp-text">
                      Welcome! If you&rsquo;d like, you can change the password we gave you to
                      one that&rsquo;s easier to remember. You can come back here any time,
                      from Settings <IconSettings className="elp-inline-icon" aria-hidden="true" /> in
                      the menu.
                    </p>
                  )}

                  <div className="stg-username">
                    <span>Username</span>
                    {/* the row keeps its height while the session loads (CSS),
                        so the card doesn't grow mid-entrance */}
                    <p>{username}</p>
                  </div>

                  <section className="stg-section">
                    <h3 className="stg-form-head">Website link</h3>
                    <p className="elp-text">
                      We can email you a link to our website, so it&rsquo;s easy to find
                      whenever you need it.
                    </p>
                    <div className="elp-actions stg-actions">
                      <button type="button" className="elp-btn elp-btn--ghost" onClick={openEmail} disabled={busy}>
                        <Mail /> Email me the link
                      </button>
                    </div>
                  </section>

                  <form className="stg-form" onSubmit={submit} noValidate>
                    {/* lets password managers pair the new password with this login */}
                    <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
                    <h3 className="stg-form-head">Change password</h3>
                    {pwInput('current', current, setCurrent, 'Current password', 'current-password')}
                    {pwInput('next', next, setNext, 'New password', 'new-password')}
                    {pwInput('confirm', confirm, setConfirm, 'Confirm new password', 'new-password')}
                    {error && <p className="elp-error" role="alert">{error}</p>}
                    <div className={`elp-actions${welcome ? '' : ' stg-actions'}`}>
                      {welcome && (
                        <button type="button" className="elp-btn elp-btn--ghost" onClick={close} disabled={busy}>
                          Not now
                        </button>
                      )}
                      <button type="submit" className="elp-btn" disabled={busy}>
                        {busy ? 'Saving…' : 'Update password'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {emailOpen && <EmailLinkPrompt fromSettings onClose={onClose} />}
    </>,
    document.body,
  )
}
