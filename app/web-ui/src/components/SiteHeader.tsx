import { useAuth } from '../auth/AuthProvider';
import { AccountControls } from './AccountControls';
import '../styles/header.css';

interface Props {
  count: number;
  onOpenBag: () => void;
  bagOpen: boolean;
  activePage: 'runway' | 'wallet';
}

export function SiteHeader({ count, onOpenBag, bagOpen, activePage }: Props) {
  const { user } = useAuth();
  return <header className="site-header shopify-section-group-header-group">
    <a className="brand" href="/" aria-label="Runway home">Runway</a>
    <nav aria-label="Shopping navigation">
      <a aria-current={activePage === 'runway' ? 'page' : undefined} href="/">Shop looks</a>
      <a aria-current={activePage === 'wallet' ? 'page' : undefined} href="/wallet">Wallet &amp; orders</a>
      <button id="open-bag" type="button" aria-label={`Open cart, ${count} items`}
        aria-haspopup="dialog" aria-controls="bag-dialog" aria-expanded={bagOpen} onClick={onOpenBag}>
        Cart <span className="cart-count" data-cart-count="">{count}</span>
      </button>
    </nav>
    <div className="store-account">
      {user?.role === 'Admin' && <a href="/admin/">Admin workspace</a>}
      <AccountControls />
    </div>
  </header>;
}
