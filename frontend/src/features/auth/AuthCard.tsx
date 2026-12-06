import { Link } from "@tanstack/react-router";
import { ArrowLeft, ClipboardCheck, Play, UploadCloud } from "lucide-react";
import type { ReactNode } from "react";

import boardCloseup from "@/assets/inspection-board-closeup.webp";
import { Panel } from "@/components/common/Panel";
import { Brand } from "@/components/layout/Logo";
import { CircuitBackdrop } from "@/features/landing/CircuitBackdrop";
import { VISUAL_ONLY_NOTE } from "@/lib/inspections/status";

const POINTS = [
  { icon: UploadCloud, text: "Upload a photograph of a bare board" },
  { icon: Play, text: "Run visual defect detection" },
  { icon: ClipboardCheck, text: "Review every predicted defect" },
] as const;

/** Shared frame for sign-in and registration: form on one side, board imagery on the other. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <main className="relative isolate flex items-center justify-center overflow-hidden px-4 py-10">
        <CircuitBackdrop className="-z-10 opacity-40" />
        <div data-anim className="animate-fade-up w-full max-w-md">
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link to="/" aria-label="PCB Inspector home" className="rounded-lg">
              <Brand />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Home
            </Link>
          </div>
          <Panel data-spotlight className="spotlight p-6 shadow-lift sm:p-8">
            <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            <div className="mt-6">{children}</div>
          </Panel>
          {footer ? (
            <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>
          ) : null}
        </div>
      </main>

      <aside className="relative isolate hidden overflow-hidden bg-brand-deep lg:block">
        <img
          src={boardCloseup}
          alt=""
          width={1086}
          height={1448}
          fetchPriority="high"
          data-anim
          className="animate-slow-zoom absolute inset-0 -z-20 size-full object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-brand-deep via-brand-deep/55 to-brand-deep/10" />
        <div
          data-anim
          aria-hidden="true"
          className="animate-scan-vertical absolute inset-x-0 h-0.5 bg-brand-glow shadow-[0_0_28px_8px_var(--brand-glow)]"
        />
        <div className="absolute inset-x-0 bottom-0 p-10 xl:p-14">
          <p className="font-display text-3xl leading-tight font-semibold text-balance text-brand-deep-foreground xl:text-4xl">
            See what the model sees on your board.
          </p>
          <ul className="mt-6 space-y-3">
            {POINTS.map(({ icon: Icon, text }, index) => (
              <li
                key={text}
                data-anim
                className="animate-fade-up flex items-center gap-3 text-base text-brand-deep-foreground/90"
                style={{ animationDelay: `${300 + index * 140}ms` }}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-brand-deep-foreground/25 bg-brand-deep-foreground/10 backdrop-blur-sm">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-md text-xs text-brand-deep-foreground/70">{VISUAL_ONLY_NOTE}</p>
        </div>
      </aside>
    </div>
  );
}
