import { useEffect, useState } from "react";
import { fetchInventory, type ProductStock } from "../api/inventory";
import { StockDetailDialog } from "../components/StockDetailDialog";
import { SiteHeader } from '../components/SiteHeader';
import "../styles/inventory.css";
import { WalletPanel } from "../components/WalletPanel";

type Inventory = Awaited<ReturnType<typeof fetchInventory>>;
const number = (value: number | undefined) =>
  value === undefined ? "—" : Number(value).toLocaleString("en-US");

export default function InventoryPage() {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<ProductStock | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("Loading inventory…");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setStatus("Loading inventory…");
    fetchInventory(controller.signal)
      .then((result) => {
        setInventory(result);
        setStatus("Updated at " + new Date().toLocaleTimeString("en-US"));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus("Unable to load the latest inventory. Select Refresh to try again.");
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
      label: "Total stock",
      value: stats?.totalUnits,
      note: "units in stock",
    },
    {
      id: "products",
      label: "Products",
      value: stats?.productCount,
      note: "products in the catalog",
    },
    {
      id: "variants",
      label: "Variants",
      value: stats?.variantCount,
      note: "size variants",
    },
    {
      id: "low",
      label: "Low stock",
      value: stats?.lowStockCount,
      note: "variants with 5 or fewer units",
    },
  ];

  return (
    <>
      <SiteHeader activePage="inventory" />
      <main>
        <div className="heading">
          <div>
            <p className="kicker">CATALOG MANAGEMENT</p>
            <h1>Inventory overview</h1>
          </div>
          <button
            id="refresh"
            disabled={loading}
            onClick={() => setAttempt(attempt + 1)}
          >
            Refresh
          </button>
        </div>
        <p id="status" role="status">
          {status}
        </p>
        <section className="metrics" aria-label="Inventory statistics">
          {metrics.map((metric) => (
            <article key={metric.id}>
              <span>{metric.label}</span>
              <strong id={metric.id}>{number(metric.value)}</strong>
              <small>{metric.note}</small>
            </article>
          ))}
        </section>
        <WalletPanel admin />
        <section className="catalog">
          <div className="toolbar">
            <div>
              <p className="kicker">STOCK DETAILS</p>
              <h2>Product catalog</h2>
            </div>
            <div className="filters">
              <input
                id="search"
                type="search"
                aria-label="Search products"
                placeholder="Search by product name…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                id="filter"
                aria-label="Filter inventory"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">All products</option>
                <option value="low">Low-stock sizes</option>
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Variants</th>
                  <th>Stock</th>
                  <th>
                    <span className="sr">Details</span>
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
                        aria-label={"View sizes for " + product.name}
                        onClick={() => setSelected(product)}
                      >
                        View sizes
                      </button>
                    </td>
                  </tr>
                ))}
                {!loading && products.length === 0 && (
                  <tr>
                    <td colSpan={5}>No products found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <p className="note">
          Initial stock quantities are sample data for each size.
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
