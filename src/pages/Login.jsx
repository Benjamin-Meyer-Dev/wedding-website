import { useEffect, useState } from 'react'
import { Eye, EyeOff, CircleAlert } from 'lucide-react'
import heroPhoto from '../assets/HomePage.jpg'
import { supabase } from '../lib/Supabase'
import { forgetPassword, rememberPassword } from '../lib/RememberedPassword.js'
import { retryImage } from '../lib/RetryImage.js'
import './Login.css'

const USERNAME_DOMAIN = 'wedding.local'

// Usernames are the guests' initials and surnames squashed together
// ("atsmith", scripts/create-household-logins.mjs), so forgive however a
// guest types them: "A.T. Smith", "at-smith" and "AT Smíth" all sign in. Keep
// in sync with slug() in that script and in supabase/create-household-logins.sql.
const normalizeUsername = (s) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64)

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [pwAnimating, setPwAnimating] = useState(false)
  // Errors surface as a toast pill at the top of the screen (no inline text).
  // `id` keys the element so back-to-back failures replay the drop-in.
  const [alert, setAlert] = useState(null) // { id, text, leaving }
  const [loading, setLoading] = useState(false)

  const showAlert = (text) => setAlert({ id: Date.now(), text, leaving: false })

  // Auto-dismiss: hold ~4s, play the slide-out, then unmount.
  useEffect(() => {
    if (!alert) return
    const t = alert.leaving
      ? setTimeout(() => setAlert(null), 300)
      : setTimeout(() => setAlert((a) => (a && a.id === alert.id ? { ...a, leaving: true } : a)), 3900)
    return () => clearTimeout(t)
  }, [alert])

  const togglePassword = () => {
    setPwAnimating(true)
    setTimeout(() => setShowPassword(s => !s), 110)
    setTimeout(() => setPwAnimating(false), 220)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setAlert(null)
    const cleanUsername = normalizeUsername(username)
    if (!cleanUsername || !password) {
      showAlert('Please enter your username and password.')
      return
    }
    setLoading(true)
    // remembered first: SIGNED_IN fires before signInWithPassword resolves
    rememberPassword(password)
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: `${cleanUsername}@${USERNAME_DOMAIN}`,
      password,
    })
    setLoading(false)
    if (authError) {
      forgetPassword()
      showAlert('Invalid username or password.')
    }
  }

  return (
    <section className="scene login">
      {alert && (
        <div
          key={alert.id}
          className={`login-alert${alert.leaving ? ' login-alert--out' : ''}`}
          role="alert"
        >
          <CircleAlert aria-hidden="true" />
          <span>{alert.text}</span>
        </div>
      )}
      <figure className="login-figure">
        <span className="login-frame">
          <img
            src={heroPhoto}
            alt="Elizabeth and Benjamin"
            className="login-img"
            width="1068"
            height="1600"
            fetchpriority="high"
            decoding="async"
            draggable={false}
            onError={retryImage}
          />
        </span>
      </figure>

      <article className="login-card glass">
        <header className="login-card-head">
          {/* the spans become two lines beside the monogram on phones */}
          <p className="login-tag rev-fall" style={{ '--rd': '130ms' }}><span>Save the</span> <span>Date</span></p>
          <h1 className="login-mono rev-pop" style={{ '--rd': '190ms' }}>
            <span>E</span>
            <span className="amp">&amp;</span>
            <span>B</span>
          </h1>
          <p className="login-date rev" style={{ '--rd': '280ms' }}><span>29 May</span> <span>2027</span></p>
        </header>

        <div className="login-rule rev-grow" style={{ '--rd': '340ms' }} />

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <label className="field rev" style={{ '--rd': '370ms' }}>
            <span className="field-lbl">Username</span>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              spellCheck="false"
              autoCapitalize="off"
              maxLength={64}
              required
            />
          </label>

          <label className="field rev" style={{ '--rd': '420ms' }}>
            <span className="field-lbl">Password</span>
            <div className="field-input-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={pwAnimating ? 'is-toggling' : ''}
                maxLength={128}
                required
              />
              <button
                type="button"
                className={`field-toggle${showPassword ? ' is-shown' : ''}${password ? ' is-visible' : ''}`}
                onClick={togglePassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                <Eye className="icon-eye" />
                <EyeOff className="icon-eye-off" />
              </button>
            </div>
          </label>

          <button type="submit" className="login-btn rev" style={{ '--rd': '480ms' }} disabled={loading}>
            {loading ? 'Signing In…' : 'Enter'}
          </button>
        </form>
      </article>
    </section>
  )
}
