import { Link, useParams } from 'react-router-dom';
import { Icon } from '../../components/ui';
import { NotFound } from '../NotFound';

const SECTIONS: Record<string, { title: string; icon: string; blurb: string }> = {
  messages: { title: 'Messages', icon: 'message', blurb: 'Chat with fans and brands who booked you.' },
  analytics: { title: 'Analytics', icon: 'chart', blurb: 'See who visits your page and which offers convert.' },
  'dm-automation': { title: 'DM Automation', icon: 'bot', blurb: 'Auto-reply to DMs and let your AI agent handle brand enquiries.' },
  scheduling: { title: 'Scheduling Posts', icon: 'send', blurb: 'Plan and schedule posts across your channels.' },
  wallet: { title: 'Wallet & Earnings', icon: 'wallet', blurb: 'Track payouts from calls and collaborations.' },
  learn: { title: 'Learn & Earn', icon: 'book', blurb: 'Guides to grow your audience and income.' },
};

/** Placeholder for sidebar sections outside this assignment's scope. */
export function ComingSoon() {
  const { section = '' } = useParams();
  const s = SECTIONS[section];
  if (!s) return <NotFound />;
  return (
    <div className="stack gap-24">
      <h1 className="page-title">{s.title}</h1>
      <div className="card empty stack gap-12" style={{ alignItems: 'center', padding: 48 }}>
        <span className="detail-icon" style={{ width: 48, height: 48 }}>
          <Icon name={s.icon} size={22} />
        </span>
        <strong>Coming soon</strong>
        <p className="muted">{s.blurb}</p>
        <Link to="/dashboard/bookings" className="btn btn-secondary btn-sm">
          Go to Bookings
        </Link>
      </div>
    </div>
  );
}
