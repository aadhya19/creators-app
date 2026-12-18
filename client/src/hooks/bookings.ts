import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import type { Booking, BookingsOverview, DeclineReason, RequesterType } from '../api/types';
import { useToast } from '../components/Toasts';
import { formatMoney } from '../lib/format';

export const UNDO_WINDOW_MS = 30_000;

export function useOverview(type: RequesterType = 'FAN') {
  return useQuery({
    queryKey: ['bookings', type],
    queryFn: () => api<BookingsOverview>(`/bookings?type=${type}`),
    refetchInterval: 30_000,
  });
}

const firstName = (b: Booking) => b.requesterName.split(' ')[0];

/** Booking mutations with the toasts from the design (accept, decline + undo, cancel, join). */
export function useBookingActions() {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const refresh = () => qc.invalidateQueries({ queryKey: ['bookings'] });

  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await fn();
    } catch (err) {
      toast(errorMessage(err), { kind: 'error', durationMs: 5000 });
      await refresh();
      return undefined;
    }
  };

  return {
    async accept(b: Booking) {
      const res = await run(() => api<{ booking: Booking; autoDeclined: number }>(`/bookings/${b.id}/accept`, { method: 'POST' }));
      if (!res) return false;
      const extra = res.autoDeclined
        ? ` · ${res.autoDeclined} other ${res.autoDeclined === 1 ? 'request' : 'requests'} for this time ${res.autoDeclined === 1 ? 'was' : 'were'} declined and refunded`
        : '';
      toast(`Call booked with ${firstName(b)}${extra}`, { durationMs: 5000 });
      await refresh();
      return true;
    },

    async decline(b: Booking, input: { reason: DeclineReason; message?: string; sendBookingLink: boolean }) {
      const res = await run(() => api<{ booking: Booking }>(`/bookings/${b.id}/decline`, { body: input }));
      if (!res) return false;
      toast(`Request declined · ${firstName(b)} is refunded ${formatMoney(b.amount, b.currency)}`, {
        durationMs: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: async () => {
            const undone = await run(() => api(`/bookings/${b.id}/undo-decline`, { method: 'POST' }));
            if (undone) toast(`Request from ${firstName(b)} restored`, { kind: 'info' });
            await refresh();
          },
        },
      });
      await refresh();
      return true;
    },

    async cancel(b: Booking, opts: { quiet?: boolean } = {}) {
      const res = await run(() => api(`/bookings/${b.id}/cancel`, { method: 'POST' }));
      if (!res) return false;
      if (!opts.quiet) toast(`Call cancelled · ${firstName(b)} is refunded ${formatMoney(b.amount, b.currency)}`);
      await refresh();
      return true;
    },

    async join(b: Booking) {
      const res = await run(() => api<{ roomPath: string }>(`/bookings/${b.id}/join`, { method: 'POST' }));
      if (res) navigate(res.roomPath);
    },

    refresh,
  };
}
