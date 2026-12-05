import { SignInForm } from '../components/SignInForm';
import { navigate } from '../lib/navigation';

export default function LoginPage({ admin }: { admin: boolean }) {
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="login-title">
        <a className="auth-brand" href="/">RUNWAY</a>
        <p className="auth-kicker">{admin ? 'ADMIN WORKSPACE' : 'RUNWAY ACCOUNT'}</p>
        <h1 id="login-title">{admin ? 'Admin sign in' : 'Sign in'}</h1>
        <p className="auth-description">{admin ? 'Sign in to manage inventory and payment requests.' : 'Access your wallet, orders and shopping cart.'}</p>
        <SignInForm onSuccess={user => {
          const adminPath = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
          const walletPath = ['/wallet', '/checkout'].includes(location.pathname.replace(/\/$/, '')) || location.pathname.startsWith('/wallet/') || location.pathname.startsWith('/orders/');
          if (!adminPath && !walletPath) navigate(user.role === 'Admin' ? '/admin/' : '/', true);
        }} />
        <a className="auth-browse" href="/">Continue browsing</a>
      </section>
    </main>
  );
}
