import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import type { SessionUser } from '../api/session';

interface Props {
  idPrefix?: string;
  onSuccess?: (user: SessionUser) => void;
}

export function SignInForm({ idPrefix = '', onSuccess }: Props) {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const user = await signIn(username.trim(), password);
      onSuccess?.(user);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <label htmlFor={idPrefix + 'username'}>Username</label>
      <input id={idPrefix + 'username'} name="username" autoComplete="username" required maxLength={80}
        value={username} onChange={event => setUsername(event.target.value)} disabled={busy} />
      <label htmlFor={idPrefix + 'password'}>Password</label>
      <input id={idPrefix + 'password'} name="password" type="password" autoComplete="current-password" required maxLength={1024}
        value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}
