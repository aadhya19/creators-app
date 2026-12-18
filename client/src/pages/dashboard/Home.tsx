import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui';
import { useUser } from '../../hooks/auth';
import { useBookingActions, useOverview } from '../../hooks/bookings';
import { useNow } from '../../hooks/useNow';
import { formatMoney, greeting } from '../../lib/format';
import { BookingLinkCard, NextCallCard } from './bookings/BookingParts';

export function Home() {
  const user = useUser();
  const { data } = useOverview('FAN');
  const now = useNow(30_000);
  const actions = useBookingActions();
  const tz = data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  const tiles = data
    ? [
        { label: 'To respond', value: String(data.stats.toRespond).padStart(2, '0'), to: '/dashboard/bookings' },
        { label: 'Upcoming this week', value: String(data.stats.upcomingThisWeek).padStart(2, '0'), to: '/dashboard/bookings' },
        { label: `Earned from calls · ${data.stats.monthLabel}`, value: formatMoney(data.stats.earnedThisMonth), to: '/dashboard/wallet' },
      ]
    : [];

  return (
    <div className="stack gap-24">
      <header className="stack gap-4">
        <h1 className="page-title">
          {greeting(tz, now)}, {user.firstName}
        </h1>
        <p className="muted">Here’s what’s happening with your bookings.</p>
      </header>

      {data && !data.setupComplete && (
        <Link to="/dashboard/bookings" className="card panel" style={{ textDecoration: 'none' }}>
          <span className="row gap-8">
            <Icon name="sparkles" />
            <strong>Set up bookings to start getting paid for your time</strong>
            <span style={{ marginLeft: 'auto', display: 'flex' }}>
              <Icon name="chevron-right" />
            </span>
          </span>
        </Link>
      )}

      <div className="stats">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className="card stat" style={{ textDecoration: 'none' }}>
            <span className="stat-top">{t.label}</span>
            <span className="stat-value">{t.value}</span>
          </Link>
        ))}
      </div>

      <div className="bookings-grid">
        <div className="stack gap-16">
          {data?.nextCall ? (
            <NextCallCard b={data.nextCall} timezone={tz} now={now} onJoin={() => actions.join(data.nextCall!)} />
          ) : (
            <div className="card empty">No calls booked yet.</div>
          )}
        </div>
        <aside className="stack gap-16">{user.username && <BookingLinkCard username={user.username} />}</aside>
      </div>
    </div>
  );
}
