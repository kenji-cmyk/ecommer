import { lazy, Suspense, useEffect } from "react";
import { AuthProvider, useAuth } from './auth/AuthProvider';
import LoginPage from './pages/LoginPage';
import { AccountControls } from './components/AccountControls';

const AdminLayout = lazy(() => import('./components/AdminLayout'));
const RunwayPage = lazy(() => import("./pages/RunwayPage"));
const InventoryPage = lazy(() => import("./pages/InventoryPage"));
const PaymentsPage = lazy(() => import('./pages/PaymentsPage'));
const WalletPage = lazy(() => import('./pages/WalletPage'));
const StorefrontLayout = lazy(() => import('./components/StorefrontLayout'));
const isAdmin =
  location.pathname === "/admin" || location.pathname.startsWith("/admin/");
const isPayments = location.pathname.replace(/\/$/, '') === '/admin/payments';
const isWallet = location.pathname.replace(/\/$/, '') === '/wallet';
const requiresAuth = isAdmin || isWallet || location.pathname === '/login';

function ProtectedApp() {
  const { user, loading, error, retry } = useAuth();
  useEffect(() => {
    const authPage = location.pathname === '/login';
    document.documentElement.lang = 'en';
    document.title = authPage ? 'Sign in · Runway' : isPayments ? 'Payment requests · Runway' : isAdmin ? 'Inventory overview · Runway' : isWallet ? 'Wallet · Runway' : 'Try the Look — Runway';
  }, [user]);
  if (requiresAuth && (loading || error)) return (
    <main className="auth-screen"><section className="auth-card" role="status">
      <p>{loading ? 'Checking your session…' : error}</p>
      {error && <button className="auth-primary" onClick={retry}>Try again</button>}
    </section></main>
  );
  if (requiresAuth && !user) return <LoginPage admin={isAdmin} />;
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
      <p className="auth-description">Your account does not have permission to access admin pages.</p>
      <a className="auth-primary" href="/">Back to Runway</a>
      <AccountControls />
    </section></main>
  );
  return (
    <Suspense fallback={<p role="status">Loading…</p>}>
      {isAdmin ? (<AdminLayout activePage={isPayments ? 'payments' : 'inventory'}>
        {isPayments ? <PaymentsPage /> : <InventoryPage />}
      </AdminLayout>) : (
        <StorefrontLayout activePage={isWallet ? 'wallet' : 'runway'}>
          {isWallet ? <WalletPage /> : <RunwayPage />}
        </StorefrontLayout>
      )}
    </Suspense>
  );
}

export default function App() {
  return <AuthProvider><ProtectedApp /></AuthProvider>;
}
