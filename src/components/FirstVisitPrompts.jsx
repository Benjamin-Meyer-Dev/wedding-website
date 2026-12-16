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

// Opens when the login hasn't been shown it yet, and ALWAYS right after the
// email offer has been answered this visit (`handoff`), flag or not: the two
// are one first-visit sequence, so the email popup never ends it alone (say
// the household's email_prompted_at was cleared but this login's flag wasn't).
function PasswordPrompt({ ready, handoff }) {
  const [due, setDue] = useState(false)
  // 'waiting' -> 'open' -> 'done': at most once per mount, so `handoff`
  // staying true doesn't reopen it after it closes
  const [stage, setStage] = useState('waiting')

  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user
      if (!cancelled && user && !user.user_metadata?.[FLAG]) setDue(true)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (stage === 'waiting' && ready && (due || handoff)) setStage('open')
  }, [stage, ready, due, handoff])

  const close = () => {
    setStage('done')
    supabase.auth.updateUser({ data: { [FLAG]: new Date().toISOString() } })
  }

  return stage === 'open' ? <SettingsDialog welcome handoff={handoff} onClose={close} /> : null
}
