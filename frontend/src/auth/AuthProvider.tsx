import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { readSession, logout as endSession, type SessionUser } from '../api/session';
import '../styles/auth.css';

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  error: string;
  retry: () => void;
  logout: () => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    readSession(controller.signal)
      .then(setUser)
      .catch(() => {
        if (!controller.signal.aborted) setError('Unable to connect to the server. Please try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    const unauthorized = () => setUser(null);
    window.addEventListener('runway:unauthorized', unauthorized);
    return () => {
      controller.abort();
      window.removeEventListener('runway:unauthorized', unauthorized);
    };
  }, [attempt]);
  const logout = async () => {
    await endSession();
    window.location.replace('/login');
  };
  return (
    <AuthContext.Provider value={{ user, loading, error, retry: () => setAttempt(value => value + 1), logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('AuthProvider is required.');
  return auth;
}
