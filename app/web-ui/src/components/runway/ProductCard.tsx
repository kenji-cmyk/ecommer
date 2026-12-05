import type { CSSProperties } from "react";
import type { LookItem } from "../../api/catalog";
import { money } from "../../api/catalog";
export function ProductCard({
  item,
  lookId,
}: {
  item: LookItem;
  lookId: string;
}) {
  const product = item.product;
  const price = money.format(Number(product.price));
  const pickerId = `picker-${lookId}-${item.position}`;
  const firstAvailable = product.variants.find((variant) => variant.available);
  return (
    <li
      className="rw__item"
      data-rw-card={item.position}
      data-title={product.name}
      style={{ "--i": item.position } as CSSProperties}
    >
      {item.isNew && (
        <span className="rw__tag">
          <span className="rw__tag-text">New</span>
        </span>
      )}
      <a
        aria-hidden="true"
        className="rw__media"
        rel="noopener noreferrer"
        tabIndex={-1}
        target="_blank"
        href={product.url}
      >
        <img
          alt=""
          decoding="async"
          height={Math.round((400 * product.imageHeight) / 400)}
          loading="lazy"
          width="400"
          src={product.image}
        />
        <span className="rw__num">{item.position}</span>
      </a>
      <div className="rw__info">
        <span className="rw__type">{product.vendor}</span>
        <a
          className="rw__name"
          rel="noopener noreferrer"
          target="_blank"
          href={product.url}
        >
          {product.name}
        </a>
        <span className="rw__price">
          <span>{price}</span>
        </span>
      </div>
      <button
        aria-expanded="false"
        className="rw__add"
        data-rw-add=""
        type="button"
        aria-controls={pickerId}
        aria-label={"Add to bag: " + product.name}
        data-added-label={"Added to bag: " + product.name}
      >
        <svg
          aria-hidden="true"
          className="rw__i-plus"
          fill="none"
          focusable="false"
          height="20"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.3"
          width="20"
          viewBox="0 0 24 24"
        >
          <path d="M12 4v16M4 12h16" />
        </svg>
        <svg
          aria-hidden="true"
          className="rw__i-check"
          fill="none"
          focusable="false"
          height="20"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          width="20"
          viewBox="0 0 24 24"
        >
          <path d="M4.5 12.5l5 5L19.5 7" />
        </svg>
        <svg
          aria-hidden="true"
          className="rw__i-spin"
          fill="none"
          focusable="false"
          height="18"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.5"
          width="18"
          viewBox="0 0 24 24"
        >
          <path d="M12 3a9 9 0 1 1-9 9" />
        </svg>
      </button>
      <div className="rw__picker" data-rw-picker="" hidden id={pickerId}>
        <div className="rw__picker-head">
          <span aria-hidden="true" className="rw__picker-thumb">
            <img
              alt=""
              decoding="async"
              height={Math.round((160 * product.imageHeight) / 400)}
              loading="lazy"
              width="160"
              src={product.image}
            />
          </span>
          <span className="rw__picker-meta">
            <span className="rw__picker-title">{product.name}</span>
            <span className="rw__picker-price">{price}</span>
          </span>
          <button
            aria-label="Close"
            className="rw__picker-close"
            data-rw-pick-close=""
            type="button"
          >
            <svg
              aria-hidden="true"
              fill="none"
              focusable="false"
              height="16"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.5"
              width="16"
              viewBox="0 0 24 24"
            >
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </button>
        </div>
        <fieldset className="rw__opt">
          <legend className="rw__opt-name">{product.optionLabel}</legend>
          <div className="rw__opt-values">
            {product.variants.map((variant) => (
              <label className="rw__pill" key={variant.ID}>
                <input
                  data-rw-option="0"
                  type="radio"
                  name={pickerId + "-size"}
                  value={variant.size}
                  defaultChecked={variant.ID === firstAvailable?.ID}
                />
                <span className="rw__pill-label">{variant.size}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <button className="rw__confirm" data-rw-confirm="" type="button">
          <span data-add="Add to bag" data-rw-confirm-label="">
            {"Add to bag"}
          </span>
          <span className="rw__sr">{" — " + product.name}</span>
        </button>
        <script type="application/json" data-rw-variants="">
          {JSON.stringify(
            product.variants.map((v) => ({
              id: Number(v.ID),
              a: v.available,
              o: [v.size],
            })),
          )}
        </script>
      </div>
    </li>
  );
}
