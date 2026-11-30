import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  inverted = false,
  label = "Maison Noura",
}: {
  className?: string;
  inverted?: boolean;
  label?: string;
}) {
  return (
    <Link
      to="/"
      className={cn(
        "inline-flex items-center whitespace-nowrap font-display text-xl font-extrabold uppercase tracking-[-0.03em] sm:text-[26px]",
        inverted ? "text-white" : "text-black",
        className,
      )}
      aria-label={label}
    >
      {label}
    </Link>
  );
}
