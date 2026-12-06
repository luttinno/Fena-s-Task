import { useEffect, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { LoadingState } from "../../components/ui/LoadingState";
import { Pagination } from "../../components/ui/Pagination";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { listOrders } from "./orders.api";
import type { OrderPage, OrderStatus } from "../../types/orders";
import { formatDate, formatMoney, getErrorMessage } from "../../utils/format";

const statusLabels: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  paid: "Paid",
  payment_failed: "Payment failed",
  expired: "Expired",
  refunded: "Refunded",
};

export function OrdersPage({
  onCreateOrder,
  onOpenOrder,
}: {
  onCreateOrder: () => void;
  onOpenOrder: (id: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<OrderPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResult(null);
    listOrders(page, pageSize, debouncedSearch, status, controller.signal)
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
        if (!controller.signal.aborted) setError(getErrorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, pageSize, debouncedSearch, status, retry]);

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Orders</h1>
          <p className="subtitle">Manage and keep track of your orders.</p>
        </div>
        <Button variant="primary" onClick={onCreateOrder}>
          + Create order
        </Button>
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
              className="filter-select cursor-pointer font-medium"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option className="bg-white text-slate-700" value="">
                All statuses
              </option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option
                  className="bg-white text-slate-700"
                  value={value}
                  key={value}
                >
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="order-page-size">
            <select
              aria-label="Orders per page"
              className="filter-select cursor-pointer font-medium"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
            >
              <option className="bg-white text-slate-700" value={5}>
                5
              </option>
              <option className="bg-white text-slate-700" value={10}>
                10
              </option>
              <option className="bg-white text-slate-700" value={20}>
                20
              </option>
            </select>
          </label>
        </div>
        {loading && (
          <EmptyState>
            <LoadingState label="Loading orders" />
          </EmptyState>
        )}
        {error && (
          <div className="panel-message">
            <Alert message={error} />
            <Button onClick={() => setRetry((value) => value + 1)}>
              Try again
            </Button>
          </div>
        )}
        {result &&
          (result.items.length === 0 ? (
            <EmptyState>
              <strong>No orders found</strong>
              <p>Try a different search or create your first order.</p>
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>ORDER</th>
                    <th>DATE</th>
                    <th>CUSTOMER EMAIL</th>
                    <th>STATUS</th>
                    <th className="align-right">TOTAL</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((order) => (
                    <tr key={order.id} data-status={order.status}>
                      <td>
                        <button
                          className="p-0 border-0 bg-transparent text-[#536074] font-semibold text-left order-id"
                          onClick={() => onOpenOrder(order.id)}
                        >
                          #{order.id}
                        </button>
                      </td>
                      <td>{formatDate(order.createdAt)}</td>
                      <td>{order.customerEmail}</td>
                      <td className="pl-0!">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="align-right strong">
                        {formatMoney(order.totalMinor, order.currency)}
                      </td>
                      <td>
                        <button
                          className="text-link"
                          onClick={() => onOpenOrder(order.id)}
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
          <Pagination
            page={page}
            hasMore={result.hasMore}
            totalPages={Math.ceil(result.total / result.pageSize)}
            pageLimit={10_000}
            onChange={setPage}
          />
        )}
      </section>
    </>
  );
}
