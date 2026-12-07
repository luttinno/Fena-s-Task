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
          <a href="/" className="brand no-underline w-33.25">
            <img
              className="w-16 h-16"
              src="https://media.licdn.com/dms/image/v2/C4D0BAQHJ44rYXLwPcQ/company-logo_200_200/company-logo_200_200/0/1630580775775/faizpay_logo?e=2147483647&v=beta&t=4G55XLQE1pbj2xxxVJhAPz79_GC2nOJXWcXh0Usbncc"
              alt="logo"
            />
            <div>FaizPay</div>
          </a>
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
              <span aria-hidden="true">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-4.5 h-4.5 lucide lucide-scroll-text preview-icon"
                >
                  <path d="M15 12h-5" />
                  <path d="M15 8h-5" />
                  <path d="M19 17V5a2 2 0 0 0-2-2H4" />
                  <path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3" />
                </svg>
              </span>{" "}
              Orders
            </button>
            <button
              className={`nav-link ${screen.name === "products" ? "active" : ""}`}
              aria-current={screen.name === "products" ? "page" : undefined}
              onClick={() => navigate("/products")}
            >
              <span aria-hidden="true">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-4.5 h-4.5 lucide lucide-shopping-cart preview-icon"
                >
                  <path d="m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18" />
                  <path d="M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25" />
                  <circle cx="18" cy="20" r="2" />
                  <circle cx="8" cy="20" r="2" />
                </svg>
              </span>{" "}
              Products
            </button>
            <button
              className={`nav-link ${screen.name === "email-activity" ? "active" : ""}`}
              aria-current={
                screen.name === "email-activity" ? "page" : undefined
              }
              onClick={() => navigate("/email-activity")}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4.5 h-4.5 lucide lucide-mail preview-icon"
              >
                <path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" />
                <rect x="2" y="4" width="20" height="16" rx="2" />
              </svg>
              Email Activity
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
