import { useEffect, useState } from "react";
import { fetchInventory, type ProductStock } from "../api/inventory";
import { StockDetailDialog } from "../components/StockDetailDialog";
import { AccountControls } from '../components/AccountControls';
import "../styles/inventory.css";

type Inventory = Awaited<ReturnType<typeof fetchInventory>>;
const number = (value: number | undefined) =>
  value === undefined ? "—" : Number(value).toLocaleString("vi-VN");

export default function InventoryPage() {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<ProductStock | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("Đang tải số liệu…");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setStatus("Đang tải số liệu…");
    fetchInventory(controller.signal)
      .then((result) => {
        setInventory(result);
        setStatus("Cập nhật lúc " + new Date().toLocaleTimeString("vi-VN"));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus("Không tải được số liệu mới. Bấm Làm mới để thử lại.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  const products = (inventory?.products ?? []).filter(
    (product) =>
      product.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (filter === "all" || product.lowStockCount > 0),
  );
  const stats = inventory?.summary;
  const metrics = [
    {
      id: "units",
      label: "Tổng lượng tồn",
      value: stats?.totalUnits,
      note: "đơn vị sản phẩm",
    },
    {
      id: "products",
      label: "Sản phẩm",
      value: stats?.productCount,
      note: "mẫu trong danh mục",
    },
    {
      id: "variants",
      label: "Biến thể",
      value: stats?.variantCount,
      note: "mã theo kích cỡ",
    },
    {
      id: "low",
      label: "Sắp hết hàng",
      value: stats?.lowStockCount,
      note: "biến thể tồn ≤ 5",
    },
  ];

  return (
    <>
      <header>
        <div className="brand">
          <img
            src="https://reel-ref-try-the-look.vercel.app/assets/nike-logo.svg"
            alt="Nike"
          />
          <span>
            Runway <b>/</b> Kho hàng
          </span>
        </div>
        <div className="admin-account"><a href="/">Xem runway ↗</a><AccountControls /></div>
      </header>
      <main>
        <div className="heading">
          <div>
            <p className="kicker">QUẢN TRỊ DANH MỤC</p>
            <h1>Tổng quan kho</h1>
          </div>
          <button
            id="refresh"
            disabled={loading}
            onClick={() => setAttempt(attempt + 1)}
          >
            Làm mới
          </button>
        </div>
        <p id="status" role="status">
          {status}
        </p>
        <section className="metrics" aria-label="Thống kê kho">
          {metrics.map((metric) => (
            <article key={metric.id}>
              <span>{metric.label}</span>
              <strong id={metric.id}>{number(metric.value)}</strong>
              <small>{metric.note}</small>
            </article>
          ))}
        </section>
        <section className="catalog">
          <div className="toolbar">
            <div>
              <p className="kicker">CHI TIẾT TỒN KHO</p>
              <h2>Danh mục sản phẩm</h2>
            </div>
            <div className="filters">
              <input
                id="search"
                type="search"
                aria-label="Tìm sản phẩm"
                placeholder="Tìm tên sản phẩm…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                id="filter"
                aria-label="Lọc hàng tồn"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">Tất cả sản phẩm</option>
                <option value="low">Có size sắp hết</option>
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Danh mục</th>
                  <th>Biến thể</th>
                  <th>Tồn kho</th>
                  <th>
                    <span className="sr">Chi tiết</span>
                  </th>
                </tr>
              </thead>
              <tbody id="rows">
                {products.map((product) => (
                  <tr key={product.ID}>
                    <td>
                      <div className="item">
                        <img src={product.image} alt="" />
                        {product.name}
                      </div>
                    </td>
                    <td>{product.category}</td>
                    <td>{number(product.variantCount)}</td>
                    <td>{number(product.totalUnits)}</td>
                    <td>
                      <button
                        aria-label={"Xem size " + product.name}
                        onClick={() => setSelected(product)}
                      >
                        Xem size
                      </button>
                    </td>
                  </tr>
                ))}
                {!loading && products.length === 0 && (
                  <tr>
                    <td colSpan={5}>Không tìm thấy sản phẩm.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <p className="note">
          Số lượng ban đầu là dữ liệu mẫu theo từng kích cỡ.
        </p>
      </main>
      <StockDetailDialog
        product={selected}
        variants={inventory?.variants ?? []}
        onClose={() => setSelected(null)}
      />
    </>
  );
}
