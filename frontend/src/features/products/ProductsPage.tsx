import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { ConfirmationModal } from "../../components/ui/ConfirmationModal";
import { EmptyState } from "../../components/ui/EmptyState";
import { LoadingState } from "../../components/ui/LoadingState";
import { Pagination, PageSizeSelector } from "../../components/ui/Pagination";
import { listProducts } from "./products.api";
import { createOrder } from "../orders/orders.api";
import type { PageWithTotal, Product } from "../../types/orders";
import { formatMoney, getErrorMessage } from "../../utils/format";
import { notifySuccess } from "../../services/notifications";

type Selection = Record<string, { product: Product; quantity: string }>;
type OrderInput = Parameters<typeof createOrder>[0];

export function ProductsPage({
  onBack,
  onOrderCreated,
}: {
  onBack: () => void;
  onOrderCreated: (orderId: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [result, setResult] = useState<PageWithTotal<Product> | null>(null);
  const [selection, setSelection] = useState<Selection>({});
  const [email, setEmail] = useState("");
  const [coupon, setCoupon] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingOrder, setPendingOrder] = useState<{
    input: OrderInput;
    lines: Array<{ id: string; name: string; quantity: number }>;
  } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const submitting = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (search !== debouncedSearch) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    setResult(null);
    listProducts(page, pageSize, debouncedSearch, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
        if (page > lastPage) {
          setPage(lastPage);
        } else {
          setResult(data);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(getErrorMessage(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, pageSize, retry, search, debouncedSearch]);

  const selected = Object.values(selection);

  function toggle(product: Product) {
    setSelection((previous) => {
      const next = { ...previous };
      if (next[product.id]) delete next[product.id];
      else next[product.id] = { product, quantity: "1" };
      return next;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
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
          Number(quantity) > 2_147_483_647,
      )
    ) {
      setError("Quantities must be positive whole numbers.");
      return;
    }

    setError("");
    const lines = selected.map(({ product, quantity }) => ({
      id: product.id,
      name: product.name,
      quantity: Number(quantity),
    }));
    setPendingOrder({
      input: {
        customerEmail: email.trim().toLowerCase(),
        items: lines.map(({ id, quantity }) => ({ productId: id, quantity })),
        ...(coupon.trim() ? { couponCode: coupon.trim() } : {}),
      },
      lines,
    });
  }

  async function confirmOrder() {
    if (submitting.current || !pendingOrder) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const order = await createOrder(pendingOrder.input);
      setPendingOrder(null);
      notifySuccess("Order created. Review the server-calculated total.");
      onOrderCreated(order.id);
    } catch (cause) {
      setError(getErrorMessage(cause));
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
        <Button onClick={onBack}>← Back to orders</Button>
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
            <PageSizeSelector
              label="Products per page"
              value={pageSize}
              onChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
          <div className="filters">
            <label className="search-field">
              <span className="sr-only">
                Search products by name or description
              </span>
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                placeholder="Search products"
                maxLength={128}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                  setLoading(true);
                  setLoadError("");
                  setResult(null);
                }}
              />
            </label>
          </div>
          {loading && (
            <EmptyState>
              <LoadingState label="Loading products" />
            </EmptyState>
          )}
          {loadError && (
            <div className="panel-message">
              <Alert message={loadError} />
              <Button onClick={() => setRetry((value) => value + 1)}>
                Try again
              </Button>
            </div>
          )}
          {result &&
            (result.items.length === 0 ? (
              <EmptyState>
                <strong>
                  {debouncedSearch.trim()
                    ? "No products found"
                    : "No products available"}
                </strong>
                <p>
                  {debouncedSearch.trim()
                    ? "Try a different search."
                    : "There are no products on this page."}
                </p>
              </EmptyState>
            ) : (
              <div className="product-list">
                {result.items.map((product) => {
                  const unavailable =
                    product.inStock === 0 &&
                    !product.allowSellingWhenOutOfStock;
                  return (
                    <div className="product-row" key={product.id}>
                      <div className="product-icon" aria-hidden="true">
                        <span>
                          {product.category === "electronics"
                            ? "◈"
                            : product.category === "furniture"
                              ? "▧"
                              : "◇"}
                        </span>
                        {product.imageUrl && (
                          <img
                            key={product.imageUrl}
                            src={product.imageUrl}
                            alt=""
                            width={46}
                            height={46}
                            loading="lazy"
                            decoding="async"
                            onError={(event) => {
                              event.currentTarget.hidden = true;
                              console.warn(
                                "A product image could not be loaded.",
                              );
                            }}
                          />
                        )}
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
                            ? formatMoney(product.priceList.gbpMinor, "GBP")
                            : "GBP unavailable"}
                        </div>
                        <div className="price-secondary">
                          {product.priceList.eurMinor !== null
                            ? formatMoney(product.priceList.eurMinor, "EUR")
                            : "EUR unavailable"}
                        </div>
                        <Button
                          size="small"
                          className={
                            selection[product.id] ? "button--selected" : ""
                          }
                          onClick={() => toggle(product)}
                          disabled={unavailable && !selection[product.id]}
                        >
                          {selection[product.id]
                            ? "Remove"
                            : unavailable
                              ? "Unavailable"
                              : "+ Add"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          {result && (
            <Pagination
              page={page}
              hasMore={result.hasMore}
              totalPages={Math.ceil(result.total / result.pageSize)}
              pageLimit={10_000}
              range={{ pageSize: result.pageSize, totalItems: result.total }}
              onChange={setPage}
            />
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
            {error && !pendingOrder && <Alert message={error} />}
            <Button type="submit" variant="primary" wide loading={busy}>
              {busy ? "Creating order…" : "Create and review order"}
            </Button>
            <p className="field-note">
              The server calculates the final discount, VAT and total. Creating
              an order reserves stock.
            </p>
          </div>
        </form>
      </div>
      <ConfirmationModal
        isOpen={pendingOrder !== null}
        title="Create this order?"
        message="Please confirm that you want to create this order with the products and quantities selected. The server-calculated totals will be available for review after creation."
        cancelLabel="Cancel"
        confirmLabel="Confirm"
        loading={busy}
        onCancel={() => {
          if (!submitting.current) setPendingOrder(null);
        }}
        onConfirm={() => void confirmOrder()}
      >
        {pendingOrder && (
          <div className="confirmation-modal__summary">
            <p>Customer: {pendingOrder.input.customerEmail}</p>
            {pendingOrder.input.couponCode && (
              <p>Coupon: {pendingOrder.input.couponCode}</p>
            )}
            <ul>
              {pendingOrder.lines.map((line) => (
                <li key={line.id}>
                  {line.name} × {line.quantity}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <Alert message={error} />}
      </ConfirmationModal>
    </>
  );
}
