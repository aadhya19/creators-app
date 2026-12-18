import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useBlocker } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { Availability as AvailabilityData, DayHours } from '../../api/types';
import { Icon, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../components/Toasts';
import { dateKey } from '../../lib/format';
import { dayProblem } from '../../lib/hours';
import { Pricing } from './availability/Pricing';
import { UnavailableCard } from './availability/UnavailableDays';
import { WeeklyHours } from './availability/WeeklyHours';

interface Draft {
  timezone: string;
  bufferMinutes: number;
  minNoticeHours: number;
  bookAheadDays: number;
  barterEnabled: boolean;
  weeklyHours: DayHours[];
}

const RECOMMENDED = { bufferMinutes: 15, minNoticeHours: 24, bookAheadDays: 30 };
const BUFFERS = [0, 5, 10, 15, 30, 60];
const NOTICE = [1, 2, 4, 12, 24, 48];
const AHEAD = [7, 14, 30, 60, 90];

const toDraft = (a: AvailabilityData): Draft => ({
  timezone: a.settings.timezone,
  bufferMinutes: a.settings.bufferMinutes,
  minNoticeHours: a.settings.minNoticeHours,
  bookAheadDays: a.settings.bookAheadDays,
  barterEnabled: a.settings.barterEnabled,
  weeklyHours: a.weeklyHours,
});

/** What gets saved: disabled days carry no ranges. Also used to detect unsaved changes. */
const normalise = (d: Draft) => ({ ...d, weeklyHours: d.weeklyHours.map((w) => ({ ...w, ranges: w.enabled ? w.ranges : [] })) });
const same = (a: Draft, b: Draft) => JSON.stringify(normalise(a)) === JSON.stringify(normalise(b));

function timezones(current: string) {
  const all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  return all.includes(current) ? all : [current, ...all];
}

function tzLabel(tz: string) {
  const short = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value;
  const named = tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' ? 'IST' : short;
  return `${tz.replace(/_/g, ' ')}${named ? ` (${named})` : ''}`;
}

export function Availability() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['availability'], queryFn: () => api<AvailabilityData>('/availability') });
  const [tab, setTab] = useState<'availability' | 'pricing'>('availability');

  if (isLoading) {
    return (
      <div className="center-page" style={{ minHeight: 300 }}>
        <Spinner />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="card empty">
        <p>We couldn’t load your availability.</p>
        <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={() => refetch()}>
          Try again
        </button>
      </div>
    );
  }
  return <AvailabilityEditor key={data.settings.setupComplete ? 'ready' : 'new'} data={data} tab={tab} setTab={setTab} />;
}

