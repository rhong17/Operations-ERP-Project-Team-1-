import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { InstallApp } from '../components/InstallApp.jsx'

// Photos: free to use under the Unsplash License (https://unsplash.com/license), loaded from Unsplash's CDN.
const img = (id, w) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=70`
const HERO = img('photo-1741176505800-caaa3a52631a', 1400)          // sewing floor
const TILES = [
  { src: img('photo-1759572095384-1a7e646d0d4f', 500), alt: 'Two folded cotton T-shirts with cotton bolls' },
  { src: img('photo-1606501126768-b78d4569d3f9', 500), alt: 'Hands guiding fabric through a sewing machine' },
  { src: img('photo-1562157873-818bc0726f68', 500), alt: 'Folded T-shirts in six colors' },
]

// Welcome page: sign in / create account. Teammates enter the team code to get staff access;
// anyone else who signs up becomes a customer of the online pickup portal.
export default function Login({ notice, startMode = 'signin' }) {
  const [mode, setMode] = useState(startMode)
  const [f, setF] = useState({ email: '', password: '', name: '', code: '' })
  const [msg, setMsg] = useState(notice ? { tone: 'error', text: notice } : null)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const switchTo = m => { setMode(m); setMsg(null) }

  const submit = async e => {
    e.preventDefault(); setBusy(true); setMsg(null)
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
      if (error) setMsg({ tone: 'error', text: error.message })
    } else if (mode === 'forgot') {
      // The email link brings them back to this same address; App then shows "Choose a new password"
      const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: window.location.origin + window.location.pathname })
      if (error) setMsg({ tone: 'error', text: error.message })
      else setMsg({ tone: 'ok', text: `If there's an account for ${f.email.trim()}, a reset link is on its way. Check your inbox (and spam folder).` })
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: f.email.trim(), password: f.password,
        options: { data: { full_name: f.name.trim(), team_code: f.code.trim() } },
      })
      if (error) setMsg({ tone: 'error', text: error.message })
      else if (!data.session) setMsg({ tone: 'ok', text: 'Account created. Check your email to confirm it, then sign in.' })
    }
    setBusy(false)
  }

  return (
    <div className="welcome">
      <section className="welcome-hero" style={{ '--hero': `url(${HERO})` }}>
        <div className="welcome-brand"><div className="brand-logo">TM</div><span>Textiles Move</span></div>
        <div className="welcome-copy">
          <div className="welcome-eyebrow">ERP · Lima, Perú</div>
          <h1>Peruvian cotton, <em>run on one system</em></h1>
          <p>Inventory, production, purchasing and sales for a knitwear maker in Lima — one shared database, updated live for every user.</p>
        </div>
        <ul className="welcome-facts">
          <li><b>2005</b><span>Founded</span></li>
          <li><b>20,000</b><span>Tees a month capacity</span></li>
          <li><b>100%</b><span>Made in Pachacámac</span></li>
        </ul>
        <div className="welcome-tiles">
          {TILES.map(t => <img key={t.src} src={t.src} alt={t.alt} loading="lazy" onError={e => { e.currentTarget.style.visibility = 'hidden' }} />)}
        </div>
        <a className="welcome-credit" href="https://unsplash.com/license" target="_blank" rel="noreferrer">Photos: Unsplash</a>
      </section>

      <section className="welcome-panel">
        <div className={'welcome-card' + (mode === 'signup' ? ' wide' : '')}>
          <h2>{mode === 'signin' ? 'Welcome back' : mode === 'forgot' ? 'Reset your password' : 'Create your account'}</h2>
          <p className="muted">{mode === 'signin' ? 'Sign in to the Textiles Move ERP.' : mode === 'forgot' ? "Enter your account's email and we'll send you a link to choose a new password." : 'One login per person, so every transaction records who made it.'}</p>
          {mode !== 'forgot' && <div className="seg" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'on' : ''} onClick={() => switchTo('signin')}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''} onClick={() => switchTo('signup')}>Create account</button>
          </div>}
          <form onSubmit={submit} className={mode === 'signup' ? 'two' : ''}>
            {mode === 'signup' && <label className="field"><span className="field-label">Full name</span><input autoComplete="name" value={f.name} onChange={set('name')} required /></label>}
            <label className="field"><span className="field-label">Email</span><input type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></label>
            {mode !== 'forgot' && <label className="field"><span className="field-label">Password
              {mode === 'signin' && <button type="button" className="link-btn forgot-link" onClick={() => switchTo('forgot')}>Forgot password?</button>}</span>
              <input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={6} value={f.password} onChange={set('password')} required placeholder={mode === 'signup' ? 'At least 6 characters' : undefined} /></label>}
            {mode === 'signup' && <>
              <label className="field"><span className="field-label">Team code <span className="muted">(staff only)</span></span>
                <input value={f.code} onChange={set('code')} placeholder="Blank if you're a customer" autoComplete="off" /></label>
              <div className="welcome-roles">
                <div><b>Teammates</b><span>enter the team code → full ERP access</span></div>
                <div><b>Customers</b><span>leave it blank → pickup portal</span></div>
              </div>
            </>}
            {msg && <p className={msg.tone === 'error' ? 'error-text' : 'pos'}>{msg.text}</p>}
            <button className="btn primary welcome-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'forgot' ? 'Send reset link' : 'Create account'}</button>
          </form>
          <p className="muted small welcome-switch">
            {mode === 'signin' ? <>New here? <button type="button" className="link-btn" onClick={() => switchTo('signup')}>Create an account</button></>
              : mode === 'forgot' ? <>Remembered it? <button type="button" className="link-btn" onClick={() => switchTo('signin')}>Back to sign in</button></>
              : <>Already have an account? <button type="button" className="link-btn" onClick={() => switchTo('signin')}>Sign in</button></>}
          </p>
        </div>
        <InstallApp className="welcome-install" />
        <p className="muted small welcome-foot">Built by Team 1 · BYU GSCM</p>
      </section>
    </div>
  )
}

// Shown after opening a "reset password" email link: the link has already signed this person in,
// so all that's left is choosing the new password.
export function NewPassword({ email, onDone }) {
  const [pw, setPw] = useState({ a: '', b: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault()
    if (pw.a !== pw.b) { setMsg("The two passwords don't match."); return }
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.updateUser({ password: pw.a })
    setBusy(false)
    if (error) setMsg(error.message); else onDone()
  }
  return (
    <div className="auth"><div className="auth-card">
      <div className="welcome-brand new-pw-brand"><div className="brand-logo">TM</div><span>Textiles Move</span></div>
      <h1>Choose a new password</h1>
      <p className="muted">{email ? <>For <b>{email}</b>. </> : null}You'll stay signed in after saving it.</p>
      <form onSubmit={submit}>
        <label className="field"><span className="field-label">New password</span><input type="password" autoComplete="new-password" minLength={6} required autoFocus value={pw.a} onChange={e => setPw({ ...pw, a: e.target.value })} placeholder="At least 6 characters" /></label>
        <label className="field"><span className="field-label">Type it again</span><input type="password" autoComplete="new-password" minLength={6} required value={pw.b} onChange={e => setPw({ ...pw, b: e.target.value })} /></label>
        {msg && <p className="error-text">{msg}</p>}
        <button className="btn primary welcome-submit" disabled={busy}>{busy ? 'Saving…' : 'Save password and continue'}</button>
      </form>
      <p className="muted small" style={{ marginBottom: 0 }}>Not you? <button type="button" className="link-btn" onClick={() => supabase.auth.signOut()}>Sign out</button></p>
    </div></div>
  )
}
