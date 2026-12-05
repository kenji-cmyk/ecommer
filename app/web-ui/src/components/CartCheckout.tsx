import { useEffect, useRef, useState } from 'react';
import { money } from '../api/catalog';
import { shop, submitShopRequest, type CartLine, type CheckoutQuote } from '../api/shop';
import { useAuth } from '../auth/AuthProvider';
import '../styles/shop.css';

export function CartCheckout({ cart, onOrdered }: { cart: CartLine[]; onOrdered: (items: CartLine[]) => void }) {
  const { user } = useAuth();
  const [quote, setQuote] = useState<{ key: string; value?: CheckoutQuote; error?: string }>();
  const [paymentPlan, setPaymentPlan] = useState<'deposit' | 'full'>('deposit');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const key = JSON.stringify(cart);

  useEffect(() => {
    if (!cart.length) return;
    const controller = new AbortController();
    setQuote(undefined);
    shop<CheckoutQuote>('checkoutQuote', { items: JSON.parse(key) }, controller.signal)
      .then(value => setQuote({ key, value }))
      .catch(error => { if (!controller.signal.aborted) setQuote({ key, error: error.message }); });
    return () => controller.abort();
  }, [key, cart.length, attempt]);

  const value = quote?.key === key ? quote.value : undefined;
  const cents = value ? Number(value.totalCents) : undefined;
  async function checkout() {
    if (!user || cents === undefined || lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await submitShopRequest(user.id, 'checkout', { items: cart, expectedCents: cents, paymentPlan });
      onOrdered(cart);
      window.dispatchEvent(new Event('runway:order-placed'));
      setMessage('Order placed. Your payment request is awaiting admin approval. Track it and pay the remaining balance in your wallet.');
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
      {value && <>
        <fieldset className="payment-options" disabled={busy}>
          <legend>Payment plan</legend>
          <label><input type="radio" name="payment-plan" checked={paymentPlan === 'deposit'} onChange={() => setPaymentPlan('deposit')} />
            <span>Pay {value.depositPercent}% deposit <strong>{money.format(Number(value.depositCents) / 100)}</strong></span></label>
          <label><input type="radio" name="payment-plan" checked={paymentPlan === 'full'} onChange={() => setPaymentPlan('full')} />
            <span>Pay in full <strong>{money.format(Number(value.totalCents) / 100)}</strong></span></label>
        </fieldset>
        <p>Requested payment: <strong>{money.format(Number(paymentPlan === 'deposit' ? value.depositCents : value.totalCents) / 100)}</strong>.
          {paymentPlan === 'deposit' && <> Remaining after approval: <strong>{money.format((Number(value.totalCents) - Number(value.depositCents)) / 100)}</strong>.</>}</p>
        <p className="bag-note">Stock is reserved when you place the order. Your wallet is charged when you place the order. If the request is rejected, the amount is returned to your wallet.</p>
      </>}
      {quote?.key === key && quote.error && <button onClick={() => setAttempt(value => value + 1)}>Retry total</button>}
    </>}
    {message && <p role="status">{message}</p>}
    {message && <a href="/wallet">Manage balance and view orders →</a>}
  </section>;
}
