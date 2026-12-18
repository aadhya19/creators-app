import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, errorMessage } from '../../api/client';
import type { User } from '../../api/types';
import { DevNote, ErrorText, Icon, Logo, Spinner } from '../../components/ui';
import { useToast } from '../../components/Toasts';
import { EMAIL_RE, PASSWORD_HINT, passwordProblem } from '../../lib/validation';

type Step = 'email' | 'phone' | 'password' | 'create' | 'otp' | 'forgot' | 'inbox';

/**
 * The sign-in / sign-up modal (Figma 3a–3e). One component owns the steps so the
 * email or phone number carries between them.
 */
export function AuthFlow({ onAuthed }: { onAuthed: (user: User) => void }) {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  switch (step) {
    case 'email':
      return (
        <EmailStep
          email={email}
          setEmail={setEmail}
          onNext={(exists) => setStep(exists ? 'password' : 'create')}
          onUsePhone={() => setStep('phone')}
        />
      );
    case 'phone':
      return (
        <PhoneStep
          phone={phone}
          setPhone={setPhone}
          onSent={(code) => {
            setDevCode(code);
            setStep('otp');
          }}
          onUseEmail={() => setStep('email')}
        />
      );
    case 'otp':
      return <OtpStep phone={phone} devCode={devCode} setDevCode={setDevCode} onBack={() => setStep('phone')} onAuthed={onAuthed} />;
    case 'password':
      return <PasswordStep email={email} onChangeEmail={() => setStep('email')} onForgot={() => setStep('forgot')} onAuthed={onAuthed} />;
    case 'create':
      return <CreateStep email={email} onChangeEmail={() => setStep('email')} onAuthed={onAuthed} />;
    case 'forgot':
      return (
        <ForgotStep
          email={email}
          setEmail={setEmail}
          onSent={(url) => {
            setDevResetUrl(url);
            setStep('inbox');
          }}
          onBack={() => setStep('password')}
        />
      );
    case 'inbox':
      return <InboxStep email={email} devResetUrl={devResetUrl} setDevResetUrl={setDevResetUrl} onBack={() => setStep('password')} />;
  }
}

function Head({ title, subtitle, icon }: { title: string; subtitle?: ReactNode; icon?: string }) {
  return (
    <div className="auth-head">
      {icon ? (
        <span className="logo-mark" style={{ width: 52, height: 52, borderRadius: 14 }}>
          <Icon name={icon} size={24} />
        </span>
      ) : (
        <Logo size={52} />
      )}
      <h2 className="auth-title" id="auth-title">
        {title}
      </h2>
      {subtitle && <p className="muted">{subtitle}</p>}
    </div>
  );
}

function EmailChip({ email, onChange }: { email: string; onChange: () => void }) {
  return (
    <div className="email-chip">
      <span>{email}</span>
      <button type="button" className="link-btn small" onClick={onChange}>
        Change
      </button>
    </div>
  );
}

function SubmitButton({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="submit" className="btn btn-primary btn-block" disabled={busy || disabled} aria-busy={busy}>
      {busy ? <Spinner label="Working" /> : children}
    </button>
  );
}

function PasswordInput({
  value,
  onChange,
  invalid,
  describedBy,
  autoComplete,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  describedBy?: string;
  autoComplete: string;
  label: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label className="label" htmlFor="password">
        {label}
      </label>
      <div className="password-wrap">
        <input
          id="password"
          className={`input ${invalid ? 'has-error' : ''}`}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          autoFocus
        />
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          <Icon name={show ? 'eye-off' : 'eye'} />
        </button>
      </div>
    </div>
  );
}

function SocialButtons() {
  const toast = useToast();
  const notConfigured = (provider: string) =>
    toast(`${provider} sign-in needs OAuth keys, which this demo doesn’t include. Use email or mobile.`, { kind: 'info', durationMs: 5000 });
  return (
    <div className="stack gap-8">
      <button type="button" className="btn btn-secondary btn-block" onClick={() => notConfigured('Google')}>
        <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Continue with Google
      </button>
      <button type="button" className="btn btn-secondary btn-block" onClick={() => notConfigured('Apple')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1zM13.9 4.9c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" />
        </svg>
        Continue with Apple
      </button>
    </div>
  );
}

function EmailStep({
  email,
  setEmail,
  onNext,
  onUsePhone,
}: {
  email: string;
  setEmail: (v: string) => void;
  onNext: (exists: boolean) => void;
  onUsePhone: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) return setError('Please enter a valid email address.');
    setBusy(true);
    setError('');
    try {
      const { exists } = await api<{ exists: boolean }>('/auth/email/check', { body: { email: value } });
      setEmail(value.toLowerCase());
      onNext(exists);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <Head title="Welcome to Creators.app" subtitle="Log in or sign up to continue" />
      <div className="field">
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          className={`input ${error ? 'has-error' : ''}`}
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError('');
          }}
          autoComplete="email"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'email-error' : undefined}
          autoFocus
        />
        <ErrorText id="email-error">{error}</ErrorText>
      </div>
      <SubmitButton busy={busy} disabled={!email.trim()}>
        Continue
      </SubmitButton>
      <button type="button" className="btn btn-ghost btn-block" onClick={onUsePhone}>
        <Icon name="phone" /> Use Mobile Number
      </button>
      <div className="or-divider">or</div>
      <SocialButtons />
      <p className="hint" style={{ textAlign: 'center' }}>
        By continuing, you agree to our Terms and Privacy Policy.
      </p>
    </form>
  );
}

