import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, Logo, Modal } from '../../components/ui';
import { AuthFlow } from './AuthFlow';
import { homeFor, useSetUser } from '../../hooks/auth';
import type { User } from '../../api/types';

export function Landing({ openAuth = false }: { openAuth?: boolean }) {
  const [authOpen, setAuthOpen] = useState(openAuth);
  const navigate = useNavigate();
  const setUser = useSetUser();

  const onAuthed = (user: User) => {
    setUser(user);
    navigate(homeFor(user), { replace: true });
  };

  return (
    <div className="landing">
      <nav className="landing-nav">
        <span className="logo">
          <Logo /> Creators.app
        </span>
        <div className="row gap-8">
          <button className="btn btn-ghost" onClick={() => setAuthOpen(true)}>
            Log in
          </button>
          <button className="btn btn-primary" onClick={() => setAuthOpen(true)}>
            Get started
          </button>
        </div>
      </nav>
      <main className="landing-hero">
        <span className="chip">For creators</span>
        <h1>Get paid for your time, and let brands come to you</h1>
        <p className="muted" style={{ maxWidth: 560, fontSize: 16 }}>
          One link for paid video and voice calls with fans, brand collaborations, and a website that looks like you.
        </p>
        <button className="btn btn-primary" style={{ minHeight: 48, padding: '0 24px' }} onClick={() => setAuthOpen(true)}>
          Claim your link <Icon name="chevron-right" />
        </button>
        <div className="landing-art" aria-hidden="true">
          <div className="stack gap-8" style={{ alignItems: 'center' }}>
            <Icon name="calendar" size={32} />
            <span>creators.app/you</span>
          </div>
        </div>
      </main>
      {authOpen && (
        <Modal onClose={() => setAuthOpen(false)} size="sm" labelledBy="auth-title">
          <AuthFlow onAuthed={onAuthed} />
        </Modal>
      )}
    </div>
  );
}
