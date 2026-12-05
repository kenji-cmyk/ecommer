import { useEffect, useRef } from "react";
import { money } from "../api/catalog";
import type { StylingBag } from "../hooks/useStylingBag";

import '../styles/cart.css';

interface Props {
  bag: StylingBag;
  open: boolean;
  onClose: () => void;
  loading?: boolean;
  error?: string;
  onRetry: () => void;
}

export function StylingBagDialog({ bag, open, onClose, loading = false, error = '', onRetry }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) {
      if (!dialog.current?.open) dialog.current?.showModal();
    } else dialog.current?.close();
  }, [open]);

  const total = bag.rows.reduce(
    (sum, row) => sum + row.product.price * row.quantity,
    0,
  );
  return (
    <>
      <dialog
        id="bag-dialog"
        aria-labelledby="bag-title"
        ref={dialog}
        onClose={onClose}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            onClose();
        }}
      >
        <div className="bag-heading">
          <h2 id="bag-title">Your cart</h2>
          <button
            id="close-bag"
            aria-label="Close cart"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="bag-note">
          Complete looks receive their bundle discount at checkout.
        </p>
        <div id="bag-items">
          {loading && <p className="bag-note" role="status">Loading your cart…</p>}
          {error && <p className="bag-note" role="alert">{error} <button onClick={onRetry}>Try again</button></p>}
          {!loading && !error && !bag.rows.length && (
            <p className="bag-note">
              Your styling bag is empty. Choose a size beside a piece to save
              it.
            </p>
          )}
          {bag.rows.map((row) => (
            <div className="bag-row" key={row.id}>
              <img src={row.product.image} alt={row.product.name} />
              <div>
                <h3>{row.product.name}</h3>
                <p>Size {row.variant.size} · {money.format(row.product.price * row.quantity)}</p>
                <div className="bag-quantity" aria-label={`Quantity for ${row.product.name}, size ${row.variant.size}`}>
                  <button type="button" aria-label={`Decrease quantity of ${row.product.name}`} disabled={row.quantity <= 1} onClick={() => bag.setQuantity(row.id, row.quantity - 1)}>−</button>
                  <span aria-live="polite">{row.quantity}</span>
                  <button type="button" aria-label={`Increase quantity of ${row.product.name}`} disabled={row.quantity >= 20} onClick={() => bag.setQuantity(row.id, row.quantity + 1)}>+</button>
                </div>
                <a className="bag-buy-item" href={'/checkout?item=' + encodeURIComponent(row.id)} onClick={onClose}>Buy this item</a>
              </div>
              <button
                aria-label={"Remove " + row.product.name}
                onClick={() => bag.remove(row.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <p id="bag-total">
          {bag.count > 0 && "Reference subtotal " + money.format(total)}
        </p>
        {bag.count > 0 && !loading && !error && <a className="bag-checkout" href="/checkout" onClick={onClose}>Proceed to payment</a>}
      </dialog>
      <div
        id="bag-status"
        role="status"
        aria-live="polite"
        className={bag.message ? "is-on" : ""}
      >
        {bag.message}
      </div>
    </>
  );
}
