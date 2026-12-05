import { useEffect, useRef, useState } from 'react';
import { money } from '../api/catalog';
import { shop, submitShopRequest, type CartLine } from '../api/shop';
import { useAuth } from '../auth/AuthProvider';
import '../styles/shop.css';

export function CartCheckout({ cart, onOrdered }: { cart: CartLine[]; onOrdered: () => void }) {
  const { user } = useAuth();
  const [quote, setQuote] = useState<{ key: string; cents?: number; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const key = JSON.stringify(cart);

  useEffect(() => {
    if (!cart.length) return;
    const controller = new AbortController();
    setQuote(undefined);
    shop<number>('quote', { items: JSON.parse(key) }, controller.signal)
      .then(cents => setQuote({ key, cents: Number(cents) }))
      .catch(error => { if (!controller.signal.aborted) setQuote({ key, error: error.message }); });
    return () => controller.abort();
  }, [key, cart.length, attempt]);

  const cents = quote?.key === key ? quote.cents : undefined;
  async function checkout() {
    if (!user || cents === undefined || lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await submitShopRequest(user.id, 'checkout', { items: cart, expectedCents: cents });
      onOrdered();
      window.dispatchEvent(new Event('runway:order-placed'));
      setMessage('Order placed. Awaiting payment approval. Track it in your wallet.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to place your order.');
      setAttempt(value => value + 1);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="cart-checkout" aria-label="Checkout">
    {cart.length > 0 && <>
      <div className="shop-checkout">
        <strong>{cents !== undefined ? 'Order total ' + money.format(cents / 100)
          : quote?.key === key && quote.error || 'Calculating total…'}</strong>
        <button disabled={busy || cents === undefined} onClick={checkout}>{busy ? 'Placing order…' : 'Place order'}</button>
      </div>
      {quote?.key === key && quote.error && <button onClick={() => setAttempt(value => value + 1)}>Retry total</button>}
    </>}
    {message && <p role="status">{message}</p>}
    <a href="/wallet">Manage balance and view orders →</a>
  </section>;
}
