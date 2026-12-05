import { useAuth } from '../auth/AuthProvider';
import { AccountControls } from './AccountControls';
import '../styles/header.css';

interface Props {
  count?: number;
  onOpenBag?: () => void;
  bagOpen?: boolean;
  activePage?: 'runway' | 'wallet' | 'inventory' | 'payments';
}
export function SiteHeader({ count = 0, onOpenBag, bagOpen = false, activePage = 'runway' }: Props) {
  const { user } = useAuth();
  const admin = activePage === 'inventory' || activePage === 'payments';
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
      <nav aria-label={admin ? 'Admin navigation' : 'Main navigation'}>
        <a aria-current={activePage === 'runway' ? 'page' : undefined} href="/">
          Runway
        </a>
        {admin ? <>
          <a aria-current={activePage === 'inventory' ? 'page' : undefined} href="/admin/inventory">Inventory</a>
          <a aria-current={activePage === 'payments' ? 'page' : undefined} href="/admin/payments">Payment requests</a>
        </> : <>
          <a aria-current={activePage === 'wallet' ? 'page' : undefined} href="/wallet">Wallet</a>
          {onOpenBag && <button
            type="button"
            aria-label={`Open cart, ${count} items`}
            aria-haspopup="dialog"
            aria-controls="bag-dialog"
            aria-expanded={bagOpen}
            id="open-bag"
            onClick={onOpenBag}
          >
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
          <span>Cart</span>
          <span className="cart-count" data-cart-count="">{count}</span>
          </button>}
          {user?.role === 'Admin' && <a href="/admin/inventory">Admin</a>}
        </>}
      </nav>
      <AccountControls />
    </header>
  );
}
