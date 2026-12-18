import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { Website } from '../../api/types';
import { Avatar, Icon, Spinner } from '../../components/ui';
import { useToast } from '../../components/Toasts';
import { useUser } from '../../hooks/auth';

export const THEMES = [
  { value: '#5B3DF5', label: 'Purple' },
  { value: '#111111', label: 'Charcoal' },
  { value: '#E8572A', label: 'Orange' },
  { value: '#D93F3F', label: 'Red' },
];

export const FONTS = [
  { value: 'sans', label: 'Sans', className: 'font-sans' },
  { value: 'serif', label: 'Serif', className: 'font-serif' },
  { value: 'dm-sans', label: 'DM Sans', className: 'font-dm-sans' },
  { value: 'mono', label: 'Courier', className: 'font-mono' },
];

export const fontClass = (font: string) => FONTS.find((f) => f.value === font)?.className ?? 'font-sans';

export function WebsiteStep() {
  const user = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['website'], queryFn: () => api<{ website: Website }>('/profile/website') });
  const [themeColor, setThemeColor] = useState(THEMES[0]!.value);
  const [font, setFont] = useState('sans');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) {
      setThemeColor(data.website.themeColor);
      setFont(data.website.font);
    }
  }, [data]);

  const save = async (publish: boolean) => {
    setBusy(true);
    try {
      await api('/profile/website', { method: 'PUT', body: { themeColor, font, publish } });
      toast(publish ? 'Your website is live.' : 'Saved.');
      navigate('/dashboard/bookings');
    } catch (err) {
      toast(errorMessage(err), { kind: 'error' });
      setBusy(false);
    }
  };

  const name = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();

  return (
    <div className="onboarding-bg">
      <div className="stack gap-24" style={{ width: '100%', maxWidth: 1200 }}>
        <div className="stack gap-4" style={{ textAlign: 'center' }}>
          <h1 className="page-title">Here’s your website</h1>
          <p className="muted">Preview and customize the look — you can always change this later</p>
        </div>
        <div className="website-layout">
          <div className="browser-frame">
            <div className="browser-bar">
              <i />
              <i />
              <i />
              <span className="browser-url">creators.app/{user.username}</span>
            </div>
            <SitePreview name={name} username={user.username ?? ''} avatarUrl={user.avatarUrl} themeColor={themeColor} font={font} />
          </div>

          <aside className="card panel">
            <h2 className="panel-title">Make it yours</h2>
            <div className="stack gap-8">
              <span className="label">Color</span>
              <div className="swatches" role="group" aria-label="Theme color">
                {THEMES.map((t) => (
                  <button key={t.value} className="swatch" aria-pressed={themeColor === t.value} onClick={() => setThemeColor(t.value)}>
                    <span style={{ background: t.value }} />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="stack gap-8">
              <span className="label">Font</span>
              <div className="stack gap-8" role="group" aria-label="Font">
                {FONTS.map((f) => (
                  <button key={f.value} className={`font-option ${f.className}`} aria-pressed={font === f.value} onClick={() => setFont(f.value)}>
                    <strong style={{ fontSize: 18, width: 28 }}>Aa</strong>
                    {f.label}
                    {font === f.value && (
                      <span style={{ marginLeft: 'auto', display: 'flex' }}>
                        <Icon name="check" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
            <hr className="divider" />
            <button className="btn btn-primary btn-block" onClick={() => save(true)} disabled={busy}>
              {busy ? <Spinner /> : 'Complete Building the Website'}
            </button>
            <button className="btn btn-ghost btn-block" onClick={() => save(false)} disabled={busy}>
              Skip to Dashboard
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}

export function SitePreview({
  name,
  username,
  avatarUrl,
  themeColor,
  font,
}: {
  name: string;
  username: string;
  avatarUrl: string | null;
  themeColor: string;
  font: string;
}) {
  return (
    <div className={fontClass(font)} style={{ padding: '40px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, minHeight: 460 }}>
      <div style={{ height: 96, width: '100%', borderRadius: 14, background: themeColor, opacity: 0.12 }} />
      <div style={{ marginTop: -64 }}>
        <Avatar name={name || username} src={avatarUrl} size={88} />
      </div>
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ fontSize: 24 }}>{name || username}</h2>
        <p className="muted">@{username}</p>
      </div>
      <p className="muted" style={{ maxWidth: 380, textAlign: 'center' }}>
        Creator · Book a 1:1 call to chat, get advice, or just say hi.
      </p>
      <div className="stack gap-8" style={{ width: '100%', maxWidth: 380 }}>
        {[
          { icon: 'video', label: 'Video call', meta: '30 min', price: '₹1,500' },
          { icon: 'phone', label: 'Voice call', meta: '15 min', price: '₹800' },
        ].map((o) => (
          <div key={o.label} className="offer" style={{ cursor: 'default' }}>
            <span className="detail-icon" style={{ color: themeColor }}>
              <Icon name={o.icon} />
            </span>
            <span className="stack">
              <strong>{o.label}</strong>
              <span className="small muted">{o.meta}</span>
            </span>
            <strong style={{ marginLeft: 'auto' }}>{o.price}</strong>
          </div>
        ))}
        <span className="btn btn-block" style={{ background: themeColor, color: '#fff' }}>
          Book a call
        </span>
      </div>
    </div>
  );
}
