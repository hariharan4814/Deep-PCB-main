import { AlertTriangle, CheckCircle2, Info, XCircle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type NoticeTone = "info" | "success" | "warning" | "danger";

const TONES: Record<NoticeTone, { icon: LucideIcon; box: string; iconColor: string }> = {
  info: { icon: Info, box: "border-info/25 bg-info-soft", iconColor: "text-info" },
  success: {
    icon: CheckCircle2,
    box: "border-success/25 bg-success-soft",
    iconColor: "text-success",
  },
  warning: {
    icon: AlertTriangle,
    box: "border-warning/30 bg-warning-soft",
    iconColor: "text-warning",
  },
  danger: { icon: XCircle, box: "border-danger/25 bg-danger-soft", iconColor: "text-danger" },
};

export function Notice({
  tone = "info",
  title,
  children,
  actions,
  className,
  live = true,
}: {
  tone?: NoticeTone;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
  live?: boolean;
}) {
  const { icon: Icon, box, iconColor } = TONES[tone];
  return (
    <div
      role={live ? (tone === "danger" ? "alert" : "status") : undefined}
      className={cn(
        "flex gap-3 rounded-lg border px-4 py-3 text-sm text-foreground",
        box,
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconColor)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? (
          <div className={cn("space-y-1 break-words text-foreground/85", title && "mt-1")}>
            {children}
          </div>
        ) : null}
        {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
