import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import NavBar from './components/NavBar.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import LoadingScreen from './components/LoadingScreen.jsx'
import FirstVisitPrompts from './components/FirstVisitPrompts.jsx'
import BackgroundOrbs from './components/BackgroundOrbs.jsx'
import SceneDecor from './components/SceneDecor.jsx'
import { supabase } from './lib/Supabase'
import { HouseholdProvider } from './lib/HouseholdContext.jsx'
import { isLiteMotion } from './lib/Motion.js'
import { clearStoredAuth, useIdleLogout } from './lib/IdleLogout.js'
import { waitForScene } from './lib/SceneReady.js'
import { playSweep } from './lib/CurtainSweep.js'
import { SITE_OPEN, hasEarlyAccess, useDeadlinePassed } from './lib/Deadlines.js'
import './styles/App.css'

// Everything past the first screen loads as its own chunk. The login and the
// homepage are what a guest actually waits for, so they stay in the initial
// bundle; the rest is fetched in the background once the intro has played (see
// the prefetch effect below), and in the worst case a navigation has the
// curtain's 500ms cover to finish the fetch behind.
const LOADERS = {
  story: () => import('./pages/Story.jsx'),
  party: () => import('./pages/WeddingParty.jsx'),
  schedule: () => import('./pages/Schedule.jsx'),
  travel: () => import('./pages/Travel.jsx'),
  faq: () => import('./pages/Faq.jsx'),
  registry: () => import('./pages/Registry.jsx'),
  rsvp: () => import('./pages/Rsvp.jsx'),
}
const PAGES = Object.fromEntries(
  Object.entries(LOADERS).map(([name, load]) => [name, lazy(load)]),
)

// ---- Which scene a refresh lands on ----
// There is no router here (one full-screen scene at a time, swapped behind the
// curtain), so `page` is plain state and a reload would always drop the guest
// back on the homepage. Persist it per TAB in sessionStorage: reloading — or
// restoring the tab — returns you to the scene you were on, while opening the
// site fresh in a new tab still starts at the homepage, which is the right
// first impression for a guest arriving from the emailed link.
// The stored value is validated against the known page names, so a stale key
// left by a renamed page can't render an empty scene.
const PAGE_KEY = 'eb:page'
const PAGE_NAMES = ['home', ...Object.keys(LOADERS)]

function readStoredPage() {
  try {
    const saved = sessionStorage.getItem(PAGE_KEY)
    return PAGE_NAMES.includes(saved) ? saved : 'home'
  } catch {
    return 'home' // storage blocked (private mode / cookies off) — not fatal
  }
}
const writeStoredPage = (page) => { try { sessionStorage.setItem(PAGE_KEY, page) } catch {} }
const clearStoredPage = () => { try { sessionStorage.removeItem(PAGE_KEY) } catch {} }

// The curtain's sweep in and out: --dur-slow (Global.css), the step every
// big move on the site uses. Handed to the CSS as --curtain-cover /
// --curtain-reveal. Each sweep ends when its animation does (CurtainSweep.js);
// these also cap how long that is waited for.
const COVER_MS = 500
const REVEAL_MS = 500
// Longest the shut curtain waits for the incoming scene to be drawable (see
// SceneReady.js). Warm, it's ~100ms; the cap is for a first visit on a phone.
const SCENE_WAIT_MS = 900
// Signing in is the guest's way into the site, not just another page change:
// the shut curtain holds its E & B at least this long (alongside the scene
// wait, not after it) so the monogram is read rather than flashed past.
const SIGN_IN_HOLD_MS = 500
// The same wait under the loading screen. A little longer: it is the visit's
// first draw of anything photographic, and the mark is still on screen.
const INTRO_WAIT_MS = 1200
// How far into the loader's 600ms fade the first scene's entrance starts: the
// mark is about half gone, so the two overlap briefly rather than the page
// building in underneath a monogram that is still mostly there.
const INTRO_RELEASE_MS = 240
// From the loader leaving to the first scene's entrance having finished. The
// homepage's last entrance starts ~740ms after its release and runs for
// --dur-enter (720ms); the loader leaves 360ms after that release.
const INTRO_SETTLE_MS = 1100
const CURTAIN_TIMING = { '--curtain-cover': `${COVER_MS}ms`, '--curtain-reveal': `${REVEAL_MS}ms` }
// Sentinel `pending` target: the curtain is covering the LOGIN, and at the
// midpoint it swaps the auth gate to the app instead of switching pages.
const ENTER_APP = '__enter-app__'

