import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/** Indeterminate bar: used when the server reports no progress figure. */
export function IndeterminateBar({ label, className }: { label: string; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-busy="true"
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-primary/15", className)}
    >
      <div className="h-full w-2/5 rounded-full bg-primary animate-indeterminate" />
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} aria-hidden="true" />;
}

export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: "neutral" | "info" | "success" | "danger" | "warning";
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: "border-neutral/20 bg-neutral-soft text-neutral",
    info: "border-info/20 bg-info-soft text-info",
    success: "border-success/20 bg-success-soft text-success",
    danger: "border-danger/20 bg-danger-soft text-danger",
    warning: "border-warning/25 bg-warning-soft text-warning",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
