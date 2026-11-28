// "Install app" button: puts the ERP on a phone's home screen so it opens full-screen like a native app.
// Android / desktop Chrome & Edge show their own install dialog; iPhone has no such dialog, so we show the steps.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// The browser can offer installation before React has mounted, so catch it as early as possible.
let deferred = null
const listeners = new Set()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; listeners.forEach(f => f()) })
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach(f => f()) })
}

const standalone = () => typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isPhone = () => window.matchMedia?.('(pointer: coarse)').matches

const ShareIcon = () => (
  <svg className="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" />
  </svg>
)

export function InstallApp({ className = '' }) {
  const [, bump] = useState(0)
  const [help, setHelp] = useState(false)
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); return () => listeners.delete(f) }, [])

  if (standalone()) return null                         // already running as the installed app
  const canPrompt = !!deferred
  if (!canPrompt && !isIOS() && !isPhone()) return null  // desktop browser that can't install: nothing to offer

  const click = async () => {
    if (!deferred) { setHelp(true); return }
    deferred.prompt()
    await deferred.userChoice.catch(() => null)
    deferred = null; bump(n => n + 1)
  }

  return <>
    <button type="button" className={'install-btn ' + className} onClick={click}>
      <img src="./icons/icon-192.png" alt="" width="20" height="20" />Install the app
    </button>
    {/* Rendered at the page level, not inside the button's parent: on phones the side menu slides in with a CSS
        transform, which would otherwise squeeze this popup into the 250px menu instead of the whole screen */}
    {help && createPortal(<div className="modal-bg" onMouseDown={e => e.target === e.currentTarget && setHelp(false)}>
      <div className="modal install-help" role="dialog" aria-label="Install the app">
        <div className="modal-head"><h2>Add Textiles Move to your home screen</h2><button className="icon-btn" onClick={() => setHelp(false)} aria-label="Close">✕</button></div>
        <div className="modal-body">
          {isIOS() ? <ol className="install-steps">
            <li>Tap the <b>Share</b> button <span className="install-key"><ShareIcon /></span> in Safari's toolbar.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
            <li>Tap <b>Add</b>. The <b>TM ERP</b> icon opens the ERP full-screen, like an app.</li>
          </ol> : <ol className="install-steps">
            <li>Open your browser's menu <span className="install-key">⋮</span>.</li>
            <li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li>
            <li>The <b>TM ERP</b> icon opens the ERP full-screen, like an app.</li>
          </ol>}
          <p className="muted small" style={{ marginBottom: 0 }}>It's the same live system as the website: you stay signed in, and every update to the ERP reaches the app automatically.</p>
        </div>
      </div>
    </div>, document.body)}
  </>
}
