import { WalletPanel } from '../components/WalletPanel';
import '../styles/shop.css';

export default function OrderDetailsPage({ orderID, admin = false }: { orderID: string; admin?: boolean }) {
  return <main className="account-page order-details-page">
    <a className="order-back" href={admin ? '/admin/payments?tab=orders' : '/wallet'}>← Back to orders</a>
    <div className="account-page-heading">
      <h1>Order details</h1>
    </div>
    <WalletPanel admin={admin} orderID={orderID} />
  </main>;
}
