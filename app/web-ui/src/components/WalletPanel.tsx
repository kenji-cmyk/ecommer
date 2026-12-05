import { useEffect, useRef, useState } from 'react';
import { activityPath } from '../api/activityPath';
import { shop, type Activity, type CartLine } from '../api/shop';
import { money } from '../api/catalog';
import { useAuth } from '../auth/AuthProvider';
import '../styles/shop.css';

interface Props {
  admin?: boolean;
  cart?: CartLine[];
  onOrdered?: () => void;
}

export function WalletPanel({ admin = false, cart = [], onOrdered }: Props) {
  const { user } = useAuth();
  const [revision, refresh] = useState(0);
  const [balance, setBalance] = useState(0);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [quote, setQuote] = useState<{ key: string; cents?: number; error?: string }>();
  const key = JSON.stringify(cart);

  useEffect(() => {
    if (admin || !cart.length) return;
    const controller = new AbortController();
    shop<number>('quote', { items: JSON.parse(key) }, controller.signal)
      .then(cents => setQuote({ key, cents: Number(cents) }))
      .catch(e => { if (!controller.signal.aborted) setQuote({ key, error: e.message }); });
    return () => controller.abort();
  }, [key, cart.length, revision, admin]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    Promise.all([
      shop<Activity[]>(activityPath(admin ? undefined : user.id), undefined, controller.signal),
      admin ? Promise.resolve(0) : shop<number>('balance()', undefined, controller.signal),
    ]).then(([rows, cents]) => { setActivity(rows); setBalance(Number(cents)); })
      .catch(e => { if (!controller.signal.aborted) setMessage(e.message); });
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

  async function submit(path: string, body: object) {
    const storageKey = 'runway-request:' + user!.id + ':' + path;
    const fingerprint = JSON.stringify(body);
    const previous = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    const ID = previous?.fingerprint === fingerprint ? previous.ID : crypto.randomUUID();
    sessionStorage.setItem(storageKey, JSON.stringify({ ID, fingerprint }));
    await shop(path, { ...body, ID });
    sessionStorage.removeItem(storageKey);
  }

  const cents = quote?.key === key ? quote.cents : undefined;
  return <section className="shop-panel">
    {!admin && cart.length > 0 && <div className="shop-checkout">
      <strong>{cents !== undefined ? 'Order total ' + money.format(cents / 100) : quote?.key === key && quote.error || 'Calculating total…'}</strong>
      <button disabled={busy || cents === undefined} onClick={() => perform(async () => {
        await submit('checkout', { items: cart, expectedCents: cents });
        onOrdered?.(); setMessage('Order placed. Awaiting payment approval.');
      })}>Place order</button>
    </div>}
    <h2>{admin ? 'Payments & deposits' : 'Your wallet'}</h2>
    {!admin && <>
      <p>Available balance <strong>{activity ? money.format(balance / 100) : '…'}</strong></p>
      <form onSubmit={event => { event.preventDefault(); perform(async () => {
        await submit('deposit', { cents: Math.round(Number(amount) * 100) });
        setAmount(''); setMessage('Deposit submitted for approval.');
      }); }}>
        <label>Deposit amount (USD) <input required type="number" min=".01" max="1000000" step=".01" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <button disabled={busy}>Request deposit</button>
      </form>
    </>}
    <div className="shop-heading"><h3>{admin ? 'Customer requests' : 'Orders & deposits'}</h3>
      <button disabled={busy} onClick={() => refresh(n => n + 1)}>Refresh</button></div>
    <p role="status">{message}</p>
    {activity === null ? <p>Loading activity…</p> : !activity.length ? <p>No orders or deposits yet.</p> :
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