function AvailabilityEditor({
  data,
  tab,
  setTab,
}: {
  data: AvailabilityData;
  tab: 'availability' | 'pricing';
  setTab: (t: 'availability' | 'pricing') => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const saved = useMemo(() => toDraft(data), [data]);
  const [draft, setDraft] = useState<Draft>(saved);
  const [saving, setSaving] = useState(false);
  const [pricingDirty, setPricingDirty] = useState(false);
  const [switchPrompt, setSwitchPrompt] = useState(false);

  // First-time setup: nothing is saved yet, so treat the defaults as a change to save.
  const isNew = !data.settings.setupComplete;
  const changed = !same(draft, saved);
  const dirty = isNew || changed;
  const problems = draft.weeklyHours.some((d) => d.enabled && dayProblem(d.ranges));
  const noHours = draft.weeklyHours.every((d) => !d.enabled);
  const today = dateKey(new Date(), draft.timezone);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => (changed || pricingDirty) && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (!changed && !pricingDirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [changed, pricingDirty]);

  const save = async () => {
    if (problems || noHours) {
      toast(noHours ? 'Turn on at least one day.' : 'Fix the highlighted hours first.', { kind: 'error' });
      return false;
    }
    setSaving(true);
    try {
      const res = await api<AvailabilityData>('/availability', { method: 'PUT', body: normalise(draft) });
      qc.setQueryData(['availability'], res);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
      setDraft(toDraft(res));
      toast(isNew ? 'You’re all set. Share your link to start getting booked.' : 'Availability saved. Your booked calls stay as they are');
      return true;
    } catch (err) {
      toast(errorMessage(err), { kind: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onPricingDirty = useCallback((d: boolean) => setPricingDirty(d), []);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const rulesAreRecommended =
    draft.bufferMinutes === RECOMMENDED.bufferMinutes && draft.minNoticeHours === RECOMMENDED.minNoticeHours && draft.bookAheadDays === RECOMMENDED.bookAheadDays;

  return (
    <>
      <Link to="/dashboard/bookings" className="back-link">
        <Icon name="arrow-left" size={14} /> Bookings
      </Link>
      <header className="page-head">
        <div className="stack gap-12">
          <h1 className="page-title">Availability & pricing</h1>
          <div className="tabs" role="tablist" aria-label="Settings section">
            <button role="tab" className="tab" aria-selected={tab === 'availability'} onClick={() => setTab('availability')}>
              Availability
            </button>
            <button
              role="tab"
              className="tab"
              aria-selected={tab === 'pricing'}
              onClick={() => (tab !== 'pricing' && changed ? setSwitchPrompt(true) : setTab('pricing'))}
            >
              Pricing
            </button>
          </div>
        </div>
        {tab === 'availability' && (
          <div className="save-bar">
            {changed && !saving && (
              <button className="btn btn-ghost" onClick={() => setDraft(saved)}>
                Discard
              </button>
            )}
            <button className="btn btn-primary" onClick={save} disabled={!dirty || saving || problems || noHours}>
              {saving ? (
                <>
                  <Spinner /> Saving…
                </>
              ) : isNew ? (
                'Save and open bookings'
              ) : (
                'Save availability'
              )}
            </button>
          </div>
        )}
      </header>

      {tab === 'pricing' ? (
        <Pricing pricing={data.pricing} onDirtyChange={onPricingDirty} />
      ) : (
        <div className="avail-grid">
          <div className="stack gap-16">
            <section className="card panel" aria-labelledby="hours-title">
              <div className="row gap-12" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div className="stack gap-4">
                  <h2 className="panel-title" id="hours-title">
                    Weekly hours
                  </h2>
                  <p className="small muted">When fans can book calls with you.</p>
                </div>
                <label className="row gap-8 small">
                  <Icon name="globe" />
                  <select className="time-select" value={draft.timezone} onChange={(e) => set('timezone', e.target.value)} aria-label="Timezone">
                    {timezones(draft.timezone).map((tz) => (
                      <option key={tz} value={tz}>
                        {tzLabel(tz)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <WeeklyHours week={draft.weeklyHours} onChange={(w) => set('weeklyHours', w)} />
              <div className="info-box">
                <Icon name="info" />
                <span>Changes to your hours only apply to new bookings — calls already booked won’t change.</span>
              </div>
            </section>
          </div>

          <div className="stack gap-16">
            <UnavailableCard ranges={data.unavailableDays} today={today} timezone={draft.timezone} />

            <section className="card panel" aria-labelledby="rules-title">
              <h2 className="panel-title" id="rules-title">
                Booking rules
              </h2>
              <Rule label="Break between calls" value={draft.bufferMinutes} options={BUFFERS} format={(v) => (v ? `${v} min` : 'No break')} onChange={(v) => set('bufferMinutes', v)} />
              <Rule label="Notice before a booking" value={draft.minNoticeHours} options={NOTICE} format={(v) => `${v} ${v === 1 ? 'hour' : 'hours'}`} onChange={(v) => set('minNoticeHours', v)} />
              {draft.minNoticeHours < 3 && (
                <p className="small muted" style={{ margin: '-4px 0 0' }}>
                  Fans can still only book 3+ hours ahead: requests expire 2 hours before the call, and you always get at least an hour to respond.
                </p>
              )}
              <Rule label="Book up to" value={draft.bookAheadDays} options={AHEAD} format={(v) => `${v} days ahead`} onChange={(v) => set('bookAheadDays', v)} />
              <button className="link-btn small" style={{ alignSelf: 'flex-start' }} disabled={rulesAreRecommended} onClick={() => setDraft((d) => ({ ...d, ...RECOMMENDED }))}>
                {rulesAreRecommended ? 'Using recommended rules' : 'Reset to recommended'}
              </button>
            </section>

            <section className="card panel" aria-labelledby="barter-title">
              <label className="checkbox" style={{ justifyContent: 'space-between' }}>
                <span className="stack gap-4">
                  <strong id="barter-title">Barter collaborations</strong>
                  <span className="small muted">Let brands offer products or services instead of a fee.</span>
                </span>
                <input type="checkbox" aria-labelledby="barter-title" checked={draft.barterEnabled} onChange={(e) => set('barterEnabled', e.target.checked)} />
              </label>
            </section>
          </div>
        </div>
      )}

      {blocker.state === 'blocked' && (
        <Modal title="Save changes to availability?" subtitle="You have unsaved changes. If you leave now, they’ll be lost." onClose={() => blocker.reset()}>
          <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setDraft(saved);
                blocker.proceed();
              }}
            >
              Discard
            </button>
            <button className="btn btn-secondary" onClick={() => blocker.reset()}>
              Keep editing
            </button>
            {changed && (
              <button
                className="btn btn-primary"
                disabled={saving}
                onClick={async () => {
                  if (await save()) blocker.proceed();
                  else blocker.reset();
                }}
              >
                {saving ? <Spinner /> : 'Save and leave'}
              </button>
            )}
          </div>
        </Modal>
      )}

      {switchPrompt && (
        <Modal title="Save your availability first?" subtitle="You changed your hours. Save them before moving to Pricing, or discard the changes." onClose={() => setSwitchPrompt(false)}>
          <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setDraft(saved);
                setSwitchPrompt(false);
                setTab('pricing');
              }}
            >
              Discard
            </button>
            <button className="btn btn-secondary" onClick={() => setSwitchPrompt(false)}>
              Stay on Availability
            </button>
            <button
              className="btn btn-primary"
              disabled={saving}
              onClick={async () => {
                if (await save()) {
                  setSwitchPrompt(false);
                  setTab('pricing');
                }
              }}
            >
              {saving ? <Spinner /> : 'Save availability'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Rule({ label, value, options, format, onChange }: { label: string; value: number; options: number[]; format: (v: number) => string; onChange: (v: number) => void }) {
  const id = label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="rule-row">
      <label htmlFor={id} className="small" style={{ fontWeight: 500 }}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((o) => (
          <option key={o} value={o}>
            {format(o)}
          </option>
        ))}
      </select>
    </div>
  );
}
