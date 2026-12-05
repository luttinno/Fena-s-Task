import { Audio } from "react-loader-spinner";

export function LoadingState({
  label = "Loading",
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <span
      className={compact ? "loading loading--compact" : "loading"}
      role="status"
      aria-label={label}
    >
      <Audio
        height={compact ? 16 : 32}
        width={compact ? 16 : 32}
        color="currentColor"
        ariaLabel={label}
        visible
      />
      {!compact && <span>{label}</span>}
    </span>
  );
}
