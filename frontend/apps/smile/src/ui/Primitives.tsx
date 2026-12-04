import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import * as RadixTabs from "@radix-ui/react-tabs";
import { Icon, type IconName } from "./Icon";

export type ButtonVariant = "default" | "primary" | "soft" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: IconName;
  iconSize?: number;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "default", size = "md", loading = false, icon, iconSize = 16, className = "", disabled, children, type = "button", ...rest },
  ref,
) {
  const cls = [
    "btn",
    variant !== "default" ? variant : "",
    size === "sm" ? "small" : size === "lg" ? "lg" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {icon && <Icon name={icon} size={iconSize} />}
      {children}
    </button>
  );
});

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: "default" | "cream" | "rose" | "peach" | "lavender" | "subtle";
  padded?: boolean;
}

export function Card({ tone = "default", padded = true, className = "", children, ...rest }: CardProps) {
  const cls = ["card", `ui-card-${tone}`, !padded ? "ui-card-flush" : "", className].filter(Boolean).join(" ");
  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  );
}

export function Badge({
  tone = "soft",
  icon,
  children,
  className = "",
}: {
  tone?: "soft" | "rose" | "lavender" | "peach" | "sage" | "ok" | "warn";
  icon?: IconName;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`pill ui-badge-${tone} ${className}`.trim()}>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

export function SkeletonCard({ height = 110, className = "" }: { height?: number; className?: string }) {
  return <div className={`lib-skeleton ${className}`.trim()} style={{ height }} aria-hidden="true" />;
}

export function EmptyState({
  icon = "sparkles",
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="lib-empty">
      <Icon name={icon} size={22} className="ui-empty-icon" />
      {title && <strong className="ui-empty-title">{title}</strong>}
      <p className="ui-empty-msg">{message}</p>
      {actionLabel && onAction && (
        <Button size="sm" variant="soft" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon?: IconName;
  count?: number;
}

export function PillTabs<T extends string>({
  value,
  onChange,
  options,
  label,
  className = "",
}: {
  value: T;
  onChange: (next: T) => void;
  options: readonly TabOption<T>[];
  label: string;
  className?: string;
}) {
  return (
    <RadixTabs.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <RadixTabs.List className={`chips ${className}`.trim()} aria-label={label}>
        {options.map((opt) => (
          <RadixTabs.Trigger key={opt.id} value={opt.id} className={value === opt.id ? "chip on" : "chip"}>
            {opt.icon && <Icon name={opt.icon} size={14} />}
            <span>{opt.label}</span>
            {typeof opt.count === "number" && <span className="ui-tab-count">({opt.count})</span>}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
    </RadixTabs.Root>
  );
}
