import { useEffect, useRef, useState } from 'react';
import { activityPath } from '../api/activityPath';
import { shop, submitShopRequest, type Activity } from '../api/shop';
import { money } from '../api/catalog';
import { useAuth } from '../auth/AuthProvider';
import '../styles/shop.css';

interface Props {
  admin?: boolean;
}

export function WalletPanel({ admin = false }: Props) {
  const { user } = useAuth();
  const [revision, refresh] = useState(0);
  const [balance, setBalance] = useState(0);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const lock = useRef(false);

  useEffect(() => {
    const onOrdered = () => refresh(value => value + 1);
    window.addEventListener('runway:order-placed', onOrdered);
    return () => window.removeEventListener('runway:order-placed', onOrdered);
  }, []);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setLoadError('');
    Promise.all([
      shop<Activity[]>(activityPath(admin ? undefined : user.id), undefined, controller.signal),
      admin ? Promise.resolve(0) : shop<number>('balance()', undefined, controller.signal),
    ]).then(([rows, cents]) => { setActivity(rows); setBalance(Number(cents)); })
      .catch(e => { if (!controller.signal.aborted) setLoadError(e.message); });
    return () => controller.abort();
  }, [admin, user, revision]);

  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Request failed.'); }
    finally { lock.current = false; setBusy(false); refresh(n => n + 1); }
  }

  return <section className="shop-panel">
    {!admin && <>
      <div className="wallet-balance"><h2>Available balance</h2><strong>{activity ? money.format(balance / 100) : '…'}</strong></div>
      <form onSubmit={event => { event.preventDefault(); perform(async () => {
        await submitShopRequest(user!.id, 'deposit', { cents: Math.round(Number(amount) * 100) });
        setAmount(''); setMessage('Deposit submitted for approval.');
      }); }}>
        <label>Deposit amount (USD) <input required type="number" min=".01" max="1000000" step=".01" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <button disabled={busy}>Request deposit</button>
      </form>
    </>}
    <div className="shop-heading"><h3>{admin ? 'Customer requests' : 'Orders & deposits'}</h3>
      <button disabled={busy} onClick={() => refresh(n => n + 1)}>Refresh</button></div>
    {message && <p role="status">{message}</p>}
    {loadError && <p className="shop-error" role="alert">{loadError}</p>}
    {activity === null ? !loadError && <p>Loading activity…</p> : !activity.length ? <p>No orders or deposits yet.</p> :
      activity.map(row => <article key={row.ID}>
        <strong>{row.kind === 'order' ? 'Order' : 'Deposit'} · {money.format(Number(row.amount) / 100)}</strong>
        <div>{admin && row.owner + ' · '}{new Date(row.createdAt).toLocaleString()} · {row.status}</div>
        {row.items.map(i => <div key={i.variantID}>{i.name} · {i.size} × {i.quantity}</div>)}
        {admin && (row.status === 'pending' ? ['approve', 'reject'] : row.status === 'paid' ? ['refund'] : []).map(decision =>
          <button key={decision} disabled={busy} onClick={() => perform(async () => {
            await shop('processActivity', { ID: row.ID, decision }); setMessage('Request updated.');
          })}>{decision === 'approve' ? (row.kind === 'order' ? 'Collect payment' : 'Credit deposit') : decision === 'refund' ? 'Refund order' : 'Reject'}</button>)}
      </article>)}
  </section>;
}
