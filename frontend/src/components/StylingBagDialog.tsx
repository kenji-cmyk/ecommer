import { useEffect, useRef } from "react";
import { money } from "../api/catalog";
import type { StylingBag } from "../hooks/useStylingBag";

interface Props {
  bag: StylingBag;
  open: boolean;
  onClose: () => void;
}

export function StylingBagDialog({ bag, open, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  function download() {
    const lines = bag.rows.map(
      (row) =>
        `${row.product.name} · Size ${row.variant.size} · Quantity ${row.quantity}\n${row.product.url}`,
    );
    const text = [
      "RUNWAY — STYLING SHORTLIST",
      "Reference prices; no order or payment has been placed.",
      ...lines,
    ].join("\n\n");
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "runway-outfit-shortlist.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const total = bag.rows.reduce(
    (sum, row) => sum + row.product.price * row.quantity,
    0,
  );
  return (
    <>
      <dialog
        id="bag-dialog"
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
          <h2>Your styling bag</h2>
          <button
            id="close-bag"
            aria-label="Close styling bag"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="bag-note">
          Save your favorite pieces and download your outfit shortlist.
        </p>
        <div id="bag-items">
          {!bag.rows.length && (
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
                <p>
                  Size {row.variant.size} · Quantity {row.quantity} ·{" "}
                  {money.format(row.product.price * row.quantity)}
                </p>
                <a
                  href={row.product.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View original piece ↗
                </a>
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
        <button id="export-bag" disabled={!bag.count} onClick={download}>
          Download outfit shortlist
        </button>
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
