import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type AdminTone =
  "primary" | "success" | "warning" | "danger" | "info" | "violet" | "neutral";

const TONE_ICON: Record<AdminTone, string> = {
  primary: "bg-primary-soft text-primary ring-1 ring-primary/15",
  success: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80",
  warning: "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80",
  danger: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80",
  info: "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80",
  violet: "bg-violet-50 text-violet-700 ring-1 ring-violet-200/80",
  neutral: "bg-muted text-muted-foreground ring-1 ring-border",
};

const TONE_VALUE: Record<AdminTone, string> = {
  primary: "text-foreground",
  success: "text-emerald-700",
  warning: "text-amber-700",
  danger: "text-rose-700",
  info: "text-sky-700",
  violet: "text-violet-700",
  neutral: "text-foreground",
};

const TONE_PILL: Record<AdminTone, { bg: string; dot: string }> = {
  primary: { bg: "bg-primary-soft text-primary border-primary/20", dot: "bg-primary" },
  success: { bg: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "bg-emerald-500" },
  warning: { bg: "bg-amber-50 text-amber-900 border-amber-200", dot: "bg-amber-500" },
  danger: { bg: "bg-rose-50 text-rose-800 border-rose-200", dot: "bg-rose-500" },
  info: { bg: "bg-sky-50 text-sky-800 border-sky-200", dot: "bg-sky-500" },
  violet: { bg: "bg-violet-50 text-violet-800 border-violet-200", dot: "bg-violet-500" },
  neutral: { bg: "bg-muted text-muted-foreground border-border", dot: "bg-muted-foreground/60" },
};

export function AdminKpiCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "primary",
  to,
  onClick,
  active = false,
  badge,
  className,
}: {
  icon?: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  tone?: AdminTone;
  to?: string;
  onClick?: () => void;
  active?: boolean;
  badge?: ReactNode;
  className?: string;
}) {
  const inner = (
    <div
      className={cn(
        "group relative flex h-full flex-col justify-between rounded-xl border bg-card p-4 shadow-card transition-all",
        (to || onClick) &&
          "cursor-pointer hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md",
        active && "border-primary bg-primary-soft/40 ring-2 ring-primary/20",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span
            className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", TONE_ICON[tone])}
          >
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <p
          className={cn(
            "font-display text-2xl font-bold tracking-tight tabular-nums",
            TONE_VALUE[tone],
          )}
        >
          {value}
        </p>
        {badge}
      </div>
      {(hint || to) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{hint ?? ""}</span>
          {to && (
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary group-hover:opacity-100" />
          )}
        </div>
      )}
    </div>
  );

  if (to) {
    return (
      <Link to={to as never} className="block h-full">
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="block h-full w-full text-start">
        {inner}
      </button>
    );
  }
  return inner;
}

export function AdminSectionCard({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className,
  contentClassName,
  noPadding = false,
}: {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  noPadding?: boolean;
}) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card shadow-card", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/20 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {Icon && (
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                <Icon className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>}
              {description && (
                <p className="truncate text-xs text-muted-foreground">{description}</p>
              )}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!noPadding && "p-5", contentClassName)}>{children}</div>
    </section>
  );
}

export function AdminFilterBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border bg-card p-3 shadow-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AdminStatusPill({
  label,
  tone = "neutral",
  icon: Icon,
  pulse = false,
  className,
}: {
  label: string;
  tone?: AdminTone;
  icon?: LucideIcon;
  pulse?: boolean;
  className?: string;
}) {
  const style = TONE_PILL[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        style.bg,
        className,
      )}
    >
      {Icon ? (
        <Icon className="h-3 w-3 shrink-0" />
      ) : (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", style.dot, pulse && "animate-pulse")}
        />
      )}
      {label}
    </span>
  );
}
