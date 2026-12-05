import { CartCheckout } from '../components/CartCheckout';
import { useStorefront } from '../components/StorefrontLayout';
import { money } from '../api/catalog';
import { useState } from 'react';
import '../styles/shop.css';

export default function CheckoutPage() {
  const { looks, error, retry, bag } = useStorefront();
  const [ordered, setOrdered] = useState(false);
  const itemID = new URLSearchParams(location.search).get('item');
  const rows = itemID === null ? bag.rows : bag.rows.filter(row => row.id === itemID);
  const cart = rows.map(row => ({ id: row.id, quantity: row.quantity }));
  return <main className="account-page checkout-page">
    <a className="order-back" href="/">← Continue shopping</a>
    <div className="account-page-heading"><h1>Payment</h1><p>Review your items and choose how to pay.</p></div>
    {looks === null && !error ? <p role="status">Loading your cart…</p> : error ?
      <p role="alert">{error} <button onClick={retry}>Try again</button></p> : <>
        {rows.length > 0 && <section className="checkout-items" aria-label="Items to purchase">
          <h2>Order summary</h2>
          <ul className="order-items">{rows.map(row => <li key={row.id}>
            <span className="order-image"><img src={row.product.image} alt="" /></span>
            <div className="order-item-info"><strong>{row.product.name}</strong><span>Size {row.variant.size} · Quantity {row.quantity}</span></div>
            <strong className="order-line-total">{money.format(row.product.price * row.quantity)}</strong>
          </li>)}</ul>
        </section>}
        {!rows.length && !ordered && <p>No items selected. Open your cart to choose an item.</p>}
        <CartCheckout cart={cart} onOrdered={items => { bag.completeOrder(items); setOrdered(true); }} />
      </>}
  </main>;
}
