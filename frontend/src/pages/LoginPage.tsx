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
      if (!user) throw new Error('Không thể đăng nhập.');
      const adminPath = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
      window.location.replace(adminPath || user.role === 'Admin' ? '/admin/' : '/');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không thể đăng nhập.');
      setBusy(false);
    }
  }
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="login-title">
        <a className="auth-brand" href="/">RUNWAY</a>
        <p className="auth-kicker">TRY THE LOOK</p>
        <h1 id="login-title">Đăng nhập</h1>
        <p className="auth-description">Đăng nhập để khám phá các Look và sử dụng tài khoản của bạn.</p>
        <form onSubmit={submit}>
          <label htmlFor="username">Tên đăng nhập</label>
          <input id="username" name="username" autoComplete="username" required maxLength={80}
            value={username} onChange={event => setUsername(event.target.value)} disabled={busy} />
          <label htmlFor="password">Mật khẩu</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024}
            value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-primary" type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        </form>
      </section>
    </main>
  );
}
