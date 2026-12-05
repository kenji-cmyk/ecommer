import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { navigate } from '../lib/navigation';

export function AccountControls() {
  const { user, loading, requestSignIn, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setBusy(true);
    setError('');
    try { await logout(); }
    catch { setError('Unable to sign out. Please try again.'); setBusy(false); }
  }
  async function signIn() {
    setBusy(true);
    setError('');
    try {
      const account = await requestSignIn();
      if (account?.role === 'Admin') navigate('/admin/');
    }
    catch { setError('Unable to sign in. Please try again.'); }
    finally { setBusy(false); }
  }
  return (
    <div className="auth-account">
      {user ? (
        <button type="button" onClick={signOut} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</button>
      ) : (
        <button type="button" onClick={signIn} disabled={busy || loading}>Sign in</button>
      )}
      {error && <span className="auth-error" role="alert">{error}</span>}
    </div>
  );
}
