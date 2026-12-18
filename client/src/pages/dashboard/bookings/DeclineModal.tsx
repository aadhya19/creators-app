import { useState } from 'react';
import type { Booking, DeclineReason } from '../../../api/types';
import { Icon, Modal, Spinner } from '../../../components/ui';
import { formatMoney } from '../../../lib/format';

const REASONS: { value: DeclineReason; label: string }[] = [
  { value: 'NOT_AVAILABLE', label: 'I’m not available then' },
  { value: 'NOT_OFFERED', label: 'Not something I offer' },
  { value: 'FULLY_BOOKED', label: 'Fully booked this week' },
  { value: 'OTHER', label: 'Other' },
];
const MAX = 300;

/** "Decline Priya's request?" (Figma C36) */
export function DeclineModal({
  booking,
  onCancel,
  onDecline,
}: {
  booking: Booking;
  onCancel: () => void;
  onDecline: (input: { reason: DeclineReason; message?: string; sendBookingLink: boolean }) => Promise<boolean>;
}) {
  const first = booking.requesterName.split(' ')[0];
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [message, setMessage] = useState('');
  const [sendLink, setSendLink] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    const ok = await onDecline({ reason, message: message.trim() || undefined, sendBookingLink: sendLink });
    if (!ok) setBusy(false);
  };

  return (
    <Modal title={`Decline ${first}’s request?`} subtitle="Let them know why — it helps keep things friendly." onClose={onCancel} size="lg">
      <div className="stack gap-16">
        <div className="stack gap-8">
          <span className="label" id="reason-label">
            Reason
          </span>
          <div className="reason-chips" role="radiogroup" aria-labelledby="reason-label">
            {REASONS.map((r) => (
              <button key={r.value} type="button" role="radio" aria-checked={reason === r.value} aria-pressed={reason === r.value} className="reason-chip" onClick={() => setReason(r.value)}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <div className="label-row">
            <label className="label" htmlFor="decline-message">
              Message for {first} <span className="muted" style={{ fontWeight: 400 }}>(optional)</span>
            </label>
            <span className="hint">
              {message.length}/{MAX}
            </span>
          </div>
          <textarea
            id="decline-message"
            className="textarea"
            maxLength={MAX}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={`Hi ${first}, thanks for reaching out…`}
          />
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={sendLink} onChange={(e) => setSendLink(e.target.checked)} />
          <span>Send my booking link so {first} can pick another time</span>
        </label>
        <div className="info-box">
          <Icon name="info" />
          <span>
            {first} gets {formatMoney(booking.amount, booking.currency)} back automatically. The slot opens up for others.
          </span>
        </div>
      </div>
      <div className="modal-actions">
        <button className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-danger" onClick={submit} disabled={!reason || busy}>
          {busy ? <Spinner /> : 'Decline request'}
        </button>
      </div>
    </Modal>
  );
}

/** A small yes/no confirmation for destructive actions. */
export function ConfirmModal({
  title,
  body,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onCancel} size="sm">
      <p className="muted">{body}</p>
      <div className="modal-actions">
        <button className="btn btn-secondary" onClick={onCancel}>
          Keep it
        </button>
        <button
          className="btn btn-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
          }}
        >
          {busy ? <Spinner /> : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
