import { createRoot } from "react-dom/client";
import App from "./App";

const isAdmin =
  location.pathname === "/admin" || location.pathname.startsWith("/admin/");
document.documentElement.lang = isAdmin ? "vi" : "en";
document.title = isAdmin ? "Tổng quan kho · Runway" : "Try the Look — Runway";

createRoot(document.getElementById("root")!).render(<App />);
