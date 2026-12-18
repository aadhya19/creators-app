import { Link } from 'react-router-dom';
import { Icon } from '../../../components/ui';

/** First-run state before availability is set up (Figma C0). */
export function BookingsIntro() {
  return (
    <div className="stack gap-24">
      <h1 className="page-title">Bookings</h1>
      <section className="intro-hero">
        <div className="stack gap-16">
          <span className="eyebrow">Paid 1:1 calls</span>
          <h2>Get paid for your time, and let brands come to you</h2>
          <p>Fans book video or voice calls in your open hours and pay upfront. You accept the ones you want.</p>
          <div className="row gap-12" style={{ flexWrap: 'wrap' }}>
            <Link to="/dashboard/bookings/availability" className="btn btn-white">
              Set up bookings <Icon name="chevron-right" />
            </Link>
          </div>
          <p className="small">Takes about 3 minutes. Nothing goes live until you share your link.</p>
        </div>
        <div className="intro-preview" aria-hidden="true">
          <div className="row gap-8">
            <span className="avatar" style={{ width: 32, height: 32 }}>
              P
            </span>
            <div className="stack">
              <strong className="small">Priya Sharma</strong>
              <span className="small muted">Video · 30 min</span>
            </div>
            <strong className="small" style={{ marginLeft: 'auto' }}>
              ₹1,500
            </strong>
          </div>
          <span className="slot-note">
            <Icon name="calendar" size={12} /> Thu, 4:00 – 4:30 PM
          </span>
          <div className="row gap-8">
            <span className="btn btn-secondary btn-sm" style={{ flex: 1 }}>
              Decline
            </span>
            <span className="btn btn-primary btn-sm" style={{ flex: 1 }}>
              Accept
            </span>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="row" style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
          <span className="section-label">Get started · 2 steps + 1 optional</span>
        </div>
        <div className="steps">
          <div className="step">
            <span className="step-num">1</span>
            <strong>Set your hours & prices</strong>
            <p className="small muted">Choose when fans can book and what a video or voice call costs.</p>
            <Link to="/dashboard/bookings/availability" className="btn btn-primary btn-sm">
              Set hours
            </Link>
          </div>
          <div className="step">
            <span className="step-num">2</span>
            <strong>Share your link</strong>
            <p className="small muted">Add your booking link to your bio. Requests show up here for you to accept.</p>
          </div>
          <div className="step">
            <span className="step-num">
              <Icon name="bot" size={12} />
            </span>
            <strong>
              Let AI take brand calls <span className="chip">Optional</span>
            </strong>
            <p className="small muted">Your AI agent answers brand enquiries and books them into your hours.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
