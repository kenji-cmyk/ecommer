import { SiteHeader } from '../components/SiteHeader';
import { WalletPanel } from '../components/WalletPanel';
import '../styles/shop.css';

export default function PaymentsPage() {
  return <>
    <SiteHeader activePage="payments" />
    <main className="account-page">
      <div className="account-page-heading">
        <p className="account-kicker">PAYMENT MANAGEMENT</p>
        <h1>Payment requests</h1>
        <p>Review customer deposits, collect order payments and process refunds.</p>
      </div>
      <WalletPanel admin />
    </main>
  </>;
}
