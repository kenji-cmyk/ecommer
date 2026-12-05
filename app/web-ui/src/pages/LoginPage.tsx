import { SignInForm } from '../components/SignInForm';

export default function LoginPage() {
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="login-title">
        <a className="auth-brand" href="/">RUNWAY</a>
        <p className="auth-kicker">TRY THE LOOK</p>
        <h1 id="login-title">Sign in</h1>
        <p className="auth-description">Sign in to save your favorite pieces or access your account.</p>
        <SignInForm onSuccess={user => {
          const adminPath = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
          const walletPath = location.pathname.replace(/\/$/, '') === '/wallet';
          window.location.replace(adminPath || walletPath ? location.pathname : user.role === 'Admin' ? '/admin/' : '/');
        }} />
        <a className="auth-browse" href="/">Continue browsing</a>
      </section>
    </main>
  );
}
