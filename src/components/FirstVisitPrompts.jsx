import { useCallback, useEffect, useState } from 'react'
import { hasGivenPassword, seemsGivenPassword } from '../lib/Supabase'
import { useHousehold } from '../lib/HouseholdContext.jsx'
import { markPrompted, wasPrompted } from '../lib/PromptedDevices.js'
import EmailLinkPrompt from './EmailLinkPrompt.jsx'
import SettingsDialog from './SettingsDialog.jsx'

// The first-visit popups, one after the other: the offer to email the site
// link, then Settings, opened for the guest so they can change the password
// they were given. Each is shown once per device (PromptedDevices.js), and only
// while the family still has the password we gave it. Once one of them has
// changed it, nobody gets either: they have been through this, and as the login
// is shared, inviting the next to change it again would lock out the first.
// (Both are still in Settings.) Mounted inside the app gate, so a sign-out
// resets the sequence for whoever signs in next.
export default function FirstVisitPrompts({ ready }) {
  const { householdId } = useHousehold()
  // the family still has the password we gave it, so the sequence can start
  const [started, setStarted] = useState(false)
  // null until the email offer is settled: 'skipped' (answered on an earlier
  // visit) or 'answered' (closing now, so Settings takes over from it)
  const [emailStep, setEmailStep] = useState(null)
  const [passwordDue, setPasswordDue] = useState(false)
  // 'waiting' -> 'open' -> 'done': at most once per mount
  const [stage, setStage] = useState('waiting')

  // Changed already: this device is marked as if it had answered, as a later tab
  // may not be able to tell (it doesn't have the password typed at sign-in, and
  // one changed before PASSWORD_CHANGED existed has no stamp).
  useEffect(() => {
    if (!householdId) return
    let cancelled = false
    seemsGivenPassword().then((given) => {
      if (cancelled) return
      if (given) return setStarted(true)
      markPrompted('email', householdId)
      markPrompted('password', householdId)
    })
    return () => { cancelled = true }
  }, [householdId])

  // Asked as late as possible, since someone else may change the password while
  // the email offer is on this screen: as that closes, or straight away when
  // it was skipped.
  const checkPassword = useCallback(async () => {
    if (wasPrompted('password', householdId)) return
    if (await hasGivenPassword()) setPasswordDue(true)
    else markPrompted('password', householdId)
  }, [householdId])

  useEffect(() => {
    if (emailStep === 'skipped') checkPassword()
  }, [emailStep, checkPassword])

  useEffect(() => {
    if (stage === 'waiting' && ready && emailStep && passwordDue) setStage('open')
  }, [stage, ready, emailStep, passwordDue])

  // marked however it closes, like the email offer
  const close = () => {
    setStage('done')
    markPrompted('password', householdId)
  }

  return (
    <>
      {started && <EmailLinkPrompt ready={ready} onDone={setEmailStep} beforeClose={checkPassword} />}
      {stage === 'open' && (
        <SettingsDialog welcome handoff={emailStep === 'answered'} onClose={close} />
      )}
    </>
  )
}
