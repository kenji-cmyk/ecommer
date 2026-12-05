import { useAuth } from '../auth/AuthProvider';
import { AccountControls } from './AccountControls';
import '../styles/header.css';

interface Props {
  count?: number;
  onOpenBag?: () => void;
  activePage?: 'runway' | 'inventory';
}
export function SiteHeader({ count = 0, onOpenBag, activePage = 'runway' }: Props) {
  const { user } = useAuth();
  return (
    <header className="site-header shopify-section-group-header-group">
      <a aria-label="Runway home" className="brand" href="/">
        <img
          alt="Nike"
          height="24"
          src="https://reel-ref-try-the-look.vercel.app/assets/nike-logo.svg"
          width="68"
        />
      </a>
      <nav aria-label="Main navigation">
        <a aria-current={activePage === 'runway' ? 'page' : undefined} href="/">
          Runway
        </a>
        {user?.role === 'Admin' && (
          <a aria-current={activePage === 'inventory' ? 'page' : undefined} href="/admin/">
            Inventory
          </a>
        )}
      </nav>
      <AccountControls />
      {onOpenBag && (
        <button aria-label="Open cart and wallet" title="Cart and wallet" id="open-bag" onClick={onOpenBag}>
          <span>Wallet</span>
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
      )}
    </header>
  );
}