function PasswordStep({
  email,
  onChangeEmail,
  onForgot,
  onAuthed,
}: {
  email: string;
  onChangeEmail: () => void;
  onForgot: () => void;
  onAuthed: (u: User) => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setError('Enter your password.');
    setBusy(true);
    setError('');
    try {
      const { user } = await api<{ user: User }>('/auth/email/login', { body: { email, password } });
      onAuthed(user);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <Head title="Enter your password" subtitle="Welcome back! Log in to your account." />
      <EmailChip email={email} onChange={onChangeEmail} />
      <PasswordInput
        label="Password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          if (error) setError('');
        }}
        invalid={Boolean(error)}
        describedBy={error ? 'password-error' : undefined}
        autoComplete="current-password"
      />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <ErrorText id="password-error">{error}</ErrorText>
        <button type="button" className="link-btn small" style={{ marginLeft: 'auto' }} onClick={onForgot}>
          Forgot password?
        </button>
      </div>
      <SubmitButton busy={busy} disabled={!password}>
        Log in
      </SubmitButton>
    </form>
  );
}

function CreateStep({ email, onChangeEmail, onAuthed }: { email: string; onChangeEmail: () => void; onAuthed: (u: User) => void }) {
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const problem = passwordProblem(password);
  const error = serverError || (touched && password ? problem : null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem) return;
    setBusy(true);
    setServerError('');
    try {
      const { user } = await api<{ user: User }>('/auth/email/register', { body: { email, password } });
      onAuthed(user);
    } catch (err) {
      setServerError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <Head title="Create a password" subtitle="You’re new here. Set a password to create your account." />
      <EmailChip email={email} onChange={onChangeEmail} />
      <PasswordInput
        label="Password"
        value={password}
        onChange={(v) => {
          setPassword(v);
          setServerError('');
        }}
        invalid={Boolean(error)}
        describedBy="password-hint"
        autoComplete="new-password"
      />
      {error ? (
        <ErrorText id="password-hint">{error}</ErrorText>
      ) : (
        <p className="hint" id="password-hint">
          {PASSWORD_HINT}
        </p>
      )}
      <SubmitButton busy={busy} disabled={!password}>
        Create account
      </SubmitButton>
    </form>
  );
}

