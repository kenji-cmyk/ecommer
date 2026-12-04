import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';

export function AccountControls() {
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setBusy(true);
    setError('');
    try { await logout(); }
    catch { setError('Không thể đăng xuất. Thử lại.'); setBusy(false); }
  }
  return (
    <div className="auth-account">
      <span className="auth-account-name">{user?.name} · {user?.role === 'Admin' ? 'Admin' : 'User'}</span>
      <button type="button" onClick={signOut} disabled={busy}>{busy ? 'Đang thoát…' : 'Đăng xuất'}</button>
      {error && <span className="auth-error" role="alert">{error}</span>}
    </div>
  );
}
