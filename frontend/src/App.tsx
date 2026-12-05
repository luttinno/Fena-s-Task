import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api, errorMessage, money } from "./api";
import type { Order, OrderStatus, OrderSummary, Page, Product } from "./api";

type Screen =
  | { name: "orders" }
  | { name: "products" }
  | { name: "detail"; id: string };
const statusLabels: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  paid: "Paid",
  payment_failed: "Payment failed",
  expired: "Expired",
  refunded: "Refunded",
};

function currentScreen(): Screen {
  const hash = window.location.hash;
  if (hash.startsWith("#/orders/")) {
    try {
      return { name: "detail", id: decodeURIComponent(hash.slice(9)) };
    } catch {
      return { name: "orders" };
    }
  }
  return hash === "#/products" ? { name: "products" } : { name: "orders" };
}
function navigate(path: string) {
  window.location.hash = path;
}
function date(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
function Status({ status }: { status: OrderStatus }) {
  return (
    <span className={`badge badge--${status}`}>
      <span aria-hidden="true">●</span> {statusLabels[status]}
    </span>
  );
}
function Pager({
  page,
  hasMore,
  onChange,
}: {
  page: number;
  hasMore: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <div className="pagination">
      <span>Page {page}</span>
      <div>
        <button
          className="button button--small"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>{" "}
        <button
          className="button button--small"
          disabled={!hasMore}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
function Alert({
  message,
  kind = "error",
}: {
  message: string;
  kind?: "error" | "success";
}) {
  return (
    <div
      className={`alert alert--${kind}`}
      role={kind === "error" ? "alert" : "status"}
    >
      {message}
    </div>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

function Orders() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<Page<OrderSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResult(null);
    api
      .orders(page, debounced, status, controller.signal)
      .then(setResult)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, debounced, status, retry]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Orders</h1>
          <p className="subtitle">Manage and keep track of your orders.</p>
        </div>
        <button
          className="button button--primary"
          onClick={() => navigate("/products")}
        >
          + Create order
        </button>
      </div>
      <section className="panel orders-panel" aria-label="Orders">
        <div className="panel-heading">
          <div>
            <h2>All orders</h2>
            <p>View order details and manage payments.</p>
          </div>
          <span className="quiet-label">ORDERS</span>
        </div>
        <div className="filters">
          <label className="search-field">
            <span className="sr-only">
              Search orders by ID, customer name or email
            </span>
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search orders or customers"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <span className="sr-only">Filter by order status</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {loading && (
          <Empty>
            <span role="status">Loading orders…</span>
          </Empty>
        )}
        {error && (
          <div className="panel-message">
            <Alert message={error} />
            <button className="button" onClick={() => setRetry(retry + 1)}>
              Try again
            </button>
          </div>
        )}
        {result &&
          (result.items.length === 0 ? (
            <Empty>
              <strong>No orders found</strong>
              <p>Try a different search or create your first order.</p>
            </Empty>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>ORDER</th>
                    <th>DATE</th>
                    <th>CUSTOMER</th>
                    <th>STATUS</th>
                    <th>PAYMENT</th>
                    <th className="align-right">TOTAL</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <button
                          className="text-link order-id"
                          onClick={() =>
                            navigate(`/orders/${encodeURIComponent(order.id)}`)
                          }
                        >
                          #{order.id}
                        </button>
                      </td>
                      <td>{date(order.createdAt)}</td>
                      <td>{order.customerName}</td>
                      <td>
                        <Status status={order.status} />
                      </td>
                      <td>
                        {order.paymentStatus
                          ? order.paymentStatus[0].toUpperCase() +
                            order.paymentStatus.slice(1)
                          : "Not paid"}
                      </td>
                      <td className="align-right strong">
                        {money(order.totalMinor, order.currency)}
                      </td>
                      <td>
                        <button
                          className="text-link"
                          onClick={() =>
                            navigate(`/orders/${encodeURIComponent(order.id)}`)
                          }
                          aria-label={`View order ${order.id}`}
                        >
                          View →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        {result && (
          <Pager page={page} hasMore={result.hasMore} onChange={setPage} />
        )}
      </section>
    </>
  );
}

type Selection = Record<string, { product: Product; quantity: string }>;
function Products() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Product> | null>(null);
  const [selection, setSelection] = useState<Selection>({});
  const [email, setEmail] = useState("");
  const [coupon, setCoupon] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const submitting = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    setResult(null);
    api
      .products(page, controller.signal)
      .then(setResult)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, retry]);
  const selected = Object.values(selection);
  function toggle(product: Product) {
    setSelection((previous) => {
      const next = { ...previous };
      if (next[product.id]) delete next[product.id];
      else next[product.id] = { product, quantity: "1" };
      return next;
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    if (!selected.length) {
      setError("Select at least one product.");
      return;
    }
    if (
      selected.some(
        ({ quantity }) =>
          !Number.isInteger(Number(quantity)) ||
          Number(quantity) < 1 ||
          Number(quantity) > 2147483647,
      )
    ) {
      setError("Quantities must be positive whole numbers.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const order = await api.create({
        customerEmail: email.trim().toLowerCase(),
        items: selected.map(({ product, quantity }) => ({
          productId: product.id,
          quantity: Number(quantity),
        })),
        ...(coupon.trim() ? { couponCode: coupon.trim() } : {}),
      });
      navigate(`/orders/${encodeURIComponent(order.id)}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CATALOG</p>
          <h1>Create an order</h1>
          <p className="subtitle">
            Select products and enter customer details to get started.
          </p>
        </div>
        <button className="button" onClick={() => navigate("/orders")}>
          ← Back to orders
        </button>
      </div>
      <div className="builder">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Products</h2>
              <p>
                Prices shown exclude VAT. Availability is checked at creation.
              </p>
            </div>
          </div>
          {loading && (
            <Empty>
              <span role="status">Loading products…</span>
            </Empty>
          )}
          {loadError && (
            <div className="panel-message">
              <Alert message={loadError} />
              <button className="button" onClick={() => setRetry(retry + 1)}>
                Try again
              </button>
            </div>
          )}
          {result &&
            (result.items.length === 0 ? (
              <Empty>
                <strong>No products available</strong>
                <p>There are no products on this page.</p>
              </Empty>
            ) : (
              <div className="product-list">
                {result.items.map((product) => {
                  const unavailable =
                    product.inStock === 0 &&
                    !product.allowSellingWhenOutOfStock;
                  return (
                    <div className="product-row" key={product.id}>
                      <div className="product-icon" aria-hidden="true">
                        {product.category === "electronics"
                          ? "◈"
                          : product.category === "furniture"
                            ? "▧"
                            : "◇"}
                      </div>
                      <div className="product-info">
                        <h3>{product.name}</h3>
                        <p>{product.shortDescription}</p>
                        <div className="product-meta">
                          <span>{product.category || "Uncategorized"}</span>
                          <span
                            className={unavailable ? "stock-out" : "stock-in"}
                          >
                            {unavailable
                              ? "Out of stock"
                              : product.allowSellingWhenOutOfStock &&
                                  product.inStock === 0
                                ? "Available to order"
                                : `${product.inStock} in stock`}
                          </span>
                        </div>
                      </div>
                      <div className="product-action">
                        <div className="product-price">
                          {product.priceList.gbpMinor !== null
                            ? money(product.priceList.gbpMinor, "GBP")
                            : "GBP unavailable"}
                        </div>
                        <div className="price-secondary">
                          {product.priceList.eurMinor !== null
                            ? money(product.priceList.eurMinor, "EUR")
                            : "EUR unavailable"}
                        </div>
                        <button
                          type="button"
                          className={`button button--small ${selection[product.id] ? "button--selected" : ""}`}
                          onClick={() => toggle(product)}
                          disabled={unavailable && !selection[product.id]}
                        >
                          {selection[product.id]
                            ? "Remove"
                            : unavailable
                              ? "Unavailable"
                              : "+ Add"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          {result && (
            <Pager page={page} hasMore={result.hasMore} onChange={setPage} />
          )}
        </section>
        <form className="panel builder-form" onSubmit={submit}>
          <div className="panel-heading">
            <div>
              <h2>Order details</h2>
              <p>Complete the details below.</p>
            </div>
          </div>
          <div className="form-content">
            <label>
              Customer email
              <input
                type="email"
                required
                maxLength={254}
                placeholder="customer@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <p className="field-note">
              Use an existing customer email. This demo does not verify
              identity.
            </p>
            <label>
              Discount coupon <span className="optional">Optional</span>
              <input
                type="text"
                placeholder="Enter coupon code"
                value={coupon}
                onChange={(event) => setCoupon(event.target.value)}
              />
            </label>
            <div className="selection-heading">
              <strong>Selected products</strong>
              <span>{selected.length}</span>
            </div>
            {selected.length === 0 ? (
              <p className="field-note">
                Add products from the catalog to begin.
              </p>
            ) : (
              selected.map(({ product, quantity }) => (
                <div className="selected-row" key={product.id}>
                  <div>
                    <strong>{product.name}</strong>
                    <button
                      className="text-link remove-link"
                      type="button"
                      onClick={() => toggle(product)}
                    >
                      Remove
                    </button>
                  </div>
                  <label>
                    <span className="sr-only">Quantity for {product.name}</span>
                    <input
                      type="number"
                      min="1"
                      max="2147483647"
                      step="1"
                      required
                      value={quantity}
                      onChange={(event) =>
                        setSelection((previous) => ({
                          ...previous,
                          [product.id]: {
                            product,
                            quantity: event.target.value,
                          },
                        }))
                      }
                    />
                  </label>
                </div>
              ))
            )}
            {error && <Alert message={error} />}
            <button
              type="submit"
              className="button button--primary button--wide"
              disabled={busy}
            >
              {busy ? "Creating order…" : "Create and review order"}
            </button>
            <p className="field-note">
              The server calculates the final discount, VAT and total. Creating
              an order reserves stock.
            </p>
          </div>
        </form>
      </div>
    </>
  );
}

function OrderDetail({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const busyRef = useRef(false);
  const keys = useRef<Partial<Record<"succeeded" | "failed", string>>>({});
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api
      .order(id, controller.signal)
      .then(setOrder)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, revision]);
  useEffect(() => {
    if (order?.status !== "pending_payment") return;
    const timer = window.setInterval(
      () => setRevision((value) => value + 1),
      15000,
    );
    return () => window.clearInterval(timer);
  }, [order?.status]);
  async function act(action: "succeeded" | "failed" | "refund") {
    if (busyRef.current) return;
    if (
      action === "refund" &&
      !window.confirm("Request a simulated full refund for this order?")
    )
      return;
    busyRef.current = true;
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      if (action === "refund") {
        await api.refund(id);
        setNotice("Full refund completed successfully (simulation).");
      } else {
        const key = keys.current[action] ?? crypto.randomUUID();
        keys.current[action] = key;
        const result = await api.pay(id, action, key);
        setNotice(
          result.payment.status === "succeeded"
            ? "Payment succeeded (simulation)."
            : "Payment failed (simulation). This order cannot be retried.",
        );
      }
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
      setRevision((value) => value + 1);
    }
  }
  return (
    <>
      <button className="back-link" onClick={() => navigate("/orders")}>
        ← All orders
      </button>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ORDER DETAILS</p>
          <h1>
            Order <span className="detail-id">#{id}</span>
          </h1>
          {order && <p className="subtitle">Created {date(order.createdAt)}</p>}
        </div>
        {order && <Status status={order.status} />}
      </div>
      {notice && <Alert message={notice} kind="success" />}
      {actionError && <Alert message={actionError} />}
      {error && (
        <div className="notice-space">
          <Alert message={error} />
          <button
            className="button button--small"
            onClick={() => setRevision((value) => value + 1)}
          >
            Refresh order
          </button>
        </div>
      )}
      {loading && !order && (
        <section className="panel">
          <Empty>
            <span role="status">Loading order…</span>
          </Empty>
        </section>
      )}
      {order && (
        <div className="detail-grid">
          <div className="detail-main">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Order items</h2>
                  <p>
                    {order.items.length} product{" "}
                    {order.items.length === 1 ? "line" : "lines"}
                  </p>
                </div>
              </div>
              <div className="detail-items">
                {order.items.map((item, index) => (
                  <div
                    className="detail-item"
                    key={item.productId ?? `${item.productName}-${index}`}
                  >
                    <div className="product-icon" aria-hidden="true">
                      ▧
                    </div>
                    <div className="product-info">
                      <h3>{item.productName}</h3>
                      <p>
                        {money(item.unitPriceMinor, order.currency)} ×{" "}
                        {item.quantity}
                      </p>
                    </div>
                    <strong>
                      {money(item.lineTotalMinor, order.currency)}
                    </strong>
                  </div>
                ))}
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Payment summary</h2>
                  <p>Amounts calculated by the server.</p>
                </div>
              </div>
              <div className="totals">
                <div>
                  <span>Subtotal</span>
                  <span>{money(order.subtotalMinor, order.currency)}</span>
                </div>
                <div>
                  <span>
                    Discount{order.coupon ? ` (${order.coupon.code})` : ""}
                  </span>
                  <span>−{money(order.discountMinor, order.currency)}</span>
                </div>
                <div>
                  <span>VAT ({order.vatRateBasisPoints / 100}%)</span>
                  <span>{money(order.vatMinor, order.currency)}</span>
                </div>
                <div className="total-line">
                  <strong>Total</strong>
                  <strong>{money(order.totalMinor, order.currency)}</strong>
                </div>
              </div>
            </section>
          </div>
          <aside className="detail-side">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Payment & refund</h2>
                  <p>All transactions are simulated.</p>
                </div>
              </div>
              <div className="side-content">
                <div className="info-row">
                  <span>Payment</span>
                  <strong>{order.paymentStatus ?? "Not paid"}</strong>
                </div>
                <div className="info-row">
                  <span>Refund</span>
                  <strong>{order.refundStatus ?? "None"}</strong>
                </div>
                {order.status === "pending_payment" ? (
                  <>
                    <div className="deadline">
                      Payment deadline
                      <br />
                      <strong>{date(order.paymentExpiresAt)}</strong>
                      <p>
                        Expiration is managed by the server. Refresh for the
                        latest status.
                      </p>
                    </div>
                    <button
                      className="button button--primary button--wide"
                      disabled={busy || loading || !!error}
                      onClick={() => void act("succeeded")}
                    >
                      {busy ? "Processing…" : "Simulate successful payment"}
                    </button>
                    <button
                      className="button button--wide"
                      disabled={busy || loading || !!error}
                      onClick={() => void act("failed")}
                    >
                      Simulate failed payment
                    </button>
                    <p className="field-note">
                      A failed payment is final; create a new order to try
                      again.
                    </p>
                  </>
                ) : order.status === "paid" &&
                  order.paymentStatus === "succeeded" ? (
                  <button
                    className="button button--wide"
                    disabled={busy || loading || !!error}
                    onClick={() => void act("refund")}
                  >
                    {busy ? "Processing…" : "Request full refund"}
                  </button>
                ) : (
                  <p className="field-note">
                    {order.status === "expired"
                      ? "This order has expired and cannot be paid."
                      : order.status === "refunded"
                        ? "This order has already been refunded."
                        : "Payment is not available for this order."}
                  </p>
                )}
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <h2>Customer</h2>
              </div>
              <div className="side-content customer">
                <strong>{order.customer.name}</strong>
                <span>{order.customer.email}</span>
                <span>
                  Delivery: {order.deliveryCountry} · {order.currency}
                </span>
              </div>
            </section>
          </aside>
        </div>
      )}
    </>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(currentScreen);
  useEffect(() => {
    const handleHash = () => setScreen(currentScreen());
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);
  return (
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
            className={`nav-link ${screen.name !== "products" ? "active" : ""}`}
            onClick={() => navigate("/orders")}
          >
            <span aria-hidden="true">▤</span> Orders
          </button>
          <button
            className={`nav-link ${screen.name === "products" ? "active" : ""}`}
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
            <Orders />
          ) : screen.name === "products" ? (
            <Products />
          ) : (
            <OrderDetail key={screen.id} id={screen.id} />
          )}
        </main>
        <footer>
          Demo only · No authentication or customer access controls
        </footer>
      </div>
    </div>
  );
}
