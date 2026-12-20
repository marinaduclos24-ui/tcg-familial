import { NavLink, Outlet } from 'react-router-dom'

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

export default function Shell() {
  return (
    <div className="shell">
      <main className="shell-main">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Navigation principale">
        {tabs.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
