import { useAuth } from '../auth/AuthProvider';
import { AccountControls } from './AccountControls';

interface Props {
  count: number;
  onOpenBag: () => void;
}
export function SiteHeader({ count, onOpenBag }: Props) {
  const { user } = useAuth();
  return (
    <header className="site-header shopify-section-group-header-group">
      <a aria-label="Runway home" className="brand" href="./">
        <img
          alt="Nike"
          height="24"
          src="https://reel-ref-try-the-look.vercel.app/assets/nike-logo.svg"
          width="68"
        />
      </a>
      <nav aria-label="Main navigation">
        {user?.role === 'Admin' && <a href="/admin/">Quản lý kho</a>}
        <a href="./">{"Home"}</a>
        <a
          href="https://nike-makknzjs.myshopify.com/pages/nike-orbit"
          rel="noopener noreferrer"
          target="_blank"
        >
          {"Nike Orbit"}
        </a>
        <a
          href="https://nike-makknzjs.myshopify.com/pages/scene-rail"
          rel="noopener noreferrer"
          target="_blank"
        >
          {"Hand Rail Pro"}
        </a>
        <a aria-current="page" href="./">
          {"Runway"}
        </a>
      </nav>
      <AccountControls />
      <button aria-label="Open styling bag" id="open-bag" onClick={onOpenBag}>
        <svg
          aria-hidden="true"
          fill="none"
          height="24"
          stroke="currentColor"
          strokeWidth="1.3"
          width="22"
          viewBox="0 0 24 26"
        >
          <path d="M4 8h16l1 16H3L4 8zM8 8V6a4 4 0 0 1 8 0v2" />
        </svg>
        <span data-cart-count="">{count}</span>
      </button>
    </header>
  );
}
