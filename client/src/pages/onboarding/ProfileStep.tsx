import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, errorMessage } from '../../api/client';
import type { User } from '../../api/types';
import { Avatar, ErrorText, Icon, Logo, Spinner } from '../../components/ui';
import { useSetUser, useUser } from '../../hooks/auth';
import { useDebounced } from '../../hooks/useNow';
import { useToast } from '../../components/Toasts';
import { slugify, usernameProblem } from '../../lib/validation';
import { CropModal } from './CropModal';

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

interface Availability {
  available: boolean;
  problem: string | null;
  suggestions: string[];
}

export function ProfileStep() {
  const user = useUser();
  const setUser = useSetUser();
  const navigate = useNavigate();
  const toast = useToast();

  const [firstName, setFirstName] = useState(user.firstName ?? '');
  const [lastName, setLastName] = useState(user.lastName ?? '');
  const [username, setUsername] = useState(user.username ?? '');
  const [usernameEdited, setUsernameEdited] = useState(Boolean(user.username));
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Suggest a username from the name until the creator types their own.
  useEffect(() => {
    if (!usernameEdited) setUsername(slugify(firstName));
  }, [firstName, usernameEdited]);

  const debounced = useDebounced(username);
  const localProblem = username ? usernameProblem(username) : null;
  const check = useQuery({
    queryKey: ['username', debounced, firstName, lastName],
    queryFn: () =>
      api<Availability>(
        `/profile/username-availability?${new URLSearchParams({ username: debounced, firstName, lastName })}`,
      ),
    enabled: Boolean(debounced) && !usernameProblem(debounced),
    staleTime: 5_000,
  });
  const checking = username !== debounced || check.isFetching;
  const status = check.data && debounced === username ? check.data : null;
  const usernameError = localProblem ?? (status && !status.available ? status.problem ?? 'This username is already taken.' : null);

  const complete = firstName.trim() && username && !localProblem && status?.available;

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) return toast('Use a PNG, JPG or WebP image.', { kind: 'error' });
    if (file.size > MAX_BYTES) return toast('That file is too large. The limit is 5 MB.', { kind: 'error' });
    setCropFile(file);
  };

  const uploadAvatar = async (blob: Blob) => {
    const form = new FormData();
    form.append('avatar', blob, 'avatar.jpg');
    try {
      const { user: updated } = await api<{ user: User }>('/profile/avatar', { method: 'POST', body: form });
      setUser(updated);
      setCropFile(null);
      toast('Photo updated.');
    } catch (err) {
      toast(errorMessage(err), { kind: 'error' });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!complete) return;
    setBusy(true);
    setSubmitError('');
    try {
      const { user: updated } = await api<{ user: User }>('/profile', { method: 'PUT', body: { firstName, lastName, username } });
      setUser(updated);
      navigate('/onboarding/website');
    } catch (err) {
      setSubmitError(err instanceof ApiError && err.code === 'USERNAME_TAKEN' ? '' : errorMessage(err));
      void check.refetch();
      setBusy(false);
    }
  };

  const displayName = `${firstName} ${lastName}`.trim() || user.email || 'You';

  return (
    <div className="onboarding-bg">
      <form className="card auth-card" style={{ padding: 28, maxWidth: 440 }} onSubmit={submit} noValidate>
        <div className="auth-head">
          <h1 className="auth-title">Complete your profile</h1>
          <p className="muted">This is how fans will see you</p>
        </div>

        <div className="avatar-upload">
          <Avatar name={displayName} src={user.avatarUrl} size={96} />
          <button type="button" className="avatar-upload-btn" onClick={() => fileInput.current?.click()} aria-label="Upload a profile photo">
            <Icon name="camera" size={14} />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED.join(',')}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        <div className="row gap-12">
          <div className="field" style={{ flex: 1 }}>
            <label className="label" htmlFor="first-name">
              First Name
            </label>
            <input id="first-name" className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" autoFocus />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label className="label" htmlFor="last-name">
              Last Name
            </label>
            <input id="last-name" className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" />
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="username">
            Username
          </label>
          <div className="password-wrap">
            <input
              id="username"
              className={`input ${usernameError ? 'has-error' : ''}`}
              value={username}
              onChange={(e) => {
                setUsernameEdited(true);
                setUsername(e.target.value.toLowerCase().replace(/\s/g, ''));
              }}
              autoComplete="username"
              spellCheck={false}
              aria-invalid={Boolean(usernameError)}
              aria-describedby="username-status"
            />
            <span style={{ position: 'absolute', right: 12, top: 12, display: 'flex' }} aria-hidden="true">
              {username && !localProblem && (checking ? <Spinner /> : status?.available ? <span style={{ color: 'var(--success)', display: 'flex' }}><Icon name="check" /></span> : null)}
            </span>
          </div>
          <div id="username-status" aria-live="polite">
            {usernameError ? (
              <ErrorText>{usernameError}</ErrorText>
            ) : (
              <p className="hint">
                creators.app/<strong style={{ color: 'var(--text)' }}>{username || 'yourname'}</strong>
                {status?.available && !checking && <span style={{ color: 'var(--success)' }}> · Available</span>}
              </p>
            )}
          </div>
          {status && !status.available && status.suggestions.length > 0 && !checking && (
            <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
              <span className="hint">Try:</span>
              {status.suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="reason-chip"
                  style={{ minHeight: 28, fontSize: 12 }}
                  onClick={() => {
                    setUsernameEdited(true);
                    setUsername(s);
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <ErrorText>{submitError}</ErrorText>
        <button type="submit" className={`btn btn-block ${complete ? 'btn-accent' : 'btn-primary'}`} disabled={!complete || busy}>
          {busy ? <Spinner /> : 'Continue'}
        </button>
        <p className="hint row gap-4" style={{ justifyContent: 'center' }}>
          <Logo size={16} /> Step 1 of 2
        </p>
      </form>
      {cropFile && <CropModal file={cropFile} onCancel={() => setCropFile(null)} onSave={uploadAvatar} />}
    </div>
  );
}
