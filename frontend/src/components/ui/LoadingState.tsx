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
        height={compact ? 16 : 40}
        width={compact ? 16 : 40}
        color="#3654c4"
        ariaLabel={label}
        visible
      />
      {!compact && <span>{label}</span>}
    </span>
  );
}
