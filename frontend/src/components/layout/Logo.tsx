import { cn } from "@/lib/utils";

/** PCB mark: a chip with traces. Also used as the favicon (public/favicon.svg). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-9 shrink-0", className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <g
        fill="none"
        className="stroke-primary-foreground"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="11" y="11" width="10" height="10" rx="2" />
        <path d="M16 11V6M16 26v-5M11 16H6M26 16h-5M8 8l3 3M24 24l-3-3" />
      </g>
      <circle cx="16" cy="16" r="1.6" className="fill-primary-foreground" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <LogoMark />
      <div className="min-w-0 leading-tight">
        <p className="font-display text-base font-semibold text-foreground">PCB Inspector</p>
        <p className="text-xs text-muted-foreground">Visual Defect Analysis</p>
      </div>
    </div>
  );
}
