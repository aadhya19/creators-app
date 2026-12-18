import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { User } from '../../api/types';
import { ErrorText, Icon, Logo, Spinner } from '../../components/ui';
import { homeFor, useSetUser } from '../../hooks/auth';
import { useToast } from '../../components/Toasts';
import { PASSWORD_HINT, passwordProblem } from '../../lib/validation';

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const setUser = useSetUser();
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const { user } = await api<{ user: User }>('/auth/password/reset', { body: { token, password } });
      setUser(user);
      toast('Password updated. You’re logged in.');
      navigate(homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="center-page">
      <form className="card auth-card" style={{ padding: 28 }} onSubmit={submit} noValidate>
        <div className="auth-head">
          <Logo size={52} />
          <h1 className="auth-title">Set a new password</h1>
          <p className="muted">Choose a password you haven’t used before.</p>
        </div>
        {!token ? (
          <>
            <ErrorText>This reset link is missing its token. Request a new one.</ErrorText>
            <Link to="/login" className="btn btn-primary btn-block">
              Back to Log In
            </Link>
          </>
        ) : (
          <>
            <div className="field">
              <label className="label" htmlFor="new-password">
                New password
              </label>
              <div className="password-wrap">
                <input
                  id="new-password"
                  className={`input ${error ? 'has-error' : ''}`}
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  autoComplete="new-password"
                  autoFocus
                />
                <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                  <Icon name={show ? 'eye-off' : 'eye'} />
                </button>
              </div>
              {error ? <ErrorText>{error}</ErrorText> : <p className="hint">{PASSWORD_HINT}</p>}
            </div>
            <button className="btn btn-primary btn-block" disabled={busy || !password}>
              {busy ? <Spinner /> : 'Update password'}
            </button>
            <Link to="/login" className="btn btn-ghost btn-block">
              Back to Log In
            </Link>
          </>
        )}
      </form>
    </div>
  );
}
