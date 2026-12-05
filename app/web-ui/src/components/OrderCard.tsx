import { money } from '../api/catalog';
import type { Activity } from '../api/shop';

export const amountLabel = (cents: number) => money.format(Number(cents) / 100);
export const statusLabel = (status: string) => ({ pending: 'Awaiting approval', partially_paid: 'Deposit paid', paid: 'Paid', completed: 'Completed',
  credited: 'Credited', rejected: 'Rejected', refunded: 'Refunded', cancelled: 'Cancelled' })[status] || status;
export const kindLabel = (kind: Activity['kind']) => ({ order: 'Order', deposit: 'Wallet top-up', payment: 'Order payment', refund: 'Refund' })[kind];
export type ShopAction = 'payDeposit' | 'payFull' | 'payBalance' | 'refund' | 'cancel' | 'approve' | 'reject' | 'complete';
type OnAction = (action: ShopAction, row: Activity) => void;

export function RequestCard({ row, admin, busy, onAction }: { row: Activity; admin: boolean; busy: boolean; onAction: OnAction }) {
  return <article className="request-card">
    <div className="activity-title"><h4>{kindLabel(row.kind)} · {amountLabel(row.amount)}</h4>
      <span className={`status-badge status-${row.status}`}>{statusLabel(row.status)}</span></div>
    <p className="activity-meta">{admin && <>{row.owner} · </>}{new Date(row.createdAt).toLocaleString()}</p>
    <p className="activity-meta">Request #{row.ID.slice(0, 8)}{row.orderID && <> · Order #{row.orderID.slice(0, 8)}</>}</p>
    {row.reason && <p className="request-reason">{row.reason}</p>}
    {row.processedBy && <p className="activity-meta">Processed by {row.processedBy}{row.processedAt && <> · {new Date(row.processedAt).toLocaleString()}</>}</p>}
    {admin && row.status === 'pending' && <div className="activity-actions">
      <button className="shop-primary" disabled={busy} onClick={() => onAction('approve', row)}>
        {row.kind === 'deposit' ? 'Approve top-up' : row.kind === 'payment' ? 'Collect payment' : 'Approve refund'}</button>
      <button disabled={busy} onClick={() => onAction('reject', row)}>Reject</button>
    </div>}
  </article>;
}

export function OrderCard({ row, requests, images, admin, busy, onAction, detailed = false }: { row: Activity; requests: Activity[]; images: Map<string, string>; admin: boolean; busy: boolean; onAction: OnAction; detailed?: boolean }) {
  const paid = Number(row.paidAmount), refunded = Number(row.refundedAmount), total = Number(row.amount);
  const pending = requests.find(request => request.status === 'pending');
  const closed = ['cancelled', 'rejected', 'refunded', 'completed'].includes(row.status);
  const steps = row.paymentPlan === 'deposit' ? ['Order placed', '50% deposit approved', 'Fully paid'] : ['Order placed', 'Fully paid'];
  if (!detailed) return <article className="order-card order-summary">
    <a className="order-summary-link" href={`${admin ? '/admin/orders/' : '/orders/'}${row.ID}`}>
      <span><strong>Order #{row.ID.slice(0, 8)}</strong>
        <span className="order-summary-meta">{admin && <>{row.owner} · </>}{new Date(row.createdAt).toLocaleDateString()} · {row.items.reduce((count, item) => count + item.quantity, 0)} items</span>
      </span>
      <span className="order-summary-end"><strong>{amountLabel(total)}</strong><span className={`status-badge status-${row.status}`}>{statusLabel(row.status)}</span><span className="order-summary-view">View details →</span></span>
    </a>
  </article>;
  return <article className="order-card">
    <div className="activity-title"><h4>Order #{row.ID.slice(0, 8)}</h4><span className={`status-badge status-${row.status}`}>{statusLabel(row.status)}</span></div>
    <p className="activity-meta">{admin && <>{row.owner} · </>}{new Date(row.createdAt).toLocaleString()} · {row.paymentPlan === 'deposit' ? '50% deposit plan' : 'Full payment plan'}</p>
    <section className="order-details" aria-label="Order items">
      <h3>Items</h3>
      <p className="order-reference">Order ID {row.ID.slice(0, 8)}</p>
      <ul className="order-items">{row.items.map(item => <li key={item.variantID}>
        <span className="order-image">
          {images.get(item.variantID) && <img src={images.get(item.variantID)} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
        </span>
        <div className="order-item-info"><strong>{item.name}</strong><span>Size {item.size} · Quantity {item.quantity}</span>
          <span>{amountLabel(item.unitCents)} each</span></div>
        <strong className="order-line-total">{amountLabel(Number(item.unitCents) * item.quantity)}</strong>
      </li>)}</ul>
      <p className="order-details-note">Item prices are before any bundle discount. The order total includes discounts.</p>
    </section>
    <dl className="order-amounts">
      <div><dt>Total</dt><dd>{amountLabel(total)}</dd></div>
      <div><dt>Paid</dt><dd>{amountLabel(paid)}</dd></div>
      <div><dt>{closed ? 'Remaining' : 'To pay'}</dt><dd>{amountLabel(closed ? 0 : total - paid)}</dd></div>
      {refunded > 0 && <div><dt>Refunded</dt><dd>{amountLabel(refunded)}</dd></div>}
    </dl>
    {!closed && <ol className="order-progress" aria-label="Payment progress">{steps.map((step, index) => {
      const done = index === 0 || (index === steps.length - 1 ? paid === total : paid >= Number(row.depositAmount));
      return <li key={step} className={done ? 'is-complete' : ''}>{step}</li>;
    })}</ol>}
    {pending && <p className="pending-notice">{pending.kind === 'refund' ? 'Refund' : 'Payment'} of {amountLabel(pending.amount)} is awaiting admin approval.
      </p>}
    {!closed && <div className="activity-actions">
      {!admin && !pending && paid === 0 && <>
        <button className="shop-primary" disabled={busy} onClick={() => onAction('payDeposit', row)}>Request 50% deposit</button>
        <button disabled={busy} onClick={() => onAction('payFull', row)}>Request full payment</button>
      </>}
      {!admin && !pending && paid > 0 && paid < total && <button className="shop-primary" disabled={busy} onClick={() => onAction('payBalance', row)}>Pay remaining {amountLabel(total - paid)}</button>}
      {!pending && paid > refunded && <button disabled={busy} onClick={() => onAction('refund', row)}>Request refund {amountLabel(paid - refunded)}</button>}
      {admin && !pending && row.status === 'paid' && <button className="shop-primary" disabled={busy} onClick={() => onAction('complete', row)}>Complete order</button>}
      {paid === 0 && <button disabled={busy} onClick={() => onAction(admin ? 'reject' : 'cancel', row)}>{admin ? 'Reject order' : 'Cancel order'}</button>}
    </div>}
    {requests.length > 0 && <details className="order-requests"><summary>Payment & refund history ({requests.length})</summary>
      {requests.map(request => <RequestCard key={request.ID} row={request} admin={admin} busy={busy} onAction={onAction} />)}
    </details>}
  </article>;
}
