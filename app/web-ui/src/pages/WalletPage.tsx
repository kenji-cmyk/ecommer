import { WalletPanel } from '../components/WalletPanel';
import '../styles/shop.css';

export default function WalletPage() {
  return <main className="account-page customer-wallet">
    <div className="account-page-heading">
      <p className="account-kicker">YOUR ACCOUNT</p>
      <h1>Wallet &amp; orders</h1>
      <p>Top up your wallet, pay a 50% order deposit or the full amount, and manage refunds.</p>
    </div>
    <WalletPanel />
  </main>;
}
