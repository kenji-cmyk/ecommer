import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';

export function AccountControls() {
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setBusy(true);
    setError('');
    try { await logout(); }
    catch { setError('Unable to sign out. Please try again.'); setBusy(false); }
  }
  return (
    <div className="auth-account">
      <button type="button" onClick={signOut} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</button>
      {error && <span className="auth-error" role="alert">{error}</span>}
    </div>
  );
}
