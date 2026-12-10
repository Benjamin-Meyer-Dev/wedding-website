// ---- Ask again for a photo whose download failed ----
// A browser never retries an image on its own: one dropped request (a phone
// moving between Wi-Fi and cellular, a connection reset mid-download) left the
// photo broken until the page was reloaded, which on Our Story looked like an
// empty white card with the milestone's alt text in its corner. Pass this as an
// <img>'s onError and it asks again a few times, backing off. Each attempt adds
// a throwaway ?retry=n, so nothing cached from the failed request is reused.
// GitHub Pages ignores the query and serves the same file.
//
// It edits the element directly rather than going through React state. React
// only writes src/srcset when their props change, so the retried URLs stay put,
// and no extra render or layout pass happens. `onGiveUp` runs once the last
// attempt has failed too, for a caller that has a fallback to show instead.

const DELAYS = [400, 1500, 4000]

function withRetry(url, n) {
  const u = new URL(url, document.baseURI)
  u.searchParams.set('retry', n)
  return u.href
}

export function retryImage(event, onGiveUp) {
  const img = event.currentTarget
  const n = Number(img.dataset.retry || 0)
  if (n >= DELAYS.length) {
    onGiveUp?.()
    return
  }
  img.dataset.retry = String(n + 1)
  setTimeout(() => {
    if (!img.isConnected) return
    // srcset first: the browser picks from it, and setting src last starts
    // exactly one new request.
    if (img.srcset) {
      img.srcset = img.srcset.split(',').map((candidate) => {
        const [url, ...descriptors] = candidate.trim().split(/\s+/)
        return [withRetry(url, n + 1), ...descriptors].join(' ')
      }).join(', ')
    }
    img.src = withRetry(img.getAttribute('src'), n + 1)
  }, DELAYS[n])
}
