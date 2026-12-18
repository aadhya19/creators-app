import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Booking, RequesterType } from '../../api/types';
import { Icon, Spinner, useDismiss } from '../../components/ui';
import { useToast } from '../../components/Toasts';
import { useUser } from '../../hooks/auth';
import { useBookingActions, useOverview } from '../../hooks/bookings';
import { useNow } from '../../hooks/useNow';
import { BookingDrawer } from './bookings/BookingDrawer';
import { AgentCard, BookingLinkCard, NextCallCard, QuickLinks, RequestCard, StatCards, UpcomingRow } from './bookings/BookingParts';
import { ConfirmModal, DeclineModal } from './bookings/DeclineModal';
import { BookingsIntro } from './bookings/BookingsIntro';
import { formatMoney } from '../../lib/format';

export function Bookings() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const type: RequesterType = params.get('tab') === 'brands' ? 'BRAND' : 'FAN';
  const { data, isLoading, isError, refetch } = useOverview(type);
  const now = useNow(30_000);
  const actions = useBookingActions();
  const toast = useToast();

  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [cancelAll, setCancelAll] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useDismiss(menu, () => setMenu(false));

  if (isLoading) return <BookingsSkeleton />;
  if (isError || !data) {
    return (
      <div className="empty card">
        <p>We couldn’t load your bookings.</p>
        <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={() => refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!data.setupComplete) return <BookingsIntro />;

  const tz = data.timezone;
  const all = [...data.needsResponse, ...data.upcoming];
  const details = detailsId ? all.find((b) => b.id === detailsId) ?? null : null;

  const decline = async (b: Booking, input: Parameters<typeof actions.decline>[1]) => {
    const ok = await actions.decline(b, input);
    if (ok) {
      setDeclining(null);
      setDetailsId(null);
    }
    return ok;
  };

  return (
    <>
      <header className="page-head">
        <div className="stack gap-4">
          <h1 className="page-title">Bookings</h1>
          <p className="muted">Paid calls with your {type === 'BRAND' ? 'brand partners' : 'fans'}, in {tz.replace('_', ' ')} time.</p>
        </div>
        <div className="row gap-12" style={{ flexWrap: 'wrap' }}>
        <AvailabilityLink />
        <div className="tabs" role="tablist" aria-label="Booking type">
          {(['BRAND', 'FAN'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              className="tab"
              aria-selected={type === t}
              onClick={() => setParams(t === 'BRAND' ? { tab: 'brands' } : {}, { replace: true })}
            >
              {t === 'BRAND' ? 'Brands' : 'Fans'}
            </button>
          ))}
        </div>
        </div>
      </header>

      <StatCards stats={data.stats} type={type} />

      <div className="bookings-grid">
        <div className="stack gap-24">
          <section className="stack gap-12" aria-labelledby="needs-response">
            <div className="stack gap-4">
              <h2 id="needs-response" className="section-label">
                Needs your response <span className="count-pill">{data.needsResponse.length}</span>
              </h2>
              <p className="small muted">Unanswered requests expire after 48h, or 2h before the call</p>
            </div>
            {data.needsResponse.length === 0 ? (
              <div className="card empty">
                <Icon name="check" size={20} />
                <p style={{ marginTop: 8 }}>You’re all caught up. New requests show up here.</p>
              </div>
            ) : (
              data.needsResponse.map((b) => (
                <RequestCard
                  key={b.id}
                  b={b}
                  timezone={tz}
                  now={now}
                  onDetails={() => setDetailsId(b.id)}
                  onAccept={() => actions.accept(b)}
                  onDecline={() => setDeclining(b)}
                />
              ))
            )}
          </section>

          <section className="stack gap-12" aria-labelledby="upcoming">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 id="upcoming" className="section-label">
                Upcoming <span className="count-pill">{data.upcoming.length}</span>
              </h2>
              {data.upcoming.length > 0 && (
                <div ref={menuRef} style={{ position: 'relative' }}>
                  <button className="btn btn-ghost btn-icon" aria-label="Upcoming calls actions" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                    <Icon name="more" />
                  </button>
                  {menu && (
                    <div className="menu" role="menu">
                      <button
                        role="menuitem"
                        className="danger"
                        onClick={() => {
                          setMenu(false);
                          setCancelAll(true);
                        }}
                      >
                        <Icon name="x" /> Cancel all upcoming calls
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="card">
              {data.upcoming.length === 0 ? (
                <div className="empty">
                  <p>No upcoming calls yet. Share your booking link to get booked.</p>
                </div>
              ) : (
                data.upcoming.map((b) => (
                  <UpcomingRow
                    key={b.id}
                    b={b}
                    timezone={tz}
                    now={now}
                    onDetails={() => setDetailsId(b.id)}
                    onCancel={() => setCancelling(b)}
                    onJoin={() => actions.join(b)}
                  />
                ))
              )}
            </div>
          </section>
        </div>

        <aside className="stack gap-16" aria-label="Shortcuts">
          {data.nextCall && <NextCallCard b={data.nextCall} timezone={tz} now={now} onJoin={() => actions.join(data.nextCall!)} />}
          <AgentCard />
          {user.username && <BookingLinkCard username={user.username} />}
          <QuickLinks />
        </aside>
      </div>

      {details && (
        <BookingDrawer
          booking={details}
          timezone={tz}
          now={now}
          onClose={() => setDetailsId(null)}
          onAccept={async () => {
            if (await actions.accept(details)) setDetailsId(null);
          }}
          onDecline={() => setDeclining(details)}
          onCancel={() => setCancelling(details)}
          onJoin={() => actions.join(details)}
        />
      )}
      {declining && <DeclineModal booking={declining} onCancel={() => setDeclining(null)} onDecline={(input) => decline(declining, input)} />}
      {cancelling && (
        <ConfirmModal
          title={`Cancel your call with ${cancelling.requesterName.split(' ')[0]}?`}
          body={`${cancelling.requesterName.split(' ')[0]} gets ${formatMoney(cancelling.amount)} back and your booking link to pick another time. This can’t be undone.`}
          confirmLabel="Cancel call"
          onCancel={() => setCancelling(null)}
          onConfirm={async () => {
            if (await actions.cancel(cancelling)) {
              setCancelling(null);
              setDetailsId(null);
            }
          }}
        />
      )}
      {cancelAll && (
        <ConfirmModal
          title={`Cancel all ${data.upcoming.length} upcoming calls?`}
          body="Everyone is refunded in full and gets your booking link to pick another time. This can’t be undone."
          confirmLabel="Cancel all calls"
          onCancel={() => setCancelAll(false)}
          onConfirm={async () => {
            const results = await Promise.all(data.upcoming.map((b) => actions.cancel(b, { quiet: true })));
            const done = results.filter(Boolean).length;
            if (done) toast(`${done} ${done === 1 ? 'call' : 'calls'} cancelled · everyone is refunded`);
            setCancelAll(false);
          }}
        />
      )}
    </>
  );
}

function BookingsSkeleton() {
  return (
    <div className="stack gap-16" aria-busy="true">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="skeleton" style={{ width: 160, height: 28 }} />
        <Spinner />
      </div>
      <div className="stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ height: 104 }} />
        ))}
      </div>
      <div className="skeleton" style={{ height: 180 }} />
      <div className="skeleton" style={{ height: 180 }} />
    </div>
  );
}

function AvailabilityLink() {
  return (
    <Link to="/dashboard/bookings/availability" className="btn btn-secondary btn-sm">
      <Icon name="clock" /> Availability & pricing
    </Link>
  );
}
