import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoadingState } from "./LoadingState";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger";
  size?: "medium" | "small";
  loading?: boolean;
  wide?: boolean;
  icon?: ReactNode;
};

export function Button({
  variant = "secondary",
  size = "medium",
  loading = false,
  wide = false,
  icon,
  className = "",
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  const classes = [
    "button",
    variant === "primary" && "button--primary",
    variant === "outline" && "button--outline",
    variant === "danger" && "button--danger",
    size === "small" && "button--small",
    wide && "button--wide",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...props}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading && <LoadingState label="Processing" compact />}
      {!loading && icon}
      {children}
    </button>
  );
}
