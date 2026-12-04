import { useState, type FormEvent } from 'react';
import { login } from '../api/session';

export default function LoginPage() {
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
      const user = await login(username.trim(), password);
      if (!user) throw new Error('Unable to sign in. Please try again.');
      const adminPath = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
      window.location.replace(adminPath || user.role === 'Admin' ? '/admin/' : '/');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
      setBusy(false);
    }
  }
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="login-title">
        <a className="auth-brand" href="/">RUNWAY</a>
        <p className="auth-kicker">TRY THE LOOK</p>
        <h1 id="login-title">Sign in</h1>
        <p className="auth-description">Sign in to explore the looks and save your favorite pieces.</p>
        <form onSubmit={submit}>
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username" required maxLength={80}
            value={username} onChange={event => setUsername(event.target.value)} disabled={busy} />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024}
            value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  );
}
