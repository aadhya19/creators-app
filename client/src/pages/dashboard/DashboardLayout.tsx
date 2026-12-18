import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { Avatar, Icon, Logo } from '../../components/ui';
import { useSetUser, useUser } from '../../hooks/auth';
import { useOverview } from '../../hooks/bookings';
import { CallNotifier } from './CallNotifier';

const SECTIONS = [
  {
    title: 'Overview',
    items: [
      { to: '/dashboard', label: 'Home', icon: 'home', end: true },
      { to: '/dashboard/bookings', label: 'Bookings', icon: 'calendar', badge: 'FAN' as const },
      { to: '/dashboard/messages', label: 'Messages', icon: 'message' },
      { to: '/dashboard/analytics', label: 'Analytics', icon: 'chart' },
    ],
  },
  {
    title: 'Main',
    items: [
      { to: '/dashboard/brands', label: 'Brands & Work', icon: 'briefcase', badge: 'BRAND' as const },
      { to: '/dashboard/dm-automation', label: 'DM Automation', icon: 'bot' },
      { to: '/dashboard/scheduling', label: 'Scheduling Posts', icon: 'send' },
    ],
  },
  {
    title: 'More',
    items: [
      { to: '/dashboard/wallet', label: 'Wallet & Earnings', icon: 'wallet' },
      { to: '/dashboard/learn', label: 'Learn & Earn', icon: 'book' },
    ],
  },
];

export function DashboardLayout() {
  const user = useUser();
  const setUser = useSetUser();
  const navigate = useNavigate();
  const fans = useOverview('FAN');
  const brands = useOverview('BRAND');
  const badge = (t?: 'FAN' | 'BRAND') => (t === 'FAN' ? fans.data?.stats.toRespond : t === 'BRAND' ? brands.data?.stats.toRespond : 0) ?? 0;
  const name = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    navigate('/', { replace: true });
  };

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Main navigation">
        <span className="logo" style={{ padding: '4px 10px' }}>
          <Logo /> Creators.app
        </span>
        <a className="site-card" href={`/${user.username}`} target="_blank" rel="noreferrer">
          <Avatar name={name} src={user.avatarUrl} size={32} />
          <span className="stack" style={{ minWidth: 0, flex: 1 }}>
            <span className="small muted" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.06em' }}>
              YOUR WEBSITE
            </span>
            <span className="small" style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              creators.app/{user.username}
            </span>
          </span>
          <span style={{ flexShrink: 0, display: 'flex' }}>
            <Icon name="external" size={14} />
          </span>
        </a>
        <nav>
          {SECTIONS.map((section) => (
            <div key={section.title}>
              <div className="nav-section">{section.title}</div>
              {section.items.map((item) => {
                const count = 'badge' in item ? badge(item.badge) : 0;
                return (
                  <NavLink key={item.to} to={item.to} end={'end' in item ? item.end : false} className="nav-link">
                    <Icon name={item.icon} />
                    {item.label}
                    {count > 0 && (
                      <span className="nav-badge" aria-label={`${count} need a response`}>
                        {count}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="user-menu">
          <Avatar name={name} src={user.avatarUrl} size={32} />
          <span className="stack" style={{ minWidth: 0, flex: 1 }}>
            <strong className="small">{name}</strong>
            <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.email ?? user.phone}
            </span>
          </span>
          <button className="btn btn-ghost btn-icon" onClick={logout} aria-label="Log out" title="Log out">
            <Icon name="logout" />
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
      <CallNotifier />
    </div>
  );
}
