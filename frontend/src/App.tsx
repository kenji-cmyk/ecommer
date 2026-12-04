import { lazy, Suspense, useEffect } from "react";
import { AuthProvider, useAuth } from './auth/AuthProvider';
import LoginPage from './pages/LoginPage';
import { AccountControls } from './components/AccountControls';

const RunwayPage = lazy(() => import("./pages/RunwayPage"));
const InventoryPage = lazy(() => import("./pages/InventoryPage"));
const isAdmin =
  location.pathname === "/admin" || location.pathname.startsWith("/admin/");

function ProtectedApp() {
  const { user, loading, error, retry } = useAuth();
  useEffect(() => {
    const authPage = location.pathname === '/login';
    document.documentElement.lang = 'en';
    document.title = authPage ? 'Sign in · Runway' : isAdmin ? 'Inventory overview · Runway' : 'Try the Look — Runway';
  }, [user]);
  if ((isAdmin || location.pathname === '/login') && (loading || error)) return (
    <main className="auth-screen"><section className="auth-card" role="status">
      <p>{loading ? 'Checking your session…' : error}</p>
      {error && <button className="auth-primary" onClick={retry}>Try again</button>}
    </section></main>
  );
  if ((isAdmin || location.pathname === '/login') && !user) return <LoginPage />;
  if (location.pathname === '/login' && user) return (
    <main className="auth-screen"><section className="auth-card">
      <h1>You are signed in</h1>
      <a className="auth-primary" href={user.role === 'Admin' ? '/admin/' : '/'}>Continue</a>
      <AccountControls />
    </section></main>
  );
  if (isAdmin && user?.role !== 'Admin') return (
    <main className="auth-screen"><section className="auth-card">
      <p className="auth-kicker">403 · ACCESS DENIED</p>
      <h1>Admin access required</h1>
      <p className="auth-description">Your account does not have permission to view inventory.</p>
      <a className="auth-primary" href="/">Back to Runway</a>
      <AccountControls />
    </section></main>
  );
  return (
    <Suspense fallback={<p role="status">Loading…</p>}>
      {isAdmin ? <InventoryPage /> : <RunwayPage />}
    </Suspense>
  );
}

export default function App() {
  return <AuthProvider><ProtectedApp /></AuthProvider>;
}
