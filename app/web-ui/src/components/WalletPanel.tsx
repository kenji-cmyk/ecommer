import { useEffect, useRef, useState } from 'react';
import { activityPath } from '../api/activityPath';
import { fetchProductImages } from '../api/catalog';
import { shop, submitShopRequest, type Activity, type WalletEntry } from '../api/shop';
import { useAuth } from '../auth/AuthProvider';
import { OrderCard, RequestCard, amountLabel, kindLabel, statusLabel, type ShopAction } from './OrderCard';
import '../styles/shop.css';

type Tab = 'orders' | 'topups' | 'ledger' | 'pending' | 'history';
interface Confirmation { action: 'refund' | 'cancel' | 'approve' | 'reject' | 'complete'; row: Activity }

export function WalletPanel({ admin = false, orderID }: { admin?: boolean; orderID?: string }) {
  const { user } = useAuth();
  const [revision, refresh] = useState(0);
  const [balance, setBalance] = useState(0);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [ledger, setLedger] = useState<WalletEntry[]>([]);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>(() => {
    const requested = new URLSearchParams(location.search).get('tab');
    if (admin) return requested === 'orders' ? 'orders' : 'pending';
    return requested === 'topups' || requested === 'ledger' ? requested : 'orders';
  });
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [reason, setReason] = useState('');
  const [images, setImages] = useState<Map<string, string>>(new Map());
  const lock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onOrdered = () => refresh(value => value + 1);
    window.addEventListener('runway:order-placed', onOrdered);
    return () => window.removeEventListener('runway:order-placed', onOrdered);
  }, []);

  useEffect(() => {
    if (!orderID) return;
    const controller = new AbortController();
    fetchProductImages(controller.signal).then(setImages).catch(() => {});
    return () => controller.abort();
  }, [orderID]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setLoadError('');
    Promise.all([
      shop<Activity[]>(activityPath(admin ? undefined : user.id, orderID), undefined, controller.signal),
      admin || orderID ? Promise.resolve(0) : shop<number>('balance()', undefined, controller.signal),
      admin || orderID ? Promise.resolve([]) : shop<WalletEntry[]>('Ledger?$orderby=createdAt%20desc', undefined, controller.signal),
    ]).then(([rows, cents, entries]) => { setActivity(rows); setBalance(Number(cents)); setLedger(entries); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [admin, user, revision, orderID]);

  useEffect(() => {
    if (confirmation && !dialog.current?.open) dialog.current?.showModal();
    else if (!confirmation) dialog.current?.close();
  }, [confirmation]);

  async function perform(action: () => Promise<void>) {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setMessage('');
    try { await action(); return true; }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Request failed.'); return false; }
    finally { lock.current = false; setBusy(false); refresh(value => value + 1); }
  }

  function onAction(action: ShopAction, row: Activity) {
    setMessage('');
    if (action === 'payDeposit' || action === 'payFull' || action === 'payBalance') {
      perform(async () => {
        await submitShopRequest(user!.id, 'requestPayment', { orderID: row.ID, mode: action === 'payDeposit' ? 'deposit' : action === 'payFull' ? 'full' : 'balance' });
        setMessage('Payment requested. Your wallet will be charged after admin approval.');
      });
    } else { setReason(''); setConfirmation({ action, row }); }
  }

  async function confirm() {
    if (!confirmation) return;
    const { action, row } = confirmation;
    const success = await perform(async () => {
      if (action === 'refund') {
        await submitShopRequest(user!.id, 'requestRefund', { orderID: row.ID, reason });
        setMessage('Refund requested. The paid amount will return to the wallet after admin approval.');
      } else if (action === 'cancel') {
        await shop('cancelOrder', { ID: row.ID }); setMessage('Order cancelled. Reserved stock has been released.');
      } else {
        await shop('processActivity', { ID: row.ID, decision: action });
        setMessage(action === 'reject' ? 'Request rejected.' : action === 'complete' ? 'Order completed.' : 'Request approved. Wallet and order balances have been updated.');
      }
    });
    if (success) setConfirmation(null);
  }

  const rows = activity ?? [];
  const pending = rows.filter(row => row.kind !== 'order' && row.status === 'pending');
  const visible = orderID ? rows.filter(row => row.kind === 'order' && row.ID.toLowerCase() === orderID.toLowerCase()) : tab === 'orders' ? rows.filter(row => row.kind === 'order')
    : tab === 'topups' ? rows.filter(row => row.kind === 'deposit')
    : tab === 'pending' ? pending : rows.filter(row => row.kind !== 'order' && row.status !== 'pending');
  const tabs: { id: Tab; label: string }[] = admin
    ? [{ id: 'pending', label: `Pending requests (${pending.length})` }, { id: 'orders', label: 'Orders' }, { id: 'history', label: 'Request history' }]
    : [{ id: 'orders', label: 'Orders' }, { id: 'topups', label: 'Wallet top-ups' }, { id: 'ledger', label: 'Transactions' }];
  const selected = confirmation?.row;
  const confirmTitle = !confirmation ? '' : confirmation.action === 'refund' ? 'Request a refund' : confirmation.action === 'cancel' ? 'Cancel order'
    : confirmation.action === 'complete' ? 'Complete order' : confirmation.action === 'reject' ? `Reject ${selected?.kind === 'order' ? 'order' : 'request'}` : `Approve ${selected ? kindLabel(selected.kind).toLowerCase() : 'request'}`;

  return <section className="shop-panel">
    {!admin && !orderID && <>
      <div className="wallet-balance"><h2>Available balance</h2><strong>{activity ? amountLabel(balance) : '…'}</strong><p>Orders are charged at checkout. Refunds require admin approval.</p></div>
      <form onSubmit={event => { event.preventDefault(); perform(async () => {
        await submitShopRequest(user!.id, 'deposit', { cents: Math.round(Number(amount) * 100) });
        setAmount(''); setTab('topups'); setMessage('Wallet top-up submitted for approval.');
      }); }}>
        <label>Top-up amount (USD) <input required type="number" min=".01" max="1000000" step=".01" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <button disabled={busy}>Request top-up</button>
      </form>
    </>}
    {!orderID && <><div className="shop-heading"><h3>{admin ? 'Customer requests & orders' : 'Account activity'}</h3>
      <button disabled={busy} onClick={() => refresh(value => value + 1)}>Refresh</button></div>
    <div className="shop-tabs" role="tablist" aria-label="Activity categories">{tabs.map(item => <button key={item.id} id={`tab-${item.id}`}
      role="tab" aria-selected={tab === item.id} aria-controls="activity-panel" tabIndex={tab === item.id ? 0 : -1}
      onKeyDown={event => {
        const index = tabs.findIndex(candidate => candidate.id === item.id);
        const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
          : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
        if (next >= 0) { event.preventDefault(); setTab(tabs[next].id); document.getElementById(`tab-${tabs[next].id}`)?.focus(); }
      }} onClick={() => setTab(item.id)}>{item.label}</button>)}</div></>}
    {message && !confirmation && <p className="shop-message" role="status">{message}</p>}
    {loadError && <p className="shop-error" role="alert">{loadError} {orderID && <button onClick={() => refresh(value => value + 1)}>Try again</button>}</p>}
    <div id="activity-panel" role={orderID ? undefined : 'tabpanel'} aria-labelledby={orderID ? undefined : `tab-${tab}`}>
      {activity === null ? !loadError && <p>Loading activity…</p> : tab === 'ledger' ? (
        !ledger.length ? <p>No wallet transactions yet.</p> : ledger.map(entry => <article className="ledger-entry order-summary" key={entry.ID}>
          <a className="order-summary-link" href={'/wallet/transactions/' + entry.ID}>
            <span><strong>{entry.kind === 'opening' ? 'Opening balance' : entry.kind === 'deposit' ? 'Wallet top-up' : entry.kind === 'payment' ? 'Order payment' : 'Refund'}</strong>
              <span className="order-summary-meta">{new Date(entry.createdAt).toLocaleDateString()}</span></span>
            <span className="order-summary-end"><strong className={Number(entry.amount) > 0 ? 'ledger-credit' : ''}>{Number(entry.amount) > 0 ? '+' : ''}{amountLabel(entry.amount)}</strong><span className="order-summary-view">View details →</span></span>
          </a>
        </article>)
      ) : !visible.length ? <p>{orderID ? 'Order not found.' : `No ${tab === 'pending' ? 'pending requests' : tab === 'orders' ? 'orders' : tab === 'topups' ? 'wallet top-ups' : 'processed requests'} yet.`}</p>
        : visible.map(row => row.kind === 'order'
          ? <OrderCard key={row.ID} row={row} images={images} requests={rows.filter(request => request.orderID === row.ID)} admin={admin} busy={busy} onAction={onAction} detailed={Boolean(orderID)} />
          : !admin && tab === 'topups' ? <article className="order-summary" key={row.ID}>
            <a className="order-summary-link" href={'/wallet/topups/' + row.ID}>
              <span><strong>Wallet top-up #{row.ID.slice(0, 8)}</strong><span className="order-summary-meta">{new Date(row.createdAt).toLocaleDateString()}</span></span>
              <span className="order-summary-end"><strong>{amountLabel(row.amount)}</strong><span className={`status-badge status-${row.status}`}>{statusLabel(row.status)}</span><span className="order-summary-view">View details →</span></span>
            </a>
          </article> : <RequestCard key={row.ID} row={row} admin={admin} busy={busy} onAction={onAction} />)}
    </div>
    <dialog className="shop-confirm-dialog" ref={dialog} aria-labelledby="shop-confirm-title"
      onCancel={event => { event.preventDefault(); if (!busy) setConfirmation(null); }} onClose={() => setConfirmation(null)}>
      {confirmation && selected && <form onSubmit={event => { event.preventDefault(); confirm(); }}>
        <h2 id="shop-confirm-title">{confirmTitle}</h2>
        <p>#{selected.ID.slice(0, 8)}{admin && <> · {selected.owner}</>}</p>
        {confirmation.action === 'refund' ? <>
          <p>{amountLabel(Number(selected.paidAmount) - Number(selected.refundedAmount))} will return to the wallet after approval. The order will close and reserved stock will return to inventory.</p>
          <label>Refund reason<textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} /></label>
        </> : confirmation.action === 'complete' ? <p>Confirm that the order has been fulfilled. Completed orders cannot be refunded.</p>
          : confirmation.action === 'cancel' || (confirmation.action === 'reject' && selected.kind === 'order')
          ? <p>The order will close, reserved stock will return to inventory, and any amount charged at checkout will return to the wallet.</p>
          : confirmation.action === 'reject' ? <p>This request will be rejected. Any amount charged at checkout will return to the wallet.</p>
          : <p>{selected.kind === 'payment' ? 'The payment will be approved.' : `${amountLabel(selected.amount)} will be credited to ${selected.owner}'s wallet.`}
            {selected.kind === 'refund' && ' The order will close and reserved stock will return to inventory.'}</p>}
        {message && <p className="shop-error" role="alert">{message}</p>}
        <div className="activity-actions"><button className="shop-primary" disabled={busy || (confirmation.action === 'refund' && !reason.trim())}>{busy ? 'Processing…' : 'Confirm'}</button>
          <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Go back</button></div>
      </form>}
    </dialog>
  </section>;
}
