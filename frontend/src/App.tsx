import { useEffect, useState } from "react";
import { AppNotifications } from "./components/feedback/AppNotifications";
import { OrderDetailPage } from "./features/orders/OrderDetailPage";
import { OrdersPage } from "./features/orders/OrdersPage";
import { ProductsPage } from "./features/products/ProductsPage";
import { EmailActivityPage } from "./features/email-activity/EmailActivityPage";

type Screen =
  | { name: "orders" }
  | { name: "products" }
  | { name: "email-activity" }
  | { name: "detail"; id: string };

function currentScreen(): Screen {
  const hash = window.location.hash;
  if (hash.startsWith("#/orders/")) {
    try {
      return { name: "detail", id: decodeURIComponent(hash.slice(9)) };
    } catch {
      return { name: "orders" };
    }
  }
  if (hash === "#/products") return { name: "products" };
  if (hash === "#/email-activity") return { name: "email-activity" };
  return { name: "orders" };
}

function navigate(path: string) {
  window.location.hash = path;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(currentScreen);

  useEffect(() => {
    const handleHashChange = () => setScreen(currentScreen());
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  return (
    <>
      <AppNotifications />
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              ✳
            </span>
            <div>
              fena<span> / orders</span>
            </div>
          </div>
          <div className="workspace-label">WORKSPACE</div>
          <nav aria-label="Main navigation">
            <button
              className={`nav-link ${screen.name === "orders" || screen.name === "detail" ? "active" : ""}`}
              aria-current={
                screen.name === "orders" || screen.name === "detail"
                  ? "page"
                  : undefined
              }
              onClick={() => navigate("/orders")}
            >
              <span aria-hidden="true">▤</span> Orders
            </button>
            <button
              className={`nav-link ${screen.name === "email-activity" ? "active" : ""}`}
              aria-current={
                screen.name === "email-activity" ? "page" : undefined
              }
              onClick={() => navigate("/email-activity")}
            >
              <span aria-hidden="true">✉</span> Email Activity
            </button>
            <button
              className={`nav-link ${screen.name === "products" ? "active" : ""}`}
              aria-current={screen.name === "products" ? "page" : undefined}
              onClick={() => navigate("/products")}
            >
              <span aria-hidden="true">▦</span> Products
            </button>
          </nav>
          <div className="sidebar-note">
            <strong>Demo workspace</strong>
            <p>Payments and refunds are simulated.</p>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <span>Orders workspace</span>
            <span className="demo-pill">
              <span aria-hidden="true">●</span> Demo mode
            </span>
          </header>
          <main className="main-content">
            {screen.name === "orders" ? (
              <OrdersPage
                onCreateOrder={() => navigate("/products")}
                onOpenOrder={(id) =>
                  navigate(`/orders/${encodeURIComponent(id)}`)
                }
              />
            ) : screen.name === "products" ? (
              <ProductsPage
                onBack={() => navigate("/orders")}
                onOrderCreated={(id) =>
                  navigate(`/orders/${encodeURIComponent(id)}`)
                }
              />
            ) : screen.name === "email-activity" ? (
              <EmailActivityPage />
            ) : (
              <OrderDetailPage
                key={screen.id}
                id={screen.id}
                onBack={() => navigate("/orders")}
              />
            )}
          </main>
          <footer>
            Demo only · No authentication or customer access controls
          </footer>
        </div>
      </div>
    </>
  );
}
