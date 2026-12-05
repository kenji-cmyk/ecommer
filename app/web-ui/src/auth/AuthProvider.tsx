import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { readSession, login as startSession, logout as endSession, type SessionUser } from '../api/session';
import { SignInDialog } from '../components/SignInDialog';
import { navigate } from '../lib/navigation';
import '../styles/auth.css';

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  error: string;
  retry: () => void;
  signIn: (username: string, password: string) => Promise<SessionUser>;
  requestSignIn: () => Promise<SessionUser | null>;
  logout: () => Promise<void>;
}
interface SignInRequest {
  promise: Promise<SessionUser | null>;
  resolve: (user: SessionUser | null) => void;
  reject: (error: unknown) => void;
  controller: AbortController;
}
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [signInOpen, setSignInOpen] = useState(false);
  const pendingSignIn = useRef<SignInRequest | null>(null);
  const sessionVersion = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const version = ++sessionVersion.current;
    setLoading(true);
    setError('');
    readSession(controller.signal)
      .then(account => { if (version === sessionVersion.current) setUser(account); })
      .catch(() => {
        if (!controller.signal.aborted && version === sessionVersion.current) setError('Unable to connect to the server. Please try again.');
      })
      .finally(() => { if (!controller.signal.aborted && version === sessionVersion.current) setLoading(false); });
    const unauthorized = () => {
      ++sessionVersion.current;
      setUser(null);
      setLoading(false);
      pendingSignIn.current?.resolve(null);
      pendingSignIn.current?.controller.abort();
      pendingSignIn.current = null;
      setSignInOpen(false);
    };
    window.addEventListener('runway:unauthorized', unauthorized);
    return () => {
      controller.abort();
      window.removeEventListener('runway:unauthorized', unauthorized);
    };
  }, [attempt]);

  // Resume protected actions after React has committed the new account and bag.
  useEffect(() => {
    if (user && pendingSignIn.current) {
      const request = pendingSignIn.current;
      pendingSignIn.current = null;
      setSignInOpen(false);
      request.resolve(user);
    }
  }, [user]);

  const cancelSignIn = useCallback(() => {
    ++sessionVersion.current;
    pendingSignIn.current?.resolve(null);
    pendingSignIn.current?.controller.abort();
    pendingSignIn.current = null;
    setSignInOpen(false);
    setLoading(false);
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const account = await startSession(username, password);
    if (!account) throw new Error('Unable to sign in. Please try again.');
    ++sessionVersion.current;
    setUser(account);
    setLoading(false);
    setError('');
    return account;
  }, []);

  const requestSignIn = useCallback(() => {
    if (pendingSignIn.current) return pendingSignIn.current.promise;
    const version = ++sessionVersion.current;
    const controller = new AbortController();
    let resolve!: SignInRequest['resolve'];
    let reject!: SignInRequest['reject'];
    const promise = new Promise<SessionUser | null>((yes, no) => { resolve = yes; reject = no; });
    pendingSignIn.current = { promise, resolve, reject, controller };
    // Revalidate the cookie so an expired session cannot keep adding locally.
    readSession(controller.signal)
      .then(account => {
        if (version !== sessionVersion.current) return;
        setUser(account);
        setError('');
        setLoading(false);
        if (!account) setSignInOpen(true);
      })
      .catch(error => {
        if (version !== sessionVersion.current) return;
        pendingSignIn.current = null;
        setLoading(false);
        reject(error);
      });
    return promise;
  }, []);

  useEffect(() => () => {
    ++sessionVersion.current;
    pendingSignIn.current?.resolve(null);
    pendingSignIn.current?.controller.abort();
  }, []);

  const logout = async () => {
    await endSession();
    cancelSignIn();
    setUser(null);
    navigate('/', true);
  };
  return (
    <AuthContext.Provider value={{ user, loading, error, retry: () => setAttempt(value => value + 1), signIn, requestSignIn, logout }}>
      {children}
      {signInOpen && <SignInDialog onCancel={cancelSignIn} />}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('AuthProvider is required.');
  return auth;
}
