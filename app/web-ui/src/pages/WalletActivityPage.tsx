import { useEffect, useState } from 'react';
import { shop, type Activity, type WalletEntry } from '../api/shop';
import { amountLabel, statusLabel } from '../components/OrderCard';
import '../styles/shop.css';

export default function WalletActivityPage({ kind, id }: { kind: 'topups' | 'transactions'; id: string }) {
  const [record, setRecord] = useState<Activity | WalletEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const topup = kind === 'topups';
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const query = topup ? `Activity?$filter=ID%20eq%20${id}%20and%20kind%20eq%20'deposit'` : `Ledger?$filter=ID%20eq%20${id}`;
    shop<(Activity | WalletEntry)[]>(query, undefined, controller.signal)
      .then(rows => setRecord(rows[0] ?? null))
      .catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load details.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, topup, attempt]);

  const request = topup ? record as Activity | null : null;
  const entry = !topup ? record as WalletEntry | null : null;
  const label = entry?.kind === 'opening' ? 'Opening balance' : entry?.kind === 'deposit' ? 'Wallet top-up' : entry?.kind === 'payment' ? 'Order payment' : 'Refund';
  return <main className="account-page customer-wallet">
    <a className="order-back" href={topup ? '/wallet?tab=topups' : '/wallet?tab=ledger'}>← Back to {topup ? 'wallet top-ups' : 'transactions'}</a>
    <div className="account-page-heading"><h1>{topup ? 'Top-up details' : 'Transaction details'}</h1></div>
    <section className="shop-panel wallet-activity-details">
      {loading ? <p role="status">Loading details…</p> : error ? <p role="alert">{error} <button onClick={() => setAttempt(value => value + 1)}>Try again</button></p> : !record ? <p>Record not found.</p> : <>
        <div className="activity-title"><h2>{topup ? 'Wallet top-up' : label}</h2>{request && <span className={`status-badge status-${request.status}`}>{statusLabel(request.status)}</span>}</div>
        <dl className="wallet-details-list">
          <div><dt>Amount</dt><dd>{entry && Number(entry.amount) > 0 ? '+' : ''}{amountLabel(record.amount)}</dd></div>
          <div><dt>Date</dt><dd>{new Date(record.createdAt).toLocaleString()}</dd></div>
          <div><dt>{topup ? 'Request' : 'Transaction'} ID</dt><dd>#{record.ID.slice(0, 8)}</dd></div>
          {entry && <div><dt>Balance after</dt><dd>{amountLabel(entry.balanceAfter)}</dd></div>}
          {entry?.activityID && <div><dt>Request ID</dt><dd>#{entry.activityID.slice(0, 8)}</dd></div>}
          {request?.processedBy && <div><dt>Processed by</dt><dd>{request.processedBy}</dd></div>}
          {request?.processedAt && <div><dt>Processed at</dt><dd>{new Date(request.processedAt).toLocaleString()}</dd></div>}
        </dl>
      </>}
    </section>
  </main>;
}
