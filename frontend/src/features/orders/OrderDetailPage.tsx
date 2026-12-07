import { useEffect, useRef, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { ConfirmationModal } from "../../components/ui/ConfirmationModal";
import { EmptyState } from "../../components/ui/EmptyState";
import { LoadingState } from "../../components/ui/LoadingState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { attemptPayment, getOrder, requestRefund } from "./orders.api";
import type { Order } from "../../types/orders";
import { formatDate, formatMoney, getErrorMessage } from "../../utils/format";
import { notifyError, notifySuccess } from "../../services/notifications";

type PaymentOutcome = "succeeded" | "failed";
type OrderAction = PaymentOutcome | "refund";

export function OrderDetailPage({
  id,
  onBack,
}: {
  id: string;
  onBack: () => void;
}) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const busyRef = useRef(false);
  const keys = useRef<Partial<Record<PaymentOutcome, string>>>({});
  const isRefundOpen =
    refundOrderId === id &&
    order?.id === id &&
    order?.status === "paid" &&
    order.paymentStatus === "succeeded";

  useEffect(() => {
    setRefundOrderId(null);
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getOrder(id, controller.signal)
      .then(setOrder)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(getErrorMessage(cause));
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
      15_000,
    );
    return () => window.clearInterval(timer);
  }, [order?.status]);

  async function act(action: OrderAction) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      if (action === "refund") {
        await requestRefund(id);
        setRefundOrderId(null);
        const message = "Full refund completed successfully (simulation).";
        setNotice(message);
        notifySuccess(message);
      } else {
        const key = keys.current[action] ?? crypto.randomUUID();
        keys.current[action] = key;
        const result = await attemptPayment(id, action, key);
        if (result.payment.status === "succeeded") {
          const message = "Payment succeeded (simulation).";
          setNotice(message);
          notifySuccess(message);
        } else {
          const message =
            result.payment.status === "failed"
              ? "Payment failed (simulation). This order cannot be retried."
              : result.payment.status === "refunded"
                ? "This payment has already been refunded."
                : "Payment status could not be confirmed. Refresh the order.";
          setActionError(message);
          notifyError(message);
        }
      }
    } catch (cause) {
      const message = getErrorMessage(cause);
      setActionError(message);
      if (action !== "refund") notifyError(message);
    } finally {
      busyRef.current = false;
      setBusy(false);
      setRevision((value) => value + 1);
    }
  }

  return (
    <>
      <button className="back-link" onClick={onBack}>
        ← All orders
      </button>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ORDER DETAILS</p>
          <h1>
            Order <span className="detail-id">#{id}</span>
          </h1>
          {order && (
            <p className="subtitle">Created {formatDate(order.createdAt)}</p>
          )}
        </div>
        {order && <StatusBadge status={order.status} />}
      </div>
      {notice && <Alert message={notice} kind="success" />}
      {actionError && !isRefundOpen && <Alert message={actionError} />}
      {error && (
        <div className="notice-space">
          <Alert message={error} />
          <Button
            size="small"
            onClick={() => setRevision((value) => value + 1)}
          >
            Refresh order
          </Button>
        </div>
      )}
      {loading && !order && (
        <section className="panel">
          <EmptyState>
            <LoadingState label="Loading order" />
          </EmptyState>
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
                      <span>▧</span>
                      {item.imageUrl && (
                        <img
                          key={item.imageUrl}
                          src={item.imageUrl}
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
                      <h3>{item.productName}</h3>
                      <p>
                        {formatMoney(item.unitPriceMinor, order.currency)} ×{" "}
                        {item.quantity}
                      </p>
                    </div>
                    <strong>
                      {formatMoney(item.lineTotalMinor, order.currency)}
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
                  <span>
                    {formatMoney(order.subtotalMinor, order.currency)}
                  </span>
                </div>
                <div>
                  <span>
                    Discount{order.coupon ? ` (${order.coupon.code})` : ""}
                  </span>
                  <span>
                    −{formatMoney(order.discountMinor, order.currency)}
                  </span>
                </div>
                <div>
                  <span>VAT ({order.vatRateBasisPoints / 100}%)</span>
                  <span>{formatMoney(order.vatMinor, order.currency)}</span>
                </div>
                <div className="total-line">
                  <strong>Total</strong>
                  <strong>
                    {formatMoney(order.totalMinor, order.currency)}
                  </strong>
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
                      <strong>{formatDate(order.paymentExpiresAt)}</strong>
                      <p>
                        Expiration is managed by the server. Refresh for the
                        latest status.
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      wide
                      loading={busy}
                      disabled={loading || !!error}
                      onClick={() => void act("succeeded")}
                    >
                      {busy ? "Processing…" : "Simulate successful payment"}
                    </Button>
                    <Button
                      wide
                      disabled={busy || loading || !!error}
                      onClick={() => void act("failed")}
                    >
                      Simulate failed payment
                    </Button>
                    <p className="field-note">
                      A failed payment is final; create a new order to try
                      again.
                    </p>
                  </>
                ) : order.status === "paid" &&
                  order.paymentStatus === "succeeded" ? (
                  <Button
                    wide
                    loading={busy}
                    disabled={loading || !!error}
                    onClick={() => {
                      setActionError("");
                      setRefundOrderId(id);
                    }}
                  >
                    {busy ? "Processing…" : "Request full refund"}
                  </Button>
                ) : (
                  <p className="field-note">
                    {order.status === "expired"
                      ? "This order has expired and cannot be paid."
                      : order.status === "refunded"
                        ? "This order has already been refunded."
                        : "Payment is not available for this order."}
                  </p>
                )}
                <ConfirmationModal
                  isOpen={isRefundOpen}
                  title="Confirm refund"
                  message="Are you sure you want to issue a full refund for this order? This action cannot be undone."
                  cancelLabel="Cancel"
                  confirmLabel="Confirm"
                  variant="destructive"
                  loading={busy}
                  onCancel={() => {
                    if (!busyRef.current) setRefundOrderId(null);
                  }}
                  onConfirm={() => void act("refund")}
                >
                  {actionError && <Alert message={actionError} />}
                </ConfirmationModal>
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
