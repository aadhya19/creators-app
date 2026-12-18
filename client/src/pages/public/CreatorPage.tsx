import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { api, ApiError, errorMessage } from '../../api/client';
import type { CallType, PublicCreator, RequesterType } from '../../api/types';
import { Avatar, ErrorText, FullPageSpinner, Icon, Spinner } from '../../components/ui';
import { callTypeLabel, formatDay, formatMoney, formatTime } from '../../lib/format';
import { EMAIL_RE } from '../../lib/validation';
import { fontClass } from '../onboarding/WebsiteStep';
import { NotFound } from '../NotFound';


function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The fan-facing booking page at /:username. Payment is simulated. */
export function CreatorPage() {
  const { username = '' } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['public', username],
    queryFn: () => api<{ creator: PublicCreator }>(`/public/creators/${encodeURIComponent(username)}`),
    retry: false,
  });

  if (isLoading) return <FullPageSpinner />;
  if (error instanceof ApiError && error.status === 404) return <NotFound message="There’s no creator with that link." />;
  if (!data) return <NotFound message={errorMessage(error)} />;
  return <Booker creator={data.creator} />;
}

function Booker({ creator: c }: { creator: PublicCreator }) {
  const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.username;
  const first = c.firstName ?? c.username;
  const [callType, setCallType] = useState<CallType | null>(c.offers[0]?.callType ?? null);
  const [date, setDate] = useState(c.today);
  const [slot, setSlot] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const scrollToForm = useRef(false);
  const pickSlot = (s: string) => {
    // The first pick reveals the form, which can sit below many time buttons: bring it into view
    // when it starts off screen (on phones it nearly always does).
    scrollToForm.current = slot === null;
    setSlot(s);
  };
  useEffect(() => {
    const el = formRef.current;
    if (!scrollToForm.current || !el) return;
    scrollToForm.current = false;
    if (el.getBoundingClientRect().top > window.innerHeight - 120) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    }
  }, [slot]);
  const [done, setDone] = useState<{ startAt: string } | null>(null);
  const offer = c.offers.find((o) => o.callType === callType);

  useEffect(() => {
    document.title = `Book a call with ${name}`;
  }, [name]);

  // Every date in the creator's booking window: today plus "Book up to" days (7–90), matching the server.
  const dates = useMemo(() => Array.from({ length: c.bookAheadDays + 1 }, (_, i) => addDays(c.today, i)), [c.today, c.bookAheadDays]);

  const slots = useQuery({
    queryKey: ['slots', c.username, date, callType],
    queryFn: () => api<{ slots: string[] }>(`/public/creators/${c.username}/slots?date=${date}&callType=${callType}`),
    enabled: Boolean(callType && c.bookingsOpen),
  });

  const style = { '--theme': c.themeColor } as CSSProperties;

  return (
    <div className={`public ${fontClass(c.font)}`} style={style}>
      <div className="public-wrap">
        <aside className="card profile-card">
          <Avatar name={name} src={c.avatarUrl} size={96} />
          <h1 style={{ fontSize: 22 }}>{name}</h1>
          <p className="muted">@{c.username}</p>
          <p className="small muted">Book a 1:1 call. Pay now, and you’re refunded automatically if {first} can’t make it.</p>
        </aside>

        <main className="card panel" aria-label="Book a call">
          {done ? (
            <div className="stack gap-12" style={{ alignItems: 'center', textAlign: 'center', padding: '32px 0' }}>
              <span className="detail-icon" style={{ width: 48, height: 48, background: 'var(--success-bg)', color: 'var(--success)' }}>
                <Icon name="check" size={22} />
              </span>
              <h2 style={{ fontSize: 20 }}>Request sent</h2>
              <p className="muted" style={{ maxWidth: 420 }}>
                We’ve sent your {offer ? callTypeLabel(offer.callType).toLowerCase() : ''} call request for {formatDay(done.startAt, c.timezone)} at{' '}
                {formatTime(done.startAt, c.timezone)}. Requests expire after 48 hours, or 2 hours before the call. If {first} declines or doesn’t respond in
                time, you’re refunded in full.
              </p>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setDone(null);
                  setSlot(null);
                }}
              >
                Book another time
              </button>
            </div>
          ) : !c.bookingsOpen || c.offers.length === 0 ? (
            <div className="empty">
              <p>{first} isn’t taking bookings yet. Check back soon.</p>
            </div>
          ) : (
            <>
              <section className="stack gap-8" aria-labelledby="offer-label">
                <h2 id="offer-label" className="section-label">
                  1 · Choose a call
                </h2>
                {c.offers.map((o) => (
                  <button
                    key={o.callType}
                    className="offer"
                    aria-pressed={callType === o.callType}
                    onClick={() => {
                      setCallType(o.callType);
                      setSlot(null);
                    }}
                  >
                    <span className="detail-icon" style={{ color: c.themeColor }}>
                      <Icon name={o.callType === 'VIDEO' ? 'video' : 'phone'} />
                    </span>
                    <span className="stack">
                      <strong>{callTypeLabel(o.callType)} call</strong>
                      <span className="small muted">{o.durationMinutes} min</span>
                    </span>
                    <strong style={{ marginLeft: 'auto' }}>{formatMoney(o.priceAmount)}</strong>
                  </button>
                ))}
              </section>

              <section className="stack gap-8" aria-labelledby="date-label">
                <h2 id="date-label" className="section-label">
                  2 · Pick a time
                </h2>
                <div className="date-strip" role="group" aria-label="Date">
                  {dates.map((d) => {
                    const dt = new Date(`${d}T12:00:00Z`);
                    return (
                      <button
                        key={d}
                        className="date-btn"
                        aria-label={dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}
                        aria-pressed={date === d}
                        onClick={() => {
                          setDate(d);
                          setSlot(null);
                        }}
                      >
                        <span>{dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })}</span>
                        <strong>{dt.getUTCDate()}</strong>
                        <span>{dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="small muted">Times are in {first}’s timezone ({c.timezone.replace(/_/g, ' ')}).</p>
                {slots.isLoading ? (
                  <Spinner />
                ) : slots.data?.slots.length ? (
                  <div className="slot-grid" role="group" aria-label="Start time">
                    {slots.data.slots.map((s) => (
                      <button key={s} className="slot-btn" aria-pressed={slot === s} onClick={() => pickSlot(s)}>
                        {formatTime(s, c.timezone)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="small muted">No open times on this day. Try another date.</p>
                )}
              </section>

              {slot && offer && (
                <div ref={formRef} style={{ scrollMarginTop: 16 }}>
                  <RequestForm
                    creator={c}
                    callType={offer.callType}
                    price={offer.priceAmount}
                    startAt={slot}
                    onDone={() => setDone({ startAt: slot })}
                    onSlotGone={() => {
                      setSlot(null);
                      void slots.refetch();
                    }}
                  />
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function RequestForm({
  creator: c,
  callType,
  price,
  startAt,
  onDone,
  onSlotGone,
}: {
  creator: PublicCreator;
  callType: CallType;
  price: number;
  startAt: string;
  onDone: () => void;
  onSlotGone: () => void;
}) {
  const [form, setForm] = useState({ name: '', email: '', handle: '', message: '' });
  const [requesterType, setRequesterType] = useState<RequesterType>('FAN');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) return setError('Enter your name.');
    if (!EMAIL_RE.test(form.email.trim())) return setError('Enter a valid email.');
    setBusy(true);
    setError('');
    try {
      await api(`/public/creators/${c.username}/bookings`, {
        body: {
          callType,
          startAt,
          requesterType,
          name: form.name.trim(),
          email: form.email.trim(),
          handle: form.handle.trim() || undefined,
          message: form.message.trim() || undefined,
        },
      });
      onDone();
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === 'SLOT_UNAVAILABLE') {
        onSlotGone();
        return;
      }
      setError(errorMessage(err));
    }
  };

  return (
    <form className="stack gap-12" onSubmit={submit} noValidate aria-labelledby="details-label">
      <h2 id="details-label" className="section-label">
        3 · Your details
      </h2>
      <div className="tabs" role="radiogroup" aria-label="Booking as" style={{ alignSelf: 'flex-start' }}>
        {(['FAN', 'BRAND'] as const).map((t) => (
          <button key={t} type="button" role="radio" className="tab" aria-checked={requesterType === t} aria-selected={requesterType === t} onClick={() => setRequesterType(t)}>
            {t === 'FAN' ? 'I’m a fan' : 'I’m a brand'}
          </button>
        ))}
      </div>
      <div className="row gap-12" style={{ flexWrap: 'wrap' }}>
        <div className="field" style={{ flex: '1 1 200px' }}>
          <label className="label" htmlFor="b-name">
            {requesterType === 'BRAND' ? 'Brand name' : 'Your name'}
          </label>
          <input id="b-name" className="input" value={form.name} onChange={set('name')} autoComplete={requesterType === 'BRAND' ? 'organization' : 'name'} />
        </div>
        <div className="field" style={{ flex: '1 1 200px' }}>
          <label className="label" htmlFor="b-email">
            Email
          </label>
          <input id="b-email" className="input" type="email" value={form.email} onChange={set('email')} autoComplete="email" />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="b-handle">
          Instagram handle <span className="muted" style={{ fontWeight: 400 }}>(optional)</span>
        </label>
        <input id="b-handle" className="input" placeholder="@yourhandle" value={form.handle} onChange={set('handle')} />
      </div>
      <div className="field">
        <label className="label" htmlFor="b-message">
          What would you like to talk about? <span className="muted" style={{ fontWeight: 400 }}>(optional)</span>
        </label>
        <textarea id="b-message" className="textarea" maxLength={500} value={form.message} onChange={set('message')} />
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn btn-block" style={{ background: c.themeColor, color: '#fff' }} disabled={busy}>
        {busy ? <Spinner /> : `Request & pay ${formatMoney(price)}`}
      </button>
      <p className="hint" style={{ textAlign: 'center' }}>
        Demo: payment is simulated. You’re refunded automatically if the request is declined or expires.
      </p>
    </form>
  );
}
