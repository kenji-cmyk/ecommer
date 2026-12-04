import type { CSSProperties } from "react";
import type { LookItem } from "../../api/catalog";
export function ProductPin({ item }: { item: LookItem }) {
  return (
    <button
      className="rw__pin"
      data-rw-pin={item.position}
      tabIndex={-1}
      type="button"
      data-tip={item.product.name}
      aria-label={item.position + ": " + item.product.name}
      style={
        {
          left: item.pinX + "%",
          top: item.pinY + "%",
          "--pi": item.position,
        } as CSSProperties
      }
    >
      <span aria-hidden="true" className="rw__pin-dot">
        {item.position}
      </span>
    </button>
  );
}
