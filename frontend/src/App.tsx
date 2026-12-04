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
    const authPage = !user || location.pathname === '/login';
    document.documentElement.lang = authPage || isAdmin ? 'vi' : 'en';
    document.title = authPage ? 'Đăng nhập · Runway' : isAdmin ? 'Tổng quan kho · Runway' : 'Try the Look — Runway';
  }, [user]);
  if (loading || error) return (
    <main className="auth-screen"><section className="auth-card" role="status">
      <p>{loading ? 'Đang kiểm tra đăng nhập…' : error}</p>
      {error && <button className="auth-primary" onClick={retry}>Thử lại</button>}
    </section></main>
  );
  if (!user) return <LoginPage />;
  if (location.pathname === '/login') return (
    <main className="auth-screen"><section className="auth-card">
      <h1>Đã đăng nhập</h1>
      <a className="auth-primary" href={user.role === 'Admin' ? '/admin/' : '/'}>Tiếp tục</a>
      <AccountControls />
    </section></main>
  );
  if (isAdmin && user.role !== 'Admin') return (
    <main className="auth-screen"><section className="auth-card">
      <p className="auth-kicker">403 · KHÔNG CÓ QUYỀN TRUY CẬP</p>
      <h1>Khu vực quản trị</h1>
      <p className="auth-description">Tài khoản của bạn không có quyền xem trang quản lý kho.</p>
      <a className="auth-primary" href="/">Về Runway</a>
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
