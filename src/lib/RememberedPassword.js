// The household's password, kept from sign-in so Settings can show it in the
// "Current password" field (Supabase only stores a hash, so it can't be read
// back later). sessionStorage, not localStorage: it lives only as long as this
// tab, never touches disk past that, and is wiped on sign-out / idle logout
// (Supabase.js, IdleLogout.js). A tab without it just shows the field empty.
const KEY = 'eb:pw'

export const rememberPassword = (pw) => { try { sessionStorage.setItem(KEY, pw) } catch {} }
export const forgetPassword = () => { try { sessionStorage.removeItem(KEY) } catch {} }
export function recallPassword() {
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return '' // storage blocked — the guest types it instead
  }
}

// Whether a password is one we handed out: they are all xxxx-xxxx, with no
// 0/o or 1/l/i (new_password() in supabase/reset-household-passwords.sql, and
// password() in scripts/create-household-logins.mjs: keep in sync). Anything
// else is one the family chose.
const GIVEN_PASSWORD = /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/
export const isGivenPassword = (pw) => GIVEN_PASSWORD.test(pw)

// ---- "Remember Me" (Login.jsx) ----
// The box's own state, so a guest who unticks it finds it unticked next time
// (it used to reset to ticked on every visit). Ticked unless turned off here.
const REMEMBER_KEY = 'eb:remember'
export function readRememberChoice() {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== 'off'
  } catch {
    return true
  }
}
export function saveRememberChoice(on) {
  try {
    if (on) localStorage.removeItem(REMEMBER_KEY)
    else localStorage.setItem(REMEMBER_KEY, 'off')
  } catch {}
}

// Keeping the password past this tab is the browser's job, never ours: in
// localStorage it could be read by any script on this origin and by anyone at
// the device, and encrypting it wouldn't help, as the key would have to ship
// with the site. So hand it to the browser's password manager, which asks the
// guest before saving, and fills it into the login form from then on. It
// doesn't ask again for a password it already has, and offers to update one
// that changed. Chrome, Edge and other Chromium browsers only: Safari and
// Firefox have no such call, and offer by themselves after a sign-in.
export async function offerToSavePassword(username, password) {
  if (!window.PasswordCredential) return
  try {
    await navigator.credentials.store(new window.PasswordCredential({ id: username, password }))
  } catch {} // refused or blocked — the guest types it next time
}
