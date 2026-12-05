import { lazy, Suspense, useEffect, useState } from "react";
import { AuthProvider, useAuth } from './auth/AuthProvider';
import LoginPage from './pages/LoginPage';
import { AccountControls } from './components/AccountControls';
import AdminLayout from './components/AdminLayout';
import InventoryPage from './pages/InventoryPage';
import PaymentsPage from './pages/PaymentsPage';
import WalletPage from './pages/WalletPage';
import OrderDetailsPage from './pages/OrderDetailsPage';
import CheckoutPage from './pages/CheckoutPage';
import WalletActivityPage from './pages/WalletActivityPage';
import StorefrontLayout from './components/StorefrontLayout';
import { handleNavigation } from './lib/navigation';

const RunwayPage = lazy(() => import("./pages/RunwayPage"));

function ProtectedApp() {
  const { user, loading, error, retry } = useAuth();
  const [locationKey, setLocationKey] = useState(window.location.pathname + window.location.search);
  const pathname = locationKey.split('?')[0];
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  const orderMatch = pathname.match(/^\/(admin\/)?orders\/([0-9a-f-]{36})\/?$/i);
  const walletDetail = pathname.match(/^\/wallet\/(topups|transactions)\/([0-9a-f-]{36})\/?$/i);
  const isPayments = pathname.replace(/\/$/, '') === '/admin/payments' || Boolean(orderMatch?.[1]);
  const isWallet = pathname.replace(/\/$/, '') === '/wallet' || Boolean(orderMatch && !orderMatch[1]) || Boolean(walletDetail);
  const isCheckout = pathname.replace(/\/$/, '') === '/checkout';
  const requiresAuth = isAdmin || isWallet || isCheckout || pathname === '/login';
  useEffect(() => {
    const onLocationChange = () => setLocationKey(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onLocationChange);
    document.addEventListener('click', handleNavigation);
    return () => {
      window.removeEventListener('popstate', onLocationChange);
      document.removeEventListener('click', handleNavigation);
    };
  }, []);
  useEffect(() => {
    const authPage = pathname === '/login';
    document.documentElement.lang = 'en';
    document.title = authPage ? 'Sign in · Runway' : isCheckout ? 'Payment · Runway' : walletDetail ? 'Activity details · Runway' : orderMatch ? 'Order details · Runway' : isPayments ? 'Payment requests · Runway' : isAdmin ? 'Inventory overview · Runway' : isWallet ? 'Wallet · Runway' : 'Try the Look — Runway';
  }, [pathname]);
  if (requiresAuth && (loading || error)) return (
    <main className="auth-screen"><section className="auth-card" role="status">
      <p>{loading ? 'Checking your session…' : error}</p>
      {error && <button className="auth-primary" onClick={retry}>Try again</button>}
    </section></main>
  );
  if (requiresAuth && !user) return <LoginPage admin={isAdmin} />;
  if (pathname === '/login' && user) return (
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
    <>
      {isAdmin ? (<AdminLayout activePage={isPayments ? 'payments' : 'inventory'}>
        {orderMatch ? <OrderDetailsPage key={orderMatch[2]} admin orderID={orderMatch[2]} /> : isPayments ? <PaymentsPage /> : <InventoryPage />}
      </AdminLayout>) : (
        <StorefrontLayout activePage={isWallet ? 'wallet' : 'runway'}>
          {isCheckout ? <CheckoutPage key={locationKey} /> : walletDetail ? <WalletActivityPage key={locationKey} kind={walletDetail[1] as 'topups' | 'transactions'} id={walletDetail[2]} /> : orderMatch ? <OrderDetailsPage key={orderMatch[2]} orderID={orderMatch[2]} /> : isWallet ? <WalletPage /> : <Suspense fallback={<main role="status">Loading runway…</main>}><RunwayPage /></Suspense>}
        </StorefrontLayout>
      )}
    </>
  );
}

export default function App() {
  return <AuthProvider><ProtectedApp /></AuthProvider>;
}
