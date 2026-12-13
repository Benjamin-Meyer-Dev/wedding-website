import { useEffect, useState } from 'react'
import { supabase } from '../lib/Supabase'
import EmailLinkPrompt from './EmailLinkPrompt.jsx'
import SettingsDialog from './SettingsDialog.jsx'

// The first-visit popups, one after the other: the offer to email the site
// link, then Settings, opened for the guest so they can change the password
// they were given. Mounted inside the app gate, so a sign-out resets the
// sequence for whoever signs in next.
export default function FirstVisitPrompts({ ready }) {
  // null until the email offer is settled: 'skipped' (answered on an earlier
  // visit) or 'answered' (closing now, so Settings takes over from it)
  const [emailStep, setEmailStep] = useState(null)
  return (
    <>
      <EmailLinkPrompt ready={ready} onDone={setEmailStep} />
      <PasswordPrompt ready={ready && emailStep !== null} handoff={emailStep === 'answered'} />
    </>
  )
}

// "Asked" lives in the login's user_metadata rather than a households column:
// one login per household (0008), so it is still once per household, and the
// guest can write it without a migration or a column grant. Stamped when the
// dialog closes, however it closes, like the email offer.
const FLAG = 'password_prompted_at'

function PasswordPrompt({ ready, handoff }) {
  const [due, setDue] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user
      if (!cancelled && user && !user.user_metadata?.[FLAG]) setDue(true)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (due && ready) setOpen(true)
  }, [due, ready])

  const close = () => {
    setOpen(false)
    setDue(false)
    supabase.auth.updateUser({ data: { [FLAG]: new Date().toISOString() } })
  }

  return open ? <SettingsDialog welcome handoff={handoff} onClose={close} /> : null
}
