import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { api } from '../../api/client';
import type { Booking } from '../../api/types';
import { Avatar, Icon } from '../../components/ui';
import { useBookingActions } from '../../hooks/bookings';
import { useNow } from '../../hooks/useNow';
import { callTypeLabel, phaseAt } from '../../lib/format';

const SNOOZE_MS = 5 * 60_000;
const key = (b: Booking, phase: string) => `call-note:${b.id}:${phase}`;

/**
 * "Starts in 10 min" / "Live now" notifications (Figma C51, C51b).
 * Polls the next call; dismissals and snoozes last for the browser session.
 */
export function CallNotifier() {
  const now = useNow(15_000);
  const location = useLocation();
  const actions = useBookingActions();
  const [, force] = useState(0);
  const { data } = useQuery({
    queryKey: ['bookings', 'next-call'],
    queryFn: () => api<{ booking: Booking | null }>('/bookings/notifications/next-call'),
    refetchInterval: 30_000,
  });

  const b = data?.booking;
  if (!b || location.pathname.startsWith('/call/')) return null;
  const phase = phaseAt(b.startAt, b.endAt, now);
  if (phase !== 'JOIN_OPEN' && phase !== 'LIVE') return null;
  const hiddenUntil = Number(sessionStorage.getItem(key(b, phase)) ?? 0);
  if (hiddenUntil > now.getTime()) return null;

  const hide = (until: number) => {
    sessionStorage.setItem(key(b, phase), String(until));
    force((n) => n + 1);
  };
  const first = b.requesterName.split(' ')[0];
  const live = phase === 'LIVE';
  const minutes = Math.max(1, Math.ceil((new Date(b.startAt).getTime() - now.getTime()) / 60_000));

  return (
    <div className="call-toast" role="alert">
      <div className="call-toast-head">
        <Avatar name={b.requesterName} size={40} />
        <div className="stack gap-4" style={{ flex: 1 }}>
          {live ? (
            <span className="eyebrow live">
              <span className="live-dot" /> Live now
            </span>
          ) : (
            <span className="eyebrow">Starts in {minutes} min</span>
          )}
          <strong>{live ? `${first} is waiting — your call has started` : `Your call with ${first} is coming up`}</strong>
          <span className="small muted row gap-4">
            <Icon name={b.callType === 'VIDEO' ? 'video' : 'phone'} size={12} /> {callTypeLabel(b.callType)} · {b.durationMinutes} min
          </span>
        </div>
        <button className="btn btn-ghost btn-icon" onClick={() => hide(new Date(b.endAt).getTime())} aria-label="Dismiss">
          <Icon name="x" />
        </button>
      </div>
      <div className="row gap-8">
        {live ? (
          <>
            <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={() => hide(new Date(b.endAt).getTime())}>
              Dismiss
            </button>
            <button className="btn btn-danger btn-sm" style={{ flex: 1 }} onClick={() => actions.join(b)}>
              Join now
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={() => hide(Math.min(now.getTime() + SNOOZE_MS, new Date(b.startAt).getTime()))}>
              Remind me in 5 min
            </button>
            <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => actions.join(b)}>
              Open lobby
            </button>
          </>
        )}
      </div>
    </div>
  );
}
