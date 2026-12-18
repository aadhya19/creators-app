import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Booking, BookingsOverview } from '../../../api/types';
import { Avatar, Icon, useDismiss } from '../../../components/ui';
import { useToast } from '../../../components/Toasts';
import {
  callTypeLabel,
  dateKey,
  dateTile,
  formatDay,
  formatMoney,
  formatTime,
  formatTimeRange,
  JOIN_EARLY_MS,
  phaseAt,
  timeUntil,
} from '../../../lib/format';

export function StatCards({ stats, type }: { stats: BookingsOverview['stats']; type: 'FAN' | 'BRAND' }) {
  const cards = [
    { icon: 'video', label: 'Total video calls', value: stats.videoCalls.total, trend: stats.videoCalls.lastWeek },
    { icon: 'phone', label: 'Total audio calls', value: stats.voiceCalls.total, trend: stats.voiceCalls.lastWeek },
    { icon: 'calendar', label: type === 'BRAND' ? 'Total brand calls' : 'Total bookings', value: stats.totalBookings.total, trend: stats.totalBookings.lastWeek },
    { icon: 'wallet', label: `Earned from calls · ${stats.monthLabel}`, value: formatMoney(stats.earnedThisMonth), trend: null },
  ];
  return (
    <div className="stats">
      {cards.map((c) => (
        <div key={c.label} className="card stat">
          <span className="stat-top">
            <Icon name={c.icon} />
            {c.label}
          </span>
          <span className="stat-value">{typeof c.value === 'number' ? c.value.toLocaleString('en-IN') : c.value}</span>
          {c.trend !== null ? (
            <span className="stat-trend" style={c.trend ? undefined : { color: 'var(--subtle)' }}>
              {c.trend > 0 && <Icon name="trend" size={12} />}+{c.trend} from last week
            </span>
          ) : (
            <span className="stat-trend" style={{ color: 'var(--subtle)' }}>
              {stats.upcomingThisWeek} upcoming this week
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function CallTypeChip({ b }: { b: Booking }) {
  return (
    <span className="chip">
      <Icon name={b.callType === 'VIDEO' ? 'video' : 'phone'} size={12} />
      {callTypeLabel(b.callType)} · {b.durationMinutes} min
    </span>
  );
}

export function RequestCard({
  b,
  timezone,
  now,
  onDetails,
  onAccept,
  onDecline,
}: {
  b: Booking;
  timezone: string;
  now: Date;
  onDetails: () => void;
  onAccept: () => Promise<boolean>;
  onDecline: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const hoursLeft = (new Date(b.expiresAt).getTime() - now.getTime()) / 3_600_000;
  return (
    <article className="card request" aria-label={`Request from ${b.requesterName}`}>
      <div className="request-head">
        <Avatar name={b.requesterName} />
        <div className="stack gap-4" style={{ minWidth: 0 }}>
          <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
            <strong>{b.requesterName}</strong>
            <CallTypeChip b={b} />
          </div>
          <div className="request-meta">
            {b.requesterHandle && <span>{b.requesterHandle}</span>}
            {b.isFirstBooking && <span className="chip chip-success">First-time booking</span>}
          </div>
          <div className="request-meta">
            <span className="row gap-4">
              <Icon name="calendar" size={13} /> {formatDay(b.startAt, timezone)}
            </span>
            <span className="row gap-4">
              <Icon name="clock" size={13} /> {formatTimeRange(b.startAt, b.endAt, timezone)}
            </span>
          </div>
        </div>
        <div className="request-price">
          <strong>{formatMoney(b.amount, b.currency)}</strong>
          <span className={`chip ${hoursLeft < 6 ? 'chip-danger' : 'chip-warn'}`}>Respond in {timeUntil(b.expiresAt, now)}</span>
        </div>
      </div>
      {b.message && <p className="request-quote">“{b.message.length > 140 ? `${b.message.slice(0, 140)}…` : b.message}”</p>}
      {b.otherRequestsForSlot > 0 && (
        <span className="slot-note">
          <Icon name="info" size={13} />
          {b.otherRequestsForSlot} other {b.otherRequestsForSlot === 1 ? 'request' : 'requests'} for this time · the first one you accept gets the slot
        </span>
      )}
      <div className="request-foot">
        <button className="btn btn-ghost btn-sm" onClick={onDetails}>
          View details
        </button>
        <span className="spacer" />
        <button className="btn btn-secondary btn-sm" onClick={onDecline} disabled={busy}>
          Decline
        </button>
        <button
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await onAccept();
            if (!ok) setBusy(false);
          }}
        >
          Accept
        </button>
      </div>
    </article>
  );
}

export function UpcomingRow({
  b,
  timezone,
  now,
  onDetails,
  onCancel,
  onJoin,
}: {
  b: Booking;
  timezone: string;
  now: Date;
  onDetails: () => void;
  onCancel: () => void;
  onJoin: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useDismiss(menu, () => setMenu(false));
  const tile = dateTile(b.startAt, timezone, now);
  const phase = phaseAt(b.startAt, b.endAt, now);
  const startsSoon = tile.isToday && phase === 'SCHEDULED';

  return (
    <div className="upcoming-row">
      <div className={`date-tile ${tile.isToday ? 'today' : ''}`} aria-hidden="true">
        <span>{tile.label}</span>
        <strong>{tile.day}</strong>
      </div>
      <div className="stack gap-4" style={{ flex: 1, minWidth: 0 }}>
        <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
          <strong>{b.requesterName}</strong>
          <CallTypeChip b={b} />
        </div>
        <span className="small muted">
          <span className="sr-only">{formatDay(b.startAt, timezone)}, </span>
          {formatTimeRange(b.startAt, b.endAt, timezone)} · {formatMoney(b.amount, b.currency)}
        </span>
      </div>
      {phase === 'LIVE' ? (
        <div className="row gap-8">
          <span className="chip chip-danger">
            <span className="live-dot" /> Live
          </span>
          <button className="btn btn-danger btn-sm" onClick={onJoin}>
            Join now
          </button>
        </div>
      ) : phase === 'JOIN_OPEN' ? (
        <button className="btn btn-primary btn-sm" onClick={onJoin}>
          Join
        </button>
      ) : startsSoon ? (
        <span className="small muted">Starts in {timeUntil(b.startAt, now)}</span>
      ) : (
        <button className="btn btn-secondary btn-sm" onClick={onDetails}>
          Details
        </button>
      )}
      <div ref={menuRef} style={{ position: 'relative' }}>
        <button className="btn btn-ghost btn-icon" aria-label={`More actions for ${b.requesterName}`} aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((m) => !m)}>
          <Icon name="more" />
        </button>
        {menu && (
          <div className="menu" role="menu">
            <button
              role="menuitem"
              onClick={() => {
                setMenu(false);
                onDetails();
              }}
            >
              <Icon name="eye" /> View details
            </button>
            <button
              role="menuitem"
              className="danger"
              onClick={() => {
                setMenu(false);
                onCancel();
              }}
            >
              <Icon name="x" /> Cancel call
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function NextCallCard({ b, timezone, now, onJoin }: { b: Booking; timezone: string; now: Date; onJoin: () => void }) {
  const phase = phaseAt(b.startAt, b.endAt, now);
  const opensAt = new Date(new Date(b.startAt).getTime() - JOIN_EARLY_MS);
  const isToday = dateKey(b.startAt, timezone) === dateKey(now, timezone);
  return (
    <section className="next-call" aria-label="Next call">
      <span className="eyebrow">Next call</span>
      <div className="row gap-12">
        <Avatar name={b.requesterName} size={40} />
        <div className="stack">
          <strong>{b.requesterName}</strong>
          <span className="small muted">
            {callTypeLabel(b.callType)} · {b.durationMinutes} min
          </span>
        </div>
      </div>
      <div className="small">
        {isToday ? 'Today' : formatDay(b.startAt, timezone)} · {formatTimeRange(b.startAt, b.endAt, timezone)}
      </div>
      {phase === 'LIVE' ? (
        <button className="btn btn-danger btn-block" onClick={onJoin}>
          <span className="live-dot" /> Join now
        </button>
      ) : phase === 'JOIN_OPEN' ? (
        <button className="btn btn-white btn-block" onClick={onJoin}>
          <Icon name="video" /> Join call
        </button>
      ) : (
        <>
          <button className="btn btn-on-dark btn-block" disabled>
            <Icon name="clock" /> Opens at {formatTime(opensAt, timezone)}
          </button>
          <span className="small muted" style={{ textAlign: 'center' }}>
            You can join 10 minutes before the call
          </span>
        </>
      )}
    </section>
  );
}

export function BookingLinkCard({ username }: { username: string }) {
  const toast = useToast();
  const url = `${window.location.origin}/${username}`;
  return (
    <section className="card panel" aria-label="Your booking link">
      <span className="panel-title">Your booking link</span>
      <div className="email-chip">
        <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          creators.app/{username}
        </span>
        <button
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              toast('Link copied');
            } catch {
              toast(url, { kind: 'info' });
            }
          }}
        >
          <Icon name="copy" size={14} /> Copy
        </button>
      </div>
      <a className="btn btn-ghost btn-sm" href={`/${username}`} target="_blank" rel="noreferrer">
        Preview booking page <Icon name="external" size={14} />
      </a>
    </section>
  );
}

export function QuickLinks() {
  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <Link to="/dashboard/bookings/availability" className="upcoming-row" style={{ textDecoration: 'none' }}>
        <span className="detail-icon">
          <Icon name="clock" />
        </span>
        <span style={{ flex: 1, fontWeight: 500 }}>Manage availability & pricing</span>
        <Icon name="chevron-right" />
      </Link>
      <Link to="/dashboard/brands" className="upcoming-row" style={{ textDecoration: 'none' }}>
        <span className="detail-icon">
          <Icon name="briefcase" />
        </span>
        <span style={{ flex: 1, fontWeight: 500 }}>Schedule a brand call</span>
        <Icon name="chevron-right" />
      </Link>
    </section>
  );
}

export function AgentCard() {
  return (
    <section className="card panel" aria-label="AI agent">
      <div className="row gap-8">
        <span className="detail-icon">
          <Icon name="bot" />
        </span>
        <span className="panel-title">Let AI take brand calls</span>
        <span className="chip" style={{ marginLeft: 'auto' }}>
          Optional
        </span>
      </div>
      <p className="small muted">Your AI agent can answer brand enquiries, share your rates and book calls into your open hours.</p>
      <Link to="/dashboard/dm-automation" className="btn btn-secondary btn-sm">
        Set up AI agent
      </Link>
    </section>
  );
}
