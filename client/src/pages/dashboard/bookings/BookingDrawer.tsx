import { useEffect, useRef, type ReactNode } from 'react';
import type { Booking } from '../../../api/types';
import { Avatar, Icon } from '../../../components/ui';
import { callTypeLabel, formatDay, formatMoney, formatTimeRange, phaseAt, timeUntil } from '../../../lib/format';

const STATUS_LABEL: Record<Booking['status'], string> = {
  PENDING: 'Needs your response',
  ACCEPTED: 'Booked',
  DECLINED: 'Declined',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  COMPLETED: 'Completed',
};

/** Request details side panel (Figma C23). */
export function BookingDrawer({
  booking: b,
  timezone,
  now,
  onClose,
  onAccept,
  onDecline,
  onCancel,
  onJoin,
}: {
  booking: Booking;
  timezone: string;
  now: Date;
  onClose: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onCancel: () => void;
  onJoin: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const first = b.requesterName.split(' ')[0];
  const phase = b.status === 'ACCEPTED' ? phaseAt(b.startAt, b.endAt, now) : null;

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <aside ref={ref} className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" tabIndex={-1}>
        <div className="row gap-12" style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)' }}>
          <Avatar name={b.requesterName} size={44} />
          <div className="stack" style={{ flex: 1, minWidth: 0 }}>
            <h2 id="drawer-title" style={{ fontSize: 18 }}>
              {b.requesterName}
            </h2>
            <span className="small muted">
              {b.requesterHandle ?? (b.requesterType === 'BRAND' ? 'Brand' : 'Fan')}
              {b.isFirstBooking && ' · First-time booking'}
            </span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close details">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="drawer-body">
          <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
            <span className={`chip ${b.status === 'PENDING' ? 'chip-warn' : b.status === 'ACCEPTED' ? 'chip-success' : ''}`}>{STATUS_LABEL[b.status]}</span>
            {b.status === 'PENDING' && <span className="chip">Respond in {timeUntil(b.expiresAt, now)}</span>}
          </div>
          <Detail icon={b.callType === 'VIDEO' ? 'video' : 'phone'} label="Call">
            {callTypeLabel(b.callType)} call · {b.durationMinutes} min
          </Detail>
          <Detail icon="calendar" label="When">
            {formatDay(b.startAt, timezone)} · {formatTimeRange(b.startAt, b.endAt, timezone)}
            <div className="small muted">{timezone.replace('_', ' ')}</div>
          </Detail>
          <Detail icon="wallet" label="Payment">
            {formatMoney(b.amount, b.currency)} ·{' '}
            {b.paymentStatus === 'PAID' ? 'Paid, held until the call' : b.paymentStatus === 'REFUND_PENDING' ? 'Refund processing' : 'Refunded'}
          </Detail>
          {b.otherRequestsForSlot > 0 && b.status === 'PENDING' && (
            <div className="info-box">
              <Icon name="info" />
              <span>
                {b.otherRequestsForSlot} other {b.otherRequestsForSlot === 1 ? 'request' : 'requests'} for this time. Accepting this one declines and refunds the
                others automatically.
              </span>
            </div>
          )}
          {b.message && (
            <div className="stack gap-8">
              <span className="label">Message from {first}</span>
              <div className="quote-box">“{b.message}”</div>
            </div>
          )}
        </div>
        {b.status === 'PENDING' && (
          <div className="drawer-foot">
            <button className="btn btn-secondary" onClick={onDecline}>
              Decline
            </button>
            <button className="btn btn-primary" onClick={onAccept}>
              Accept
            </button>
          </div>
        )}
        {b.status === 'ACCEPTED' && (
          <div className="drawer-foot">
            <button className="btn btn-danger-outline" onClick={onCancel}>
              Cancel call
            </button>
            {(phase === 'JOIN_OPEN' || phase === 'LIVE') && (
              <button className={`btn ${phase === 'LIVE' ? 'btn-danger' : 'btn-primary'}`} onClick={onJoin}>
                {phase === 'LIVE' ? 'Join now' : 'Join'}
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}

function Detail({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div className="detail-row">
      <span className="detail-icon">
        <Icon name={icon} />
      </span>
      <div className="stack gap-4">
        <span className="small muted">{label}</span>
        <div style={{ fontWeight: 500 }}>{children}</div>
      </div>
    </div>
  );
}
