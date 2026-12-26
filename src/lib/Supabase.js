import { createClient } from '@supabase/supabase-js'
import { AUTH_STORAGE_KEY, dropSessionIfAway } from './IdleLogout.js'
import { forgetPassword, isGivenPassword, recallPassword } from './RememberedPassword.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  // eslint-disable-next-line no-console
  console.warn(
    'Supabase env vars missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local'
  )
}

// Before the client reads its stored session: a guest who has been away past
// the limit starts signed out (see IdleLogout.js).
dropSessionIfAway()

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: AUTH_STORAGE_KEY },
})

// however the session ends (Sign Out, idle logout), drop the remembered password
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') forgetPassword() })

// A throwaway, storage-less client for questions asked on the side, so the main
// client fires no auth events (which would reload the household and flash the
// page, or sign the guest out).
const sideClient = () => createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false, storageKey: 'eb-verify' },
})

// Checks a password without touching the signed-in session.
export async function verifyPassword(email, password) {
  const { error } = await sideClient().auth.signInWithPassword({ email, password })
  return !error
}

// ---- Has the family changed its password? ----
// The login is shared, and changing its password ends every session but the
// one that changed it. So a session the server no longer knows means another
// device changed it. (Signing out ends only that device's own session.)
export const isSessionEnded = (error) => error?.name === 'AuthSessionMissingError'

// Stamped on the login with the new password (SettingsDialog.jsx).
export const PASSWORD_CHANGED = 'password_changed_at'

const CHECK_MAX_MS = 1500 // a popup waits on this, so a slow network can't hold it up

// The login as the server has it now, not as it was at this device's sign-in.
async function fetchLogin() {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return { ended: true, user: null }
  const reply = await Promise.race([
    sideClient().auth.getUser(data.session.access_token),
    new Promise((resolve) => { setTimeout(resolve, CHECK_MAX_MS, null) }),
  ])
  // no answer: go by what this device knows
  return { ended: isSessionEnded(reply?.error), user: reply?.data?.user ?? data.session.user }
}

export const passwordChangedElsewhere = async () => (await fetchLogin()).ended

// Whether the login still has the password we gave the family. The one typed
// at sign-in says so by its shape, which also covers those changed before
// PASSWORD_CHANGED existed; a tab that doesn't have it goes by the stamp.
const isGiven = (user) => {
  const typed = recallPassword()
  return typed ? isGivenPassword(typed) : !user?.user_metadata?.[PASSWORD_CHANGED]
}

// As far as this device knows: no waiting on the network.
export async function seemsGivenPassword() {
  const { data } = await supabase.auth.getSession()
  return isGiven(data.session?.user)
}

// The same, but asking the server whether another device has changed it since.
export async function hasGivenPassword() {
  if (!(await seemsGivenPassword())) return false
  const { ended, user } = await fetchLogin()
  return !ended && isGiven(user)
}
