import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Mail, Settings as IconSettings, X } from 'lucide-react'
import { supabase } from '../lib/Supabase'
import { joinNames, useHousehold } from '../lib/HouseholdContext.jsx'
import { markPrompted, wasPrompted } from '../lib/PromptedDevices.js'
import './EmailPrompt.css'

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/

// One-time post-login popup: offers to email the guest a link to this site.
// "Asked" is tracked per device (PromptedDevices.js), as a family shares one
// login: written when they send OR decline, so the popup never opens by itself
// there again. households.email_prompted_at (migration 0008) is still stamped,
// but only as a record of when the household last answered. There is
// deliberately no dismiss-without-answering: the two buttons are the only
// exits. That first time it also says where to find it again: Settings.
// `ready`: App's intro has finished and the first scene has built in. A
// returning guest's reload mounts this beneath the loading screen, and opening
// straight away dropped the card on top of the half-faded monogram while the
// homepage was still building in.
// `onDone`: told 'skipped' when this device was already asked, or 'answered' as
// the popup starts to close, so the next first-visit popup can follow on
// (FirstVisitPrompts.jsx). `beforeClose` is awaited just before that, so it's
// known by then whether one does.
// `fromSettings`: opened from Settings' "Email me the link" instead. It opens
// straight away, taking over from the Settings card as that one closes
// (handoff, EmailPrompt.css), and fills in the address last sent to. Its
// Cancel calls `onCancel` as it starts to fade, so Settings can come back in.
// `onClose` is called once it has faded out, with 'sent' or 'cancelled'.
export default function EmailLinkPrompt({ ready = true, onDone, beforeClose, fromSettings = false, onCancel, onClose }) {
  const { householdId, guests } = useHousehold()
  const names = joinNames(guests)
  // this device hasn't been asked yet; opens once `ready`
  const [due, setDue] = useState(false)
  const [open, setOpen] = useState(fromSettings)
  const [closing, setClosing] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [declining, setDeclining] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(null) // 'invalid' | 'send'
  const timersRef = useRef([])
  const cardRef = useRef(null)
  const bodyRef = useRef(null)
  const inputRef = useRef(null)

  // Pin the card to its content's pixel height so the swap to the short
  // "Sent!" note shrinks smoothly (height:auto can't animate; the CSS
  // transition on .elp-card does the gliding).
  useLayoutEffect(() => {
    if (!open) return
    const card = cardRef.current
    const body = bodyRef.current
    if (!card || !body) return
    const setH = () => { card.style.height = `${body.offsetHeight}px` }
    setH()
    const ro = new ResizeObserver(setH)
    ro.observe(body)
    return () => ro.disconnect()
  }, [open])

  // play the fade-out, then unmount once it has finished
  const close = async (outcome) => {
    if (beforeClose) await beforeClose()
    setClosing(true)
    onDone?.('answered')
    timersRef.current.push(setTimeout(() => { setOpen(false); onClose?.(outcome) }, 320))
  }

  useEffect(() => () => timersRef.current.forEach(clearTimeout), [])

  useEffect(() => {
    if (!householdId) return
    if (!fromSettings) {
      if (wasPrompted('email', householdId)) onDone?.('skipped')
      else setDue(true)
      return
    }
    let cancelled = false
    supabase
      .from('households')
      .select('email')
      .eq('id', householdId)
      .maybeSingle()
      .then(({ data }) => {
        // never over something the guest has started typing
        if (!cancelled && data?.email) setEmail((typed) => typed || data.email)
      })
    return () => { cancelled = true }
  }, [householdId, onDone, fromSettings])

  // After a sign-in the intro is long over, so this opens immediately: the
  // popup (z 60) mounts UNDER the sign-in curtain (z 70) and is already in
  // place the moment the curtain reveals, before the guest can click anything
  // else. After a reload it waits for the loading screen to finish.
  useEffect(() => {
    if (due && ready) setOpen(true)
  }, [due, ready])

  const stampPrompted = (fields) => {
    markPrompted('email', householdId)
    return supabase
      .from('households')
      .update({ ...fields, email_prompted_at: new Date().toISOString() })
      .eq('id', householdId)
  }

  const decline = async () => {
    inputRef.current?.blur()
    if (!fromSettings) setDeclining(true) // no second press while `beforeClose` runs
    close('cancelled')
    // from Settings it's only a Cancel, back to Settings: this device was
    // asked long ago
    if (fromSettings) onCancel?.()
    else await stampPrompted({})
  }

  const send = async () => {
    const clean = email.trim().toLowerCase()
    if (!EMAIL_RE.test(clean)) {
      setError('invalid')
      return
    }
    setBusy(true)
    setError(null)
    const { error: fnError } = await supabase.functions.invoke('send-site-link', {
      body: { email: clean, name: names },
    })
    if (fnError) {
      setBusy(false)
      setError('send')
      return
    }
    await stampPrompted({ email: clean })
    setBusy(false)
    // drop focus before the input unmounts: password managers (Bitwarden etc.)
    // anchor their overlay to the focused field and leave it stranded over the
    // shrinking card otherwise
    inputRef.current?.blur()
    setSent(true)
    // let the "Sent!" note land, then fade the whole popup away
    timersRef.current.push(setTimeout(() => close('sent'), 2000))
  }

  if (!open || !householdId) return null

  return (
    <div
      className={`elp-overlay${fromSettings ? ' elp-overlay--handoff' : ''}${closing ? ' elp-overlay--out' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Email me the website link"
    >
      <div className={`elp-card${sent ? ' elp-card--sent' : ''}`} ref={cardRef}>
        <div className="elp-body" ref={bodyRef}>
          {sent ? (
            <div className="elp-sent">
              <Mail aria-hidden="true" />
              <p>Sent! Check your inbox.</p>
            </div>
          ) : (
            <>
              <h2 className="elp-title">Keep our website handy!</h2>
              <p className="elp-text">
                Hi{names ? ` ${names}` : ' there'}! Enter your email and we'll send you a link
                to our website, so it's easy to find whenever you need it. No spam,
                just the one email.
              </p>
              <label className="elp-field">
                <span>Email address</span>
                <input
                  ref={inputRef}
                  type="email"
                  value={email}
                  placeholder="you@example.com"
                  autoComplete="email"
                  maxLength={255}
                  data-bwignore="true"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  onChange={(e) => { setEmail(e.target.value); setError(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') send() }}
                />
              </label>
              {error && (
                <p className="elp-error">
                  {error === 'invalid'
                    ? 'That doesn’t look like an email address.'
                    : 'Failed to send, please try again.'}
                </p>
              )}
              <div className="elp-actions elp-actions--even">
                <button type="button" className="elp-btn elp-btn--ghost" onClick={decline} disabled={busy || declining}>
                  <X /> {fromSettings ? 'Cancel' : 'No thanks'}
                </button>
                <button type="button" className="elp-btn" onClick={send} disabled={busy || declining}>
                  <Mail /> {busy ? 'Sending…' : 'Email me the link'}
                </button>
              </div>
              {!fromSettings && (
                <p className="elp-text elp-note">
                  You can also do this later, from
                  Settings <IconSettings className="elp-inline-icon" aria-hidden="true" /> in the menu.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
