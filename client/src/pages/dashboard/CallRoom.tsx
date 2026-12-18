import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { Booking } from '../../api/types';
import { Avatar, FullPageSpinner, Icon } from '../../components/ui';
import { useUser } from '../../hooks/auth';
import { useNow } from '../../hooks/useNow';
import { callTypeLabel, formatDuration, formatTime, JOIN_EARLY_MS, phaseAt } from '../../lib/format';
import { NotFound } from '../NotFound';

/**
 * The call lobby/room. Real-time media is out of scope for this assignment, so this
 * shows the lobby, timing and controls that a WebRTC provider would plug into.
 */
export function CallRoom() {
  const { id = '' } = useParams();
  const user = useUser();
  const now = useNow(1000);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const { data, isLoading } = useQuery({
    queryKey: ['booking', id],
    queryFn: () => api<{ booking: Booking }>(`/bookings/${id}`),
  });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (isLoading) return <FullPageSpinner />;
  if (!data) return <NotFound message="This call doesn’t exist or isn’t yours." />;
  const b = data.booking;
  const phase = b.status === 'ACCEPTED' ? phaseAt(b.startAt, b.endAt, now) : 'ENDED';
  const me = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();

  let status: string;
  if (phase === 'SCHEDULED') status = `Lobby opens at ${formatTime(new Date(new Date(b.startAt).getTime() - JOIN_EARLY_MS), tz)}`;
  else if (phase === 'JOIN_OPEN') status = `Starts in ${formatDuration(new Date(b.startAt).getTime() - now.getTime())} · waiting in the lobby`;
  else if (phase === 'LIVE') status = `Live · ${formatDuration(new Date(b.endAt).getTime() - now.getTime())} left`;
  else status = 'This call has ended';

  return (
    <div className="call-room">
      <header className="row gap-12" style={{ padding: '16px 24px', borderBottom: '1px solid #26262b' }}>
        <Link to="/dashboard/bookings" className="btn btn-on-dark btn-sm">
          <Icon name="arrow-left" /> Bookings
        </Link>
        <div className="stack">
          <strong>
            {callTypeLabel(b.callType)} call with {b.requesterName}
          </strong>
          <span className="small" style={{ color: '#a5a5b0' }} aria-live="polite">
            {phase === 'LIVE' && <span className="live-dot" style={{ display: 'inline-block', marginRight: 6 }} />}
            {status}
          </span>
        </div>
      </header>
      <div className="call-stage">
        <div className="call-tile">
          <Avatar name={b.requesterName} size={96} />
          <span className="call-tile-name">{phase === 'LIVE' ? b.requesterName : `${b.requesterName} · not joined yet`}</span>
        </div>
        <div className="call-tile">
          <Avatar name={me} src={user.avatarUrl} size={96} />
          <span className="call-tile-name">
            You {!mic && '· muted'} {!cam && b.callType === 'VIDEO' && '· camera off'}
          </span>
        </div>
      </div>
      <div className="call-bar">
        <button className={`btn ${mic ? 'btn-on-dark' : 'btn-white'}`} onClick={() => setMic((m) => !m)} aria-pressed={!mic}>
          <Icon name="mic" /> {mic ? 'Mute' : 'Unmute'}
        </button>
        {b.callType === 'VIDEO' && (
          <button className={`btn ${cam ? 'btn-on-dark' : 'btn-white'}`} onClick={() => setCam((c) => !c)} aria-pressed={!cam}>
            <Icon name="video" /> {cam ? 'Stop video' : 'Start video'}
          </button>
        )}
        <Link to="/dashboard/bookings" className="btn btn-danger">
          <Icon name="phone" /> Leave
        </Link>
      </div>
    </div>
  );
}
