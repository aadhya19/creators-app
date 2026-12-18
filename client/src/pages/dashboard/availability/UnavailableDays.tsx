import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../../api/client';
import type { Booking, UnavailableDays as Range } from '../../../api/types';
import { ErrorText, Icon, Modal, Spinner } from '../../../components/ui';
import { useToast } from '../../../components/Toasts';
import { formatDateRange, formatDay, formatTimeRange } from '../../../lib/format';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

export function UnavailableCard({ ranges, today, timezone }: { ranges: Range[]; today: string; timezone: string }) {
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const upcoming = ranges.filter((r) => r.endDate >= today);

  const remove = async (r: Range) => {
    try {
      await api(`/availability/unavailable-days/${r.id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['availability'] });
      toast(`${formatDateRange(r.startDate, r.endDate)} is open for bookings again`);
    } catch (err) {
      toast(errorMessage(err), { kind: 'error' });
    }
  };

  return (
    <section className="card panel" aria-labelledby="unavailable-title">
      <div className="stack gap-4">
        <h2 className="panel-title" id="unavailable-title">
          Unavailable days
        </h2>
        <p className="small muted">Days off, travel or shoots. Nobody can book you on these days.</p>
      </div>
      {upcoming.length === 0 && <p className="small muted">No days blocked.</p>}
      {upcoming.map((r) => {
        const [, sm, sd] = r.startDate.split('-');
        const [, , ed] = r.endDate.split('-');
        return (
          <div key={r.id} className="away-item">
            <div className="away-date">
              <span>{MONTHS[Number(sm) - 1]!.slice(0, 3)}</span>
              <strong>{r.startDate === r.endDate || r.startDate.slice(0, 7) !== r.endDate.slice(0, 7) ? Number(sd) : `${Number(sd)}–${Number(ed)}`}</strong>
            </div>
            <div className="stack" style={{ flex: 1, minWidth: 0 }}>
              <strong className="small">{formatDateRange(r.startDate, r.endDate)}</strong>
              <span className="small muted">{r.note ?? 'Unavailable'}</span>
            </div>
            <button className="btn btn-ghost btn-icon" onClick={() => remove(r)} aria-label={`Remove unavailable days ${formatDateRange(r.startDate, r.endDate)}`}>
              <Icon name="trash" />
            </button>
          </div>
        );
      })}
      <button className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}>
        <Icon name="plus" /> Add unavailable days
      </button>
      {adding && <UnavailableModal existing={ranges} today={today} timezone={timezone} onClose={() => setAdding(false)} />}
    </section>
  );
}

/** Add unavailable days (Figma C27): range calendar, overlap check, booked-call warning. */
function UnavailableModal({ existing, today, timezone, onClose }: { existing: Range[]; today: string; timezone: string; onClose: () => void }) {
  const [ty, tm] = today.split('-').map(Number) as [number, number];
  const [month, setMonth] = useState({ y: ty, m: tm - 1 });
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const qc = useQueryClient();
  const toast = useToast();

  const blockedBy = (d: string) => existing.find((r) => d >= r.startDate && d <= r.endDate);
  const from = start;
  const to = end ?? start;
  const overlap = from && to ? existing.find((r) => r.startDate <= to && r.endDate >= from) : undefined;

  const conflicts = useQuery({
    queryKey: ['conflicts', from, to],
    queryFn: () => api<{ conflicts: Booking[] }>(`/availability/conflicts?startDate=${from}&endDate=${to}`),
    enabled: Boolean(from && to && !overlap),
  });

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(month.y, month.m, 1));
    const offset = (first.getUTCDay() + 6) % 7; // Monday-first
    const days = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
    return [...Array<null>(offset).fill(null), ...Array.from({ length: days }, (_, i) => ymd(month.y, month.m, i + 1))];
  }, [month]);

  const pick = (d: string) => {
    setServerError('');
    if (!start || end || d < start) {
      setStart(d);
      setEnd(null);
    } else {
      setEnd(d);
    }
  };

  const shift = (delta: number) =>
    setMonth(({ y, m }) => {
      const next = m + delta;
      return { y: y + Math.floor(next / 12), m: ((next % 12) + 12) % 12 };
    });
  const atCurrentMonth = month.y === ty && month.m === tm - 1;

  const submit = async () => {
    if (!from || !to) return;
    setBusy(true);
    try {
      await api('/availability/unavailable-days', { body: { startDate: from, endDate: to, note: note.trim() || undefined } });
      await qc.invalidateQueries({ queryKey: ['availability'] });
      toast(`${formatDateRange(from, to)} marked unavailable`);
      onClose();
    } catch (err) {
      setServerError(errorMessage(err));
      setBusy(false);
    }
  };

  const booked = conflicts.data?.conflicts ?? [];

  return (
    <Modal title="Add unavailable days" subtitle="Pick a single day or a range. Fans won’t be able to book these days." onClose={onClose} size="lg">
      <div className="stack gap-16">
        <div className="calendar">
          <div className="cal-head">
            <button className="btn btn-ghost btn-icon" onClick={() => shift(-1)} disabled={atCurrentMonth} aria-label="Previous month">
              <Icon name="chevron-left" />
            </button>
            <span aria-live="polite">
              {MONTHS[month.m]} {month.y}
            </span>
            <button className="btn btn-ghost btn-icon" onClick={() => shift(1)} aria-label="Next month">
              <Icon name="chevron-right" />
            </button>
          </div>
          <div className="cal-grid" role="grid">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
              <span key={d} className="cal-dow" aria-hidden="true">
                {d}
              </span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={`blank-${i}`} />;
              const past = d < today;
              const blocked = blockedBy(d);
              const selected = d === from || d === to;
              const inRange = from && to && d > from && d < to;
              return (
                <button
                  key={d}
                  className={`cal-day ${selected ? 'selected' : ''} ${inRange ? 'in-range' : ''} ${blocked ? 'blocked' : ''}`}
                  disabled={past}
                  onClick={() => pick(d)}
                  aria-pressed={Boolean(selected || inRange)}
                  aria-label={`${d}${blocked ? `, already unavailable (${blocked.note ?? 'unavailable'})` : ''}`}
                  title={blocked ? `Already unavailable${blocked.note ? ` · ${blocked.note}` : ''}` : undefined}
                >
                  {Number(d.slice(8))}
                </button>
              );
            })}
          </div>
        </div>

        <p className="small muted">
          {from ? (
            <>
              Selected: <strong style={{ color: 'var(--text)' }}>{formatDateRange(from, to!)}</strong>
              {!end && ' · pick an end date for a range'}
            </>
          ) : (
            'Pick a start date.'
          )}
        </p>

        {overlap && (
          <ErrorText>
            {formatDateRange(overlap.startDate, overlap.endDate)} is already unavailable{overlap.note ? ` (${overlap.note})` : ''}.
          </ErrorText>
        )}

        <div className="field">
          <label className="label" htmlFor="away-note">
            Note <span className="muted" style={{ fontWeight: 400 }}>(optional, only you see this)</span>
          </label>
          <input id="away-note" className="input" maxLength={60} placeholder="e.g. Goa shoot" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {conflicts.isFetching && <Spinner label="Checking booked calls" />}
        {booked.length > 0 && !overlap && (
          <div className="warn-box" role="status">
            <strong className="row gap-8">
              <Icon name="alert" />
              {booked.length} booked {booked.length === 1 ? 'call falls' : 'calls fall'} on these days
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {booked.map((b) => (
                <li key={b.id}>
                  {b.requesterName} · {formatDay(b.startAt, timezone)}, {formatTimeRange(b.startAt, b.endAt, timezone)}
                </li>
              ))}
            </ul>
            <span className="muted">
              These calls stay booked. If you can’t make one, cancel it from Upcoming — they’ll get your booking link to pick another time.
            </span>
          </div>
        )}
        <ErrorText>{serverError}</ErrorText>
      </div>
      <div className="modal-actions">
        <button className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={submit} disabled={!from || Boolean(overlap) || busy}>
          {busy ? <Spinner /> : 'Add unavailable days'}
        </button>
      </div>
    </Modal>
  );
}
