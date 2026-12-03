import { Component, Suspense, lazy, useEffect, useState } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { supabase, configured, fromRecoveryLink, authLinkError } from './lib/supabase.js'
import { DataProvider, useData } from './lib/data.jsx'
import { Toasts, RipplePanel, LiveDot, LoadingScreen, OnlineUsers, Icon } from './components/ui.jsx'
import { QuickSearch, QuickSearchButton } from './components/QuickSearch.jsx'
import { InstallApp } from './components/InstallApp.jsx'
import { useCardTables } from './components/CardTables.js'
import Login, { NewPassword } from './pages/Login.jsx'

// Pages load on demand: the first screen appears sooner, especially on phones. Once the app is up,
// the rest download in the background (idle time), so moving between pages stays instant.
const PAGES = {
  Dashboard: () => import('./pages/Dashboard.jsx'), POS: () => import('./pages/POS.jsx'), SalesOrders: () => import('./pages/SalesOrders.jsx'),
  Returns: () => import('./pages/Returns.jsx'), Inventory: () => import('./pages/Inventory.jsx'), Production: () => import('./pages/Production.jsx'),
  Purchasing: () => import('./pages/Purchasing.jsx'), MRP: () => import('./pages/MRP.jsx'), Finance: () => import('./pages/Finance.jsx'),
  Reports: () => import('./pages/Reports.jsx'), Journal: () => import('./pages/Journal.jsx'), Items: () => import('./pages/Items.jsx'),
  Customers: () => import('./pages/Customers.jsx'), Settings: () => import('./pages/Settings.jsx'), About: () => import('./pages/About.jsx'),
  Portal: () => import('./pages/Portal.jsx'), Activity: () => import('./pages/Activity.jsx'), OrderPromise: () => import('./pages/Promise.jsx'),
  Chat: () => import('./pages/Chat.jsx'),
}
const { Dashboard, POS, SalesOrders, Returns, Inventory, Production, Purchasing, MRP, Finance, Reports, Journal, Items, Customers, Settings, About, Portal, Activity, OrderPromise, Chat } =
  Object.fromEntries(Object.entries(PAGES).map(([k, f]) => [k, lazy(f)]))
PAGES.Dashboard(); PAGES.Portal()   // the landing pages (staff / customers) start downloading alongside the data
function preloadPages() {
  const run = () => Object.values(PAGES).forEach(f => f().catch(() => {}))
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 2000)
}
const PageLoading = () => <div className="page" aria-busy="true"><div className="skel skel-title" /><div className="skel-stats"><div className="skel" /><div className="skel" /></div></div>

export default function App() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [recovering, setRecovering] = useState(fromRecoveryLink)   // opened from a "reset password" email

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'SIGNED_OUT') { try { sessionStorage.removeItem('mrpOpen') } catch { /* ignore */ } } if (e === 'PASSWORD_RECOVERY') setRecovering(true) })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setProfile(null); return }
    let tries = 0, stop = false
    const load = async () => {
      const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
      if (stop) return
      if (data) setProfile(data)
      else if (tries++ < 10) setTimeout(load, 500)   // the profile is created by a database trigger right after sign-up
      else setProfile({ id: session.user.id, role: 'missing', email: session.user.email })
    }
    load()
    return () => { stop = true }
  }, [session])

  if (!configured) return <NotConfigured />
  if (session === undefined) return <LoadingScreen label="Loading…" />
  if (!session) return <Login notice={authLinkError ? `${authLinkError.replace(/\.$/, '')}. If you were resetting your password, request a new link below.` : recovering ? 'That reset link is invalid or has expired. Request a new one below.' : null} startMode={authLinkError || recovering ? 'forgot' : 'signin'} />
  if (recovering) return <NewPassword email={session.user?.email} onDone={() => setRecovering(false)} />
  if (!profile) return <LoadingScreen label="Loading your profile…" />
  if (profile.role === 'missing') return <div className="auth"><div className="auth-card"><h1>Profile not found</h1><p>Your login exists but has no ERP profile. Ask a teammate to re-run <code>02_logic.sql</code>, then sign up again.</p><button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button></div></div>

  return (
    <HashRouter>
      <DataProvider profile={profile}>
        <Shell profile={profile} onProfile={setProfile} />
      </DataProvider>
    </HashRouter>
  )
}

const STAFF_NAV = [
  ['Overview', [['/', 'Dashboard'], ['/activity', 'Activity'], ['/chat', 'Team Chat', 'chatUnread']]],
  ['Sell', [['/pos', 'Point of Sale'], ['/sales', 'Sales Orders', 'openSO'], ['/promise', 'Can We Take It?'], ['/returns', 'Returns & Exchanges'], ['/portal-preview', 'Customer Portal']]],
  ['Make & Stock', [['/inventory', 'Inventory'], ['/production', 'Production Orders', 'openWO'], ['/mrp', 'MRP']]],
  ['Buy', [['/purchasing', 'Purchasing & Suppliers', 'openPO']]],
  ['Analyze', [['/finance', 'Financials'], ['/reports', 'Reports'], ['/journal', 'Accounting Journal']]],
  ['Master data', [['/items', 'Items & BOMs'], ['/customers', 'Customers'], ['/settings', 'Settings & Users'], ['/about', 'About this system']]],
]

const STAFF_PAGES = STAFF_NAV.flatMap(([, links]) => links)

// Phones: the most-used pages sit in a tab bar at the bottom of the screen; "More" opens the full menu
const STAFF_TABS = [['/', 'Home', 'home'], ['/pos', 'POS', 'cart'], ['/inventory', 'Inventory', 'box'], ['/activity', 'Activity', 'pulse']]
const CUSTOMER_TABS = [['/', 'Shop', 'cart'], ['/orders', 'My orders', 'file']]