// ---- Before the site opens ----
// Until SITE_OPEN only the early-access logins get past the login (see
// Deadlines.js). The login form turns everyone else away before signing in;
// this catches a session that exists anyway: one already stored on a device,
// or one made another way. A shut-out session never reaches the app: the login
// stays up while it is signed out.
const usernameOf = (session) => session?.user?.email?.split('@')[0] ?? ''
const isShutOut = (session, siteOpen) => Boolean(session) && !siteOpen && !hasEarlyAccess(usernameOf(session))

// End this device's session: the Sign Out button, the idle logout and the
// not-open-yet lock. 'local' ends only this device's session; the default
// ('global') would also sign out the rest of the family, who share the login.
// That call needs the network (to revoke the refresh token, or first to
// refresh an expired access token). If it fails, delete the stored session and
// try again: with nothing stored, signOut is local-only and still emits
// SIGNED_OUT, which the auth listener turns into the login screen.
async function endLocalSession() {
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) {
    clearStoredAuth()
    await supabase.auth.signOut({ scope: 'local' })
  }
}

function LazyPage({ name }) {
  const Page = PAGES[name]
  return Page ? <Page /> : null
}

// Memoised, with stable props, so the curtain's phase changes don't
// re-render the page and the navbar: a navigation is four App renders, one of
// them on the reveal's first frame. Likewise the intro's steps for the login.
const Scene = memo(function Scene({ page }) {
  return page === 'home' ? <Home /> : <LazyPage name={page} />
})
const MemoNavBar = memo(NavBar)
const MemoLogin = memo(Login)

