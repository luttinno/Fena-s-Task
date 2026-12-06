import type { OrderStatus } from "../../types/orders";

const statusLabels: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  paid: "Paid",
  payment_failed: "Payment failed",
  expired: "Expired",
  refunded: "Refunded",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`badge badge--${status}`}>
      <span aria-hidden="true">●</span>{" "}
      {Object.hasOwn(statusLabels, status)
        ? statusLabels[status]
        : "Unknown status"}
    </span>
  );
}