function TabBar({ tabs, menu, setMenu }) {
  const { pathname } = useLocation()
  const onTab = tabs.some(([to]) => to === pathname)
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map(([to, label, icon]) => (
        <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenu(false)}><Icon name={icon} size={22} /><span>{label}</span></NavLink>
      ))}
      <button type="button" className={menu || !onTab ? 'active' : ''} onClick={() => setMenu(!menu)} aria-expanded={menu}>
        <Icon name="menu" size={22} /><span>More</span>
      </button>
    </nav>
  )
}

function Shell({ profile }) {
  const { db, error, isStaff, setRipple, chatUnread } = useData()
  const [menu, setMenu] = useState(false)
  const loc = useLocation()
  useCardTables()
  useEffect(() => { if (db) preloadPages() }, [!!db]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMenu(false); setRipple(null) }, [loc.pathname, setRipple])
  if (error && !db) return <div className="auth"><div className="auth-card"><h1>Can't load data</h1><p className="error-text">{error}</p><p>If this is a new Supabase project, run the three SQL files first (see <b>docs/SETUP.md</b>).</p><button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button></div></div>
  if (!db) return <LoadingScreen />

  const counts = {}
  if (isStaff) {
    counts.openSO = db.sales.filter(s => s.kind === 'SO' && s.status === 'placed').length
    counts.openWO = db.work_orders.filter(w => ['planned', 'in_progress'].includes(w.status)).length
    counts.chatUnread = chatUnread
    counts.openPO = db.purchase_orders.filter(p => ['draft', 'sent', 'partial'].includes(p.status)).length
  }

  return (
    <div className="shell">
      <aside className={'side ' + (menu ? 'open' : '')}>
        <div className="brand"><div className="brand-logo">TM</div><div><strong>Textiles Move</strong><small>ERP · Lima, Perú</small></div></div>
        {isStaff ? STAFF_NAV.map(([g, links]) => (
          <div key={g}>
            <div className="nav-group">{g}</div>
            {links.map(([to, label, c]) => (
              <NavLink key={to} to={to} end={to === '/'}>{label}{c && counts[c] ? <span className={'num-tag' + (c === 'chatUnread' ? ' unread' : '')}>{counts[c]}</span> : null}</NavLink>
            ))}
          </div>
        )) : <>
          <div className="nav-group">Customer portal</div>
          <NavLink to="/" end>Shop & pickup</NavLink>
          <NavLink to="/orders">My orders</NavLink>
        </>}
        <InstallApp className="side-install" />
        <div className="side-foot">Built by Team 1 · BYU GSCM</div>
      </aside>
      {menu && <div className="side-backdrop" onClick={() => setMenu(false)} aria-hidden="true" />}
      <div className="main">
        <header className="topbar">
          <button className="btn small menu-btn" onClick={() => setMenu(!menu)}>☰ Menu</button>
          <div className="top-brand" aria-hidden="true"><div className="brand-logo">TM</div></div>
          {isStaff && <QuickSearchButton />}
          {isStaff && <OnlineUsers pages={STAFF_PAGES} />}
          <LiveDot />
          <span className="who">{profile.full_name || profile.email} · <b>{isStaff ? 'Staff' : 'Customer'}</b></span>
          <button className="btn small" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </header>
        {isStaff && <QuickSearch pages={STAFF_PAGES} />}
        <PageGuard key={loc.pathname}><Suspense fallback={<PageLoading />}>
        {isStaff ? (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/pos" element={<POS />} />
            <Route path="/sales" element={<SalesOrders />} />
            <Route path="/returns" element={<Returns />} />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/production" element={<Production />} />
            <Route path="/purchasing" element={<Purchasing />} />
            <Route path="/promise" element={<OrderPromise />} />
            <Route path="/mrp" element={<MRP />} />
            <Route path="/finance" element={<Finance />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/journal" element={<Journal />} />
            <Route path="/items" element={<Items />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/about" element={<About />} />
            <Route path="/portal-preview" element={<Portal preview />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        ) : (
          <Routes>
            <Route path="/" element={<Portal />} />
            <Route path="/orders" element={<Portal tab="orders" />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        )}
        </Suspense></PageGuard>
      </div>
      <TabBar tabs={isStaff ? STAFF_TABS : CUSTOMER_TABS} menu={menu} setMenu={setMenu} />
      <Toasts />
      <RipplePanel />
    </div>
  )
}

function NotConfigured() {
  return (
    <div className="setup">
      <h1>Textiles Move ERP — almost ready</h1>
      <p>This copy of the app is not connected to a database yet. Put your Supabase project URL and anon key in <code>src/config.js</code> (or a <code>.env</code> file), then reload.</p>
      <p>Full steps: <b>docs/SETUP.md</b> in the GitHub repository.</p>
    </div>
  )
}

// If one page crashes, keep the menu working and show the error instead of a blank screen
class PageGuard extends Component {
  state = { err: null }
  static getDerivedStateFromError(err) { return { err } }
  render() {
    if (!this.state.err) return this.props.children
    return <div className="page"><div className="card"><h1>This page hit an error</h1><p className="error-text">{String(this.state.err.message || this.state.err)}</p>
      <p className="muted">Other pages still work. Tell the team (or paste this message to your AI assistant) so it can be fixed.</p>
      <button className="btn" onClick={() => this.setState({ err: null })}>Try again</button></div></div>
  }
}
