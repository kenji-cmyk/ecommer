import { lazy, Suspense } from "react";

const RunwayPage = lazy(() => import("./pages/RunwayPage"));
const InventoryPage = lazy(() => import("./pages/InventoryPage"));
const isAdmin =
  location.pathname === "/admin" || location.pathname.startsWith("/admin/");

export default function App() {
  return (
    <Suspense fallback={<p role="status">Loading…</p>}>
      {isAdmin ? <InventoryPage /> : <RunwayPage />}
    </Suspense>
  );
}
