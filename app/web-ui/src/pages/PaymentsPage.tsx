import { WalletPanel } from '../components/WalletPanel';
import '../styles/shop.css';

export default function PaymentsPage() {
  return <main className="account-page">
      <div className="account-page-heading">
        <h1>Payment requests</h1>
        <p>Approve wallet top-ups, collect 50% deposits and remaining payments, and review refunds.</p>
      </div>
      <WalletPanel admin />
  </main>;
}
