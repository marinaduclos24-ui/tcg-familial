import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { fetchNewCount, onCardsChanged } from './newCards'

const iconProps = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

function BoosterIcon() {
  return (
    <svg {...iconProps}>
      <rect x="6" y="3.5" width="12" height="17" rx="1.5" />
      <path d="M6 6.5h12M6 17.5h12" />
      <path d="M12 9.2l1.6 2.8-1.6 2.8-1.6-2.8z" />
    </svg>
  )
}

function AlbumIcon() {
  return (
    <svg {...iconProps}>
      <rect x="4" y="3.5" width="6.5" height="9" rx="1.2" />
      <rect x="13.5" y="3.5" width="6.5" height="9" rx="1.2" />
      <rect x="4" y="14.5" width="6.5" height="6" rx="1.2" />
      <rect x="13.5" y="14.5" width="6.5" height="6" rx="1.2" />
    </svg>
  )
}

function AccountIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </svg>
  )
}

const tabs = [
  { to: '/boosters', label: 'Boosters', Icon: BoosterIcon },
  { to: '/album', label: 'Album', Icon: AlbumIcon },
  { to: '/compte', label: 'Compte', Icon: AccountIcon },
]

const ORDER = ['/boosters', '/album', '/compte']
const tabIndex = (path: string) => {
  const i = ORDER.findIndex((p) => path.startsWith(p))
  return i >= 0 ? i : path.startsWith('/admin') ? 2 : 0
}

export default function Shell() {
  const { pathname } = useLocation()
  const [newCount, setNewCount] = useState(0)
  const prev = useRef(tabIndex(pathname))
  const dir = Math.sign(tabIndex(pathname) - prev.current)
  useEffect(() => {
    prev.current = tabIndex(pathname)
  }, [pathname])

  // Pastille dorée sur l'onglet Album : cartes pas encore regardées
  useEffect(() => {
    let alive = true
    const refresh = () => {
      fetchNewCount().then((n) => alive && setNewCount(n))
    }
    refresh()
    const off = onCardsChanged(refresh)
    const vis = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', vis)
    return () => {
      alive = false
      off()
      document.removeEventListener('visibilitychange', vis)
    }
  }, [pathname])

  return (
    <div className="shell">
      <main className="shell-main">
        <div key={pathname} className="route" style={{ ['--dir' as string]: dir }}>
          <Outlet />
        </div>
      </main>
      <nav className="tabbar" aria-label="Navigation principale">
        {tabs.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
            <span className="tab-icon">
              <Icon />
              {to === '/album' && newCount > 0 && <i className="tab-dot" aria-label={`${newCount} nouvelle(s) carte(s)`} />}
            </span>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
