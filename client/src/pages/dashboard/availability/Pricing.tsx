import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../../api/client';
import type { Availability, CallType, PricingOption } from '../../../api/types';
import { ErrorText, Icon, Spinner } from '../../../components/ui';
import { useToast } from '../../../components/Toasts';

const DURATIONS = [15, 30, 45, 60];
const ORDER: CallType[] = ['VIDEO', 'VOICE'];
const MAX_RUPEES = 100_000;

interface Row {
  callType: CallType;
  durationMinutes: number;
  rupees: string;
  active: boolean;
}

const toRows = (pricing: PricingOption[]): Row[] =>
  ORDER.map((callType) => {
    const p = pricing.find((x) => x.callType === callType);
    return {
      callType,
      durationMinutes: p?.durationMinutes ?? (callType === 'VIDEO' ? 30 : 15),
      rupees: String((p?.priceAmount ?? (callType === 'VIDEO' ? 150_000 : 80_000)) / 100),
      active: p?.active ?? true,
    };
  });

export function Pricing({ pricing, onDirtyChange }: { pricing: PricingOption[]; onDirtyChange: (dirty: boolean) => void }) {
  const [rows, setRows] = useState(() => toRows(pricing));
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();

  const saved = JSON.stringify(toRows(pricing));
  const dirty = JSON.stringify(rows) !== saved;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const problem = (r: Row) => {
    if (!r.active) return null;
    if (!/^\d+$/.test(r.rupees)) return 'Enter a whole number of rupees.';
    if (Number(r.rupees) > MAX_RUPEES) return `Keep it under ₹${MAX_RUPEES.toLocaleString('en-IN')}.`;
    return null;
  };
  const invalid = rows.some(problem) || rows.every((r) => !r.active);
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setBusy(true);
    try {
      const res = await api<Availability>('/availability/pricing', {
        method: 'PUT',
        body: { options: rows.map((r) => ({ callType: r.callType, durationMinutes: r.durationMinutes, priceAmount: Number(r.rupees || 0) * 100, active: r.active })) },
      });
      qc.setQueryData(['availability'], res);
      setRows(toRows(res.pricing));
      toast('Prices saved. New bookings use these prices.');
    } catch (err) {
      toast(errorMessage(err), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card panel" aria-labelledby="pricing-title" style={{ maxWidth: 760 }}>
      <div className="stack gap-4">
        <h2 className="panel-title" id="pricing-title">
          Call types & prices
        </h2>
        <p className="small muted">Fans pay upfront when they request a call, and get refunded automatically if you decline.</p>
      </div>
      <div>
        {rows.map((r, i) => {
          const err = problem(r);
          return (
            <div key={r.callType} className="price-row">
              <label className="day-name">
                <input type="checkbox" aria-label={`Offer ${r.callType === 'VIDEO' ? 'video' : 'voice'} calls`} checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} />
                <Icon name={r.callType === 'VIDEO' ? 'video' : 'phone'} />
                {r.callType === 'VIDEO' ? 'Video' : 'Voice'}
              </label>
              <select
                className="time-select"
                aria-label={`${r.callType === 'VIDEO' ? 'Video' : 'Voice'} call length`}
                value={r.durationMinutes}
                disabled={!r.active}
                onChange={(e) => set(i, { durationMinutes: Number(e.target.value) })}
              >
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} min
                  </option>
                ))}
              </select>
              <div className="money-input">
                <span aria-hidden="true">₹</span>
                <input
                  className={`input ${err ? 'has-error' : ''}`}
                  inputMode="numeric"
                  aria-label={`${r.callType === 'VIDEO' ? 'Video' : 'Voice'} call price in rupees`}
                  value={r.rupees}
                  disabled={!r.active}
                  onChange={(e) => set(i, { rupees: e.target.value.replace(/[^\d]/g, '') })}
                />
              </div>
              {err ? <ErrorText>{err}</ErrorText> : <span className="small muted">{r.active ? 'Offered' : 'Not offered'}</span>}
            </div>
          );
        })}
      </div>
      {rows.every((r) => !r.active) && <ErrorText>Offer at least one call type.</ErrorText>}
      <div className="save-bar">
        <button className="btn btn-primary" onClick={save} disabled={!dirty || invalid || busy}>
          {busy ? (
            <>
              <Spinner /> Saving…
            </>
          ) : (
            'Save prices'
          )}
        </button>
        {dirty && (
          <button className="btn btn-ghost" onClick={() => setRows(toRows(pricing))}>
            Discard changes
          </button>
        )}
      </div>
    </section>
  );
}
