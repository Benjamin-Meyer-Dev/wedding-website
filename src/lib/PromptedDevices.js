// ---- Which first-visit popups this device has answered ----
// Per device, not per household: a family shares one login, so a mark on the
// login meant whoever signed in first answered for everyone, and the rest never
// saw the popups. localStorage, so it outlives the tab, sign-out and the idle
// logout (clearStoredAuth leaves it alone). The household id is in the key so
// that a borrowed device still asks the next family.
const keyFor = (popup, householdId) => `eb:prompted:${popup}:${householdId}`

export function wasPrompted(popup, householdId) {
  try {
    return localStorage.getItem(keyFor(popup, householdId)) !== null
  } catch {
    return false // storage blocked — it asks again at the next sign-in
  }
}
export function markPrompted(popup, householdId) {
  try { localStorage.setItem(keyFor(popup, householdId), new Date().toISOString()) } catch {}
}