function PhoneStep({
  phone,
  setPhone,
  onSent,
  onUseEmail,
}: {
  phone: string;
  setPhone: (v: string) => void;
  onSent: (devCode: string | null) => void;
  onUseEmail: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const digits = phone.replace(/\D/g, '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (digits.length < 10) return setError('Please enter a valid mobile number.');
    setBusy(true);
    setError('');
    try {
      const full = phone.trim().startsWith('+') ? phone.trim() : `+91${digits}`;
      const res = await api<{ devCode?: string }>('/auth/phone/send-code', { body: { phone: full } });
      setPhone(full);
      onSent(res.devCode ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <Head title="Welcome to Creators.app" subtitle="We’ll text you a code to log in or sign up" />
      <div className="field">
        <label className="label" htmlFor="phone">
          Mobile number
        </label>
        <div className="row gap-8">
          <span className="input" style={{ width: 64, display: 'grid', placeItems: 'center', background: 'var(--surface-2)' }}>
            +91
          </span>
          <input
            id="phone"
            className={`input ${error ? 'has-error' : ''}`}
            type="tel"
            inputMode="tel"
            placeholder="98765 43210"
            value={phone.replace(/^\+91/, '')}
            onChange={(e) => {
              setPhone(e.target.value);
              if (error) setError('');
            }}
            autoComplete="tel-national"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'phone-error' : undefined}
            autoFocus
          />
        </div>
        <ErrorText id="phone-error">{error}</ErrorText>
      </div>
      <SubmitButton busy={busy} disabled={!digits}>
        Send Code
      </SubmitButton>
      <button type="button" className="btn btn-ghost btn-block" onClick={onUseEmail}>
        <Icon name="mail" /> Use Email
      </button>
    </form>
  );
}

const RESEND_SECONDS = 30;

function OtpStep({
  phone,
  devCode,
  setDevCode,
  onBack,
  onAuthed,
}: {
  phone: string;
  devCode: string | null;
  setDevCode: (c: string | null) => void;
  onBack: () => void;
  onAuthed: (u: User) => void;
}) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(RESEND_SECONDS);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const toast = useToast();
  const code = digits.join('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  const verify = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError('');
    try {
      const { user } = await api<{ user: User }>('/auth/phone/verify', { body: { phone, code: value } });
      onAuthed(user);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const setAt = (index: number, raw: string) => {
    const incoming = raw.replace(/\D/g, '');
    if (!incoming) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }
    // Typing or pasting several digits fills forward from this box.
    const next = [...digits];
    let i = index;
    for (const ch of incoming) {
      if (i > 5) break;
      next[i++] = ch;
    }
    setDigits(next);
    setError('');
    inputs.current[Math.min(i, 5)]?.focus();
    const joined = next.join('');
    if (joined.length === 6) void verify(joined);
  };

  const resend = async () => {
    try {
      const res = await api<{ devCode?: string }>('/auth/phone/send-code', { body: { phone } });
      setDevCode(res.devCode ?? null);
      setDigits(Array(6).fill(''));
      setResendIn(RESEND_SECONDS);
      setError('');
      inputs.current[0]?.focus();
      toast('A new code is on its way.');
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
    }
  };

  return (
    <form
      className="auth-card"
      onSubmit={(e) => {
        e.preventDefault();
        void verify(code);
      }}
      noValidate
    >
      <Head
        title="Enter verification code"
        icon="message"
        subtitle={
          <>
            We sent a 6-digit code to <strong style={{ color: 'var(--text)' }}>{phone}</strong>{' '}
            <button type="button" className="link-btn small" onClick={onBack}>
              Edit
            </button>
          </>
        }
      />
      <div className="otp-row" role="group" aria-label="Verification code">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              inputs.current[i] = el;
            }}
            className={`input ${error ? 'has-error' : ''}`}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={6}
            value={d}
            aria-label={`Digit ${i + 1}`}
            autoFocus={i === 0}
            onChange={(e) => setAt(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !digits[i] && i > 0) inputs.current[i - 1]?.focus();
              if (e.key === 'ArrowLeft' && i > 0) inputs.current[i - 1]?.focus();
              if (e.key === 'ArrowRight' && i < 5) inputs.current[i + 1]?.focus();
            }}
            onFocus={(e) => e.target.select()}
          />
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy} disabled={code.length !== 6}>
        Verify
      </SubmitButton>
      <p className="hint" style={{ textAlign: 'center' }}>
        {resendIn > 0 ? (
          <>Didn’t get it? Resend in 00:{String(resendIn).padStart(2, '0')}</>
        ) : (
          <>
            Didn’t get it?{' '}
            <button type="button" className="link-btn small" onClick={resend}>
              Resend code
            </button>
          </>
        )}
      </p>
      {devCode && <DevNote>no SMS provider, so your code is {devCode}</DevNote>}
    </form>
  );
}

function ForgotStep({
  email,
  setEmail,
  onSent,
  onBack,
}: {
  email: string;
  setEmail: (v: string) => void;
  onSent: (devResetUrl: string | null) => void;
  onBack: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email address.');
    setBusy(true);
    try {
      const res = await api<{ devResetUrl?: string }>('/auth/password/forgot', { body: { email: email.trim() } });
      onSent(res.devResetUrl ?? null);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <Head title="Reset your password" icon="mail" subtitle="Enter your email and we’ll send you a link to reset your password." />
      <div className="field">
        <label className="label" htmlFor="reset-email">
          Email
        </label>
        <input
          id="reset-email"
          className={`input ${error ? 'has-error' : ''}`}
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError('');
          }}
          autoComplete="email"
          autoFocus
        />
        <ErrorText>{error}</ErrorText>
      </div>
      <SubmitButton busy={busy} disabled={!email.trim()}>
        Send Reset Link
      </SubmitButton>
      <button type="button" className="btn btn-ghost btn-block" onClick={onBack}>
        <Icon name="arrow-left" /> Back to Log In
      </button>
    </form>
  );
}

function InboxStep({
  email,
  devResetUrl,
  setDevResetUrl,
  onBack,
}: {
  email: string;
  devResetUrl: string | null;
  setDevResetUrl: (u: string | null) => void;
  onBack: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const resend = async () => {
    setBusy(true);
    try {
      const res = await api<{ devResetUrl?: string }>('/auth/password/forgot', { body: { email } });
      setDevResetUrl(res.devResetUrl ?? null);
      toast('We sent another link.');
    } catch (err) {
      toast(errorMessage(err), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-card">
      <Head
        title="Check your inbox"
        icon="mail"
        subtitle={
          <>
            If an account exists for <strong style={{ color: 'var(--text)' }}>{email}</strong>, we’ve sent a link to reset your password. It
            expires in 1 hour.
          </>
        }
      />
      <button type="button" className="btn btn-primary btn-block" onClick={onBack}>
        Back to Log In
      </button>
      <p className="hint" style={{ textAlign: 'center' }}>
        Didn’t get it?{' '}
        <button type="button" className="link-btn small" onClick={resend} disabled={busy}>
          Resend link
        </button>
      </p>
      {devResetUrl && (
        <DevNote>
          no email provider, so here’s your link: <a href={devResetUrl}>{devResetUrl}</a>
        </DevNote>
      )}
    </div>
  );
}
