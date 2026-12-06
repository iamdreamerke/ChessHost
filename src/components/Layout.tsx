import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { initials } from '../lib/utils'
import Icon from './Icon'
import { applyUpdate, dismissOfflineReady, install, isIOS, usePWA } from '../lib/pwa'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function titleFor(p: string, first: string) {
  if (/\/standings$/.test(p)) return 'Standings'
  if (/\/tv$/.test(p)) return 'TV display'
  if (/^\/tournaments\/.+/.test(p)) return 'Control room'
  if (p.startsWith('/players')) return 'Players'
  if (p.startsWith('/settings')) return 'Settings'
  return first ? `${greeting()}, ${first}` : greeting()
}

const link = ({ isActive }: { isActive: boolean }) => 'nav' + (isActive ? ' active' : '')

export default function Layout() {
  const { user, profile, signOut } = useAuth()
  const { pathname } = useLocation()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const pwa = usePWA()
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [iosHelp, setIosHelp] = useState(false)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  const showInstall = !pwa.installed && (pwa.canInstall || isIOS())

  useEffect(() => { setOpen(false); setMenu(false); window.scrollTo(0, 0) }, [pathname])

  const name = profile?.full_name || user?.email?.split('@')[0] || 'Organiser'
  const first = name.split(' ')[0]
  const today = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

  return (
    <div className="app">
      <aside className={'sidebar' + (open ? ' open' : '')}>
        <div className="brand"><span className="brand-mark"><Icon name="pawn" size={14} /></span>ChessHost</div>

        <div className="org">
          <span className="org-av" />
          <div><b>{name}</b><small>Organiser</small></div>
        </div>

        <div className="nav-label">Workspace</div>
        <NavLink to="/tournaments" className={link}><span className="ico"><Icon name="trophy" /></span>Tournaments</NavLink>
        <NavLink to="/players" className={link}><span className="ico"><Icon name="users" /></span>Players</NavLink>
        <NavLink to="/clock" className={link}><span className="ico"><Icon name="clock" /></span>Chess clock</NavLink>
        <div className="nav-label" style={{ marginTop: 14 }}>Account</div>
        <NavLink to="/settings" className={link}><span className="ico"><Icon name="sliders" /></span>Settings</NavLink>

        <div className="side-bottom">
          {showInstall && (
            <div className="plan-card">
              <strong>Install ChessHost</strong>
              <p>Works offline, opens like an app, and keeps your clock one tap away.</p>
              {pwa.canInstall
                ? <button className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={() => void install()}><Icon name="download" size={14} /> Install app</button>
                : <button className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={() => setIosHelp((x) => !x)}>How to install</button>}
              {iosHelp && <p style={{ marginTop: 8 }}>In Safari tap Share, then <b>Add to Home Screen</b>.</p>}
            </div>
          )}
          {menu && (
            <div className="user-menu">
              <Link to="/settings">Account settings</Link>
              <button onClick={async () => { await signOut(); nav('/login') }}>Sign out</button>
            </div>
          )}
          <button className="user" onClick={() => setMenu((m) => !m)}>
            <div className="avatar">{initials(name)}</div>
            <div><strong>{name}</strong><small>{user?.email}</small></div>
            <span className="chev"><Icon name="chevrons" size={14} /></span>
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="icon-btn mobile-menu" onClick={() => setOpen((o) => !o)} aria-label="Menu"><Icon name="menu" /></button>
            <span className="crumb">{titleFor(pathname, first)}</span>
          </div>
          <div className="top-actions">{!online && <span className="status offline">Offline</span>}<span className="date-pill"><Icon name="calendar" size={13} />{today}</span></div>
        </header>
        {pwa.needRefresh && (
          <div className="notice update"><span>A new version of ChessHost is ready.</span><button className="btn btn-outline btn-sm" onClick={applyUpdate}>Refresh to update</button></div>
        )}
        {pwa.offlineReady && !pwa.needRefresh && (
          <div className="notice ok update"><span>Ready to work offline. You can open ChessHost without internet from now on.</span><button className="btn btn-outline btn-sm" onClick={dismissOfflineReady}>Got it</button></div>
        )}
        <div className="content"><Outlet /></div>
      </main>
    </div>
  )
}