export default function App() {
  const [session, setSession] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  // The intro, in order:
  //   'playing'  - the loading screen alone;
  //   'mounting' - the first scene is mounted beneath it, held at frame zero,
  //                while it decodes and the GPU catches up (SceneReady.js);
  //   'exiting'  - the loader fades out, and the scene's entrance is released
  //                INTRO_RELEASE_MS into that fade;
  //   'done'     - the loader has gone.
  const [intro, setIntro] = useState('playing')
  // The loader has held the screen for its minimum time.
  const [introShown, setIntroShown] = useState(false)
  const [introReleased, setIntroReleased] = useState(false)
  const [page, setPage] = useState(readStoredPage)
  // What the auth gate shows. Deliberately lags `session` on sign-in so the
  // curtain can sweep over the login BEFORE the app swaps in beneath it.
  const [gate, setGate] = useState('login')

  // Curtain transition: 'idle' -> 'cover' (sweep in) -> 'swapped' (held shut
  // while the new scene mounts and becomes drawable) -> 'reveal'.
  const [phase, setPhase] = useState('idle')
  const [pending, setPending] = useState(null)

  // The app shell. Its images are what the curtain and the loader wait on.
  const appRef = useRef(null)
  // The page area, which the navbar makes inert while its mobile menu is open.
  const mainRef = useRef(null)
  const curtainRef = useRef(null)

  // The auth listener is registered once; read the live gate through a ref.
  const gateRef = useRef(gate)
  useEffect(() => { gateRef.current = gate }, [gate])
  // False until getSession() has reported the initial auth state. auth-js
  // recovers a stored session during initialize() and announces it as
  // SIGNED_IN — indistinguishable from a real sign-in, and it lands BEFORE
  // getSession() resolves. Without this flag every refresh looked like a fresh
  // sign-in and swept the curtain across the loading screen.
  const authSettledRef = useRef(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const initialGate = data.session ? 'app' : 'login'
      setSession(data.session)
      // Both refs are written synchronously: the auth listener can fire before
      // the effect that mirrors `gate` into gateRef has had a chance to run.
      gateRef.current = initialGate
      authSettledRef.current = true
      setGate(initialGate)
      setAuthReady(true)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      // The app stays mounted across sign-out/sign-in, so `page` would persist
      // — reset it so the next login always lands on the homepage.
      if (event === 'SIGNED_OUT') {
        // Drop the remembered scene too, so the next sign-in starts at the
        // homepage rather than resuming the previous guest's last page.
        clearStoredPage()
        setPage('home')
        setPhase('idle')
        setPending(null)
        gateRef.current = 'login'
        setGate('login')
      }
      // Fresh sign-in from the login gate: instead of an instant tree swap,
      // sweep the curtain over the login; the cover-end handler flips the
      // gate to the app underneath it, then the curtain reveals the homepage.
      // (gateRef guards against SIGNED_IN re-fires while already in the app;
      // authSettledRef against the restore-a-stored-session SIGNED_IN that
      // arrives on every page load before the initial gate is known.)
      // (Nor for a login shut out until the site opens: it is signed straight
      // back out below, so the login stays put.)
      if (
        event === 'SIGNED_IN' && authSettledRef.current && gateRef.current === 'login'
        && !isShutOut(s, Date.now() >= SITE_OPEN.getTime())
      ) {
        setPending(ENTER_APP)
        setPhase('cover')
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  // Away too long: end the session.
  useIdleLogout(Boolean(session), endLocalSession)

  // Not open yet, and this login isn't let in early: show the login, and end
  // the session. `gate` is left alone; the SIGNED_OUT that follows resets it.
  const siteOpen = useDeadlinePassed(SITE_OPEN)
  const shutOut = isShutOut(session, siteOpen)
  useEffect(() => { if (shutOut) endLocalSession() }, [shutOut])
  const shownGate = shutOut ? 'login' : gate

  // Drive the curtain timeline.
  // The cover waits for the chunk, swaps, and stays shut ('swapped') until the
  // new scene can be drawn. Revealing as soon as the swap had painted (the old
  // double requestAnimationFrame) was too early: on a first visit the GPU was
  // still decoding the scene's photos and compiling shaders when the reveal
  // began, presented no frames for 200-250ms, and the iris sat shut and then
  // snapped open (see SceneReady.js). The scene's entrances are held until
  // the reveal (`.is-held`), so they play as the curtain opens.
  // The two sweeps run from a layout effect, which playSweep needs.
  useLayoutEffect(() => {
    if (phase !== 'cover' && phase !== 'reveal') return
    const ctl = new AbortController()
    const { signal } = ctl
    const run = async () => {
      await playSweep(curtainRef.current, { ms: phase === 'cover' ? COVER_MS : REVEAL_MS, signal })
      if (signal.aborted) return
      if (phase === 'reveal') {
        setPhase('idle')
        setPending(null)
        return
      }
      if (pending === ENTER_APP) setGate('app')
      else {
        // Usually already resolved (prefetched, or requested on click).
        await LOADERS[pending]?.().catch(() => {})
        if (signal.aborted) return
        setPage(pending)
      }
      setPhase('swapped')
    }
    run()
    return () => ctl.abort()
  }, [phase, pending])

  useEffect(() => {
    if (phase !== 'swapped') return
    const ctl = new AbortController()
    const hold = pending === ENTER_APP ? SIGN_IN_HOLD_MS : 0
    let holdTimer = 0
    Promise.all([
      waitForScene(appRef.current, { maxMs: SCENE_WAIT_MS, signal: ctl.signal }),
      new Promise((resolve) => { holdTimer = setTimeout(resolve, hold) }),
    ]).then(() => { if (!ctl.signal.aborted) setPhase('reveal') })
    return () => { ctl.abort(); clearTimeout(holdTimer) }
  }, [phase, pending])

  // ---- The intro ----
  // Mount the first scene once the loader has had its moment AND the auth gate
  // is known. Mounting on the timer alone let a slow session restore fade the
  // loader out onto an empty scene, which then popped in.
  useEffect(() => {
    if (intro === 'playing' && introShown && authReady) setIntro('mounting')
  }, [intro, introShown, authReady])

  useEffect(() => {
    if (intro === 'mounting') {
      // The mount is the heaviest frame of the visit, and the GPU's first draw
      // of the photos follows it. The loader's mark is standing still, so both
      // happen out of sight; the fade begins once the scene is ready.
      const ctl = new AbortController()
      waitForScene(appRef.current, { maxMs: INTRO_WAIT_MS, signal: ctl.signal })
        .then(() => { if (!ctl.signal.aborted) setIntro('exiting') })
      return () => ctl.abort()
    }
    if (intro === 'exiting') {
      const t = setTimeout(() => setIntroReleased(true), INTRO_RELEASE_MS)
      return () => clearTimeout(t)
    }
  }, [intro])

  // Stable callbacks so the loader's timers don't reset when App re-renders.
  const handleIntroShown = useCallback(() => setIntroShown(true), [])
  const handleIntroDone = useCallback(() => setIntro('done'), [])
  const introDone = intro === 'done'

  // The first scene's entrance runs ~1.5s from its release, so it is still
  // building in when the loader goes. The email prompt dims the whole page,
  // so it waits for the entrance to finish. (After a sign-in this is long
  // past, and the prompt opens under the curtain as before.)
  const [introSettled, setIntroSettled] = useState(false)
  useEffect(() => {
    if (!introDone) return
    const t = setTimeout(() => setIntroSettled(true), INTRO_SETTLE_MS)
    return () => clearTimeout(t)
  }, [introDone])

  // Remember the current scene so a refresh comes back to it.
  useEffect(() => { writeStoredPage(page) }, [page])

  // A restored page is a lazy chunk that nothing has asked for yet, and the
  // idle prefetch below only starts once the entrance has settled — which would
  // leave the scene blank for a beat behind the lifting curtain. Request it on
  // mount instead: it has the whole loading screen to arrive in. Mount-only;
  // later navigations fetch their own chunk in navigate().
  useEffect(() => {
    if (LOADERS[page]) LOADERS[page]().catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // NavBar is memoised, so it gets stable callbacks that read the latest state.
  const latest = useRef({ page, phase })
  useLayoutEffect(() => { latest.current = { page, phase } })

  const navigate = useCallback((target) => {
    if (target === latest.current.page || latest.current.phase !== 'idle') return
    // Ask for the chunk at click time as well as on idle: on a cold cache the
    // curtain's 500ms cover then doubles as the loading window.
    if (LOADERS[target]) LOADERS[target]().catch(() => {})
    setPending(target)
    setPhase('cover')
  }, [])

  // Warm every page chunk once the guest is in and the entrance has settled, so
  // navigation never actually waits on a network round trip. Idle-scheduled and
  // one at a time: the fetches must not compete with the page that is on screen.
  useEffect(() => {
    if (shownGate !== 'app' || !introDone) return
    // Safari has no requestIdleCallback. Its old 300ms timer fired while page
    // entrances were still animating and parsed every lazy chunk in that busy
    // window. Give the first scene a quiet beat, especially on the lite tier.
    const fallbackDelay = isLiteMotion() ? 1400 : 600
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, fallbackDelay))
    const cancelIdle = window.cancelIdleCallback || clearTimeout
    const loaders = Object.values(LOADERS)
    let handle = null
    let cancelled = false
    let i = 0
    const next = () => {
      if (cancelled || i >= loaders.length) return
      Promise.resolve(loaders[i++]()).catch(() => {}).then(() => {
        if (!cancelled) handle = idle(next)
      })
    }
    handle = idle(next)
    return () => { cancelled = true; if (handle != null) cancelIdle(handle) }
  }, [shownGate, introDone])

  // The scene exists from the moment the loader starts to leave, but it waits
  // on frame zero (see `.is-held` in Scene.css) until it is actually shown:
  // under the loader until the mark is half gone, under the curtain until the
  // reveal.
  const showApp = intro !== 'playing'
  // Under the loader the held scene is also veiled (drawn at 1%), as nothing
  // else hides it there.
  const veiled = intro === 'mounting' || (intro === 'exiting' && !introReleased)
  const held = veiled || phase === 'swapped'

  const curtain = phase !== 'idle' ? (
    <div ref={curtainRef} className={`curtain curtain--${phase}`} style={CURTAIN_TIMING} aria-hidden="true">
      <div className="curtain-iris" />
      <div className="curtain-mono">
        <span className="curtain-mono-row"><span>E</span><span className="amp">&amp;</span><span>B</span></span>
      </div>
    </div>
  ) : null

  // One shell for every state, with each child in a fixed slot. The orbs,
  // the corner sprigs and the curtain used to sit inside per-gate branches
  // (a bare shell while auth loaded, the login's, the app's under its own
  // HouseholdProvider root), so every gate change remounted them: on a
  // signed-in reload the orbs, mid fade-in behind the loader, dropped back to
  // nothing and started again, and signing out flashed the background.
  // The loader sits outside, after the shell: it is position: fixed and .app
  // sets no z-index, so that doesn't change how it stacks over the page.
  return (
    <>
      <div
        ref={appRef}
        className={`app${shownGate === 'app' ? ` app--page-${page}` : ''}${held ? ' is-held' : ''}${veiled ? ' is-veiled' : ''}`}
      >
        <BackgroundOrbs />
        <SceneDecor />
        {showApp && shownGate === 'login' && <MemoLogin />}
        {/* Mounted as soon as the gate is known, so the household is fetched
            while the loader is still up; the scene itself waits for showApp. */}
        {shownGate === 'app' && (
          <HouseholdProvider>
            {showApp && (
              <>
                <MemoNavBar page={page} mainRef={mainRef} onNavigate={navigate} onSignOut={endLocalSession} />
                <main className="main" ref={mainRef}>
                  {/* No fallback UI: a chunk that isn't ready yet simply leaves
                      the scene empty for a frame or two behind the curtain,
                      which is quieter than a spinner flashing in and out. */}
                  <Suspense fallback={null}>
                    <Scene page={page} />
                  </Suspense>
                </main>
                {/* once per device, until someone in the family changes the
                    password: the "email me the site link" offer, then Settings
                    to change it; renders nothing once answered */}
                <FirstVisitPrompts ready={introSettled} />
              </>
            )}
          </HouseholdProvider>
        )}
        {curtain}
      </div>
      {!introDone && (
        <LoadingScreen
          exiting={intro === 'exiting'}
          onShown={handleIntroShown}
          onDone={handleIntroDone}
        />
      )}
    </>
  )
}
