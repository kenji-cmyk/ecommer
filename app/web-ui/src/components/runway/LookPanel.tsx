import type { Look } from "../../api/catalog";
import { money } from "../../api/catalog";
import { ProductCard } from "./ProductCard";
export function LookPanel({ look, index }: { look: Look; index: number }) {
  const pieces = `${look.items.length} pieces`;
  const cents = look.items.reduce(
    (sum, item) => sum + Math.round(Number(item.product.price) * 100),
    0,
  );
  const discounted = money.format(
    Math.round((cents * (100 - look.discountPercent)) / 100) / 100,
  );
  return (
    <div
      className={index === 0 ? "rw__look-panel is-in" : "rw__look-panel"}
      data-rw-panel={index}
      hidden={index !== 0}
    >
      <div className="rw__mhead">
        <span className="rw__mhead-title">{look.name}</span>
        <span className="rw__label">{pieces}</span>
      </div>
      <ul className="rw__items" role="list">
        {look.items.map((item) => (
          <ProductCard key={item.position} item={item} lookId={look.ID} />
        ))}
      </ul>
      <div className="rw__bundle has-rule">
        <p
          aria-live="polite"
          className="rw__msg"
          data-rw-msg=""
          role="status"
        />
        <div className="rw__bundle-row">
          <div className="rw__bundle-copy">
            <span className="rw__bundle-title">{"Complete the look"}</span>
            <span className="rw__bundle-note">
              {`Bundle all ${look.items.length} and save ${look.discountPercent}%`}
            </span>
          </div>
          <div className="rw__bundle-price">
            <s>{money.format(cents / 100)}</s>
            <strong>{discounted}</strong>
          </div>
        </div>
        <button className="rw__cta" data-rw-all="" type="button">
          <span className="rw__cta-add">{"Add full look to bag"}</span>
          <span className="rw__cta-m">{"Add full look ? " + discounted}</span>
          <span className="rw__cta-done">{"Full look in your bag"}</span>
          <svg
            aria-hidden="true"
            className="rw__i-arrow"
            fill="none"
            focusable="false"
            height="12"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.4"
            width="22"
            viewBox="0 0 26 14"
          >
            <path d="M1 7h24M19 1l6 6-6 6" />
          </svg>
          <svg
            aria-hidden="true"
            className="rw__i-spin"
            fill="none"
            focusable="false"
            height="16"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.8"
            width="16"
            viewBox="0 0 24 24"
          >
            <path d="M12 3a9 9 0 1 1-9 9" />
          </svg>
        </button>
      </div>
      <span data-rw-pieces-text="" hidden>
        {pieces}
      </span>
    </div>
  );
}
