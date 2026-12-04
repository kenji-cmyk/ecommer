import { useEffect, useRef } from "react";
import type { ProductStock, SizeStock } from "../api/inventory";

interface Props {
  product: ProductStock | null;
  variants: SizeStock[];
  onClose: () => void;
}
export function StockDetailDialog({ product, variants, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (product) dialog.current?.showModal();
    else dialog.current?.close();
  }, [product]);
  return (
    <dialog id="detail" ref={dialog} onClose={onClose}>
      <div className="detail-head">
        <h2 id="detail-title">{product?.name}</h2>
        <button id="close" onClick={onClose}>
          Đóng
        </button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Kích cỡ</th>
            <th>Mã biến thể</th>
            <th>Tồn kho</th>
          </tr>
        </thead>
        <tbody id="sizes">
          {variants
            .filter((variant) => variant.product_ID === product?.ID)
            .map((variant) => (
              <tr key={variant.ID}>
                <td>{variant.size}</td>
                <td>{variant.ID}</td>
                <td>{variant.stock.toLocaleString("vi-VN")}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </dialog>
  );
}
