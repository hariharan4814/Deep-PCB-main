import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ClipboardCheck,
  History,
  Layers,
  LogIn,
  Play,
  ScanSearch,
  ShieldCheck,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";
import { useEffect } from "react";

import heroBoard from "@/assets/landing-hero-board.webp";
import boardCloseup from "@/assets/inspection-board-closeup.webp";
import { Brand } from "@/components/layout/Logo";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthProvider";
import { redirectIfSignedIn } from "@/features/auth/guard";
import { CircuitBackdrop } from "@/features/landing/CircuitBackdrop";
import { DefectGlyph } from "@/features/landing/DefectGlyph";
import { InspectionIllustration } from "@/features/landing/InspectionIllustration";
import { DEFECT_LABELS, VISUAL_ONLY_NOTE } from "@/lib/inspections/status";
import { DEFECT_CLASSES, type DefectClass } from "@/lib/inspections/types";
import { pageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Visual Defect Analysis",
      "Upload a PCB board photograph, run KerasCV CPU defect localization, compare with an aligned reference, and review findings.",
    ),
  beforeLoad: redirectIfSignedIn,
  component: LandingPage,
});

const STEPS: ReadonlyArray<{ title: string; text: string; icon: LucideIcon }> = [
  {
    title: "Upload board & reference",
    text: "Submit a 640 × 640 JPEG tested board image, an optional aligned reference image, and a batch identifier.",
    icon: UploadCloud,
  },
  {
    title: "Detect defects on CPU",
    text: "Django runs KerasCV YOLOv8 inference on the exact uploaded bytes and saves immutable findings.",
    icon: Play,
  },
  {
    title: "Compare, review & report",
    text: "Inspect zoomed regions side by side, record confirm/reject/correct decisions, and print the inspection report.",
    icon: ClipboardCheck,
  },
];

const DEFECT_NOTES: Record<DefectClass, string> = {
  open: "A trace that is broken along its length.",
  short: "Copper bridging two traces that should be separate.",
  mousebite: "A bite-shaped notch in the edge of a trace.",
  spur: "A stray sliver of copper sticking out from a trace.",
  copper: "Leftover copper where the board should be clear.",
  "pin-hole": "A small hole inside a copper area.",
};

const FEATURES: ReadonlyArray<{ title: string; text: string; icon: LucideIcon }> = [
  {
    title: "Aligned reference comparison",
    text: "View the tested board with interactive SVG boxes and compare zoomed defect crops against an aligned reference.",
    icon: Layers,
  },
  {
    title: "Selectable defect boxes",
    text: "Pick a row in the findings table to highlight its box on the board, or click a box on the board.",
    icon: ScanSearch,
  },
  {
    title: "Immutable audit trail",
    text: "Confirm, reject, or correct predictions with comments while preserving the model's original output.",
    icon: ClipboardCheck,
  },
  {
    title: "History & printable reports",
    text: "Filter saved inspections by batch identifier, reopen any inspection, and open the printable HTML report.",
    icon: History,
  },
];

function LandingPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) {
      void navigate({ to: "/overview", replace: true });
    }
  }, [isAuthenticated, navigate]);

  return (
    <div className="min-h-screen bg-background">
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Brand className="min-w-0" />
          <nav aria-label="Account" className="flex shrink-0 items-center gap-2">
            <Link to="/login" className={buttonVariants()}>
              <LogIn aria-hidden="true" />
              Reviewer sign in
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section data-pointer-glow className="relative isolate overflow-hidden">
          <img
            src={heroBoard}
            alt=""
            width={1672}
            height={940}
            fetchPriority="high"
            data-anim
            className="animate-slow-zoom absolute inset-0 -z-20 size-full object-cover"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-r from-background via-background/90 to-background/20 lg:via-background/75 lg:to-transparent" />
          <div aria-hidden="true" className="pointer-glow -z-10" />
          <div className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-linear-to-t from-background to-transparent" />

          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-28 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:pt-36 lg:pb-28">
            <div className="min-w-0">
              <p
                data-anim
                className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-primary/25 bg-card/80 px-3 py-1 text-xs font-medium text-accent-foreground backdrop-blur-sm"
              >
                <ScanSearch className="size-3.5" aria-hidden="true" />
                AI-Based Visual Inspection and Defect Localization for PCBs
              </p>
              <h1
                data-anim
                className="animate-fade-up mt-5 text-4xl leading-[1.08] font-semibold text-balance text-foreground sm:text-5xl lg:text-6xl"
                style={{ animationDelay: "90ms" }}
              >
                Localize visible PCB defects with{" "}
                <span className="text-primary">verified review</span>
              </h1>
              <p
                data-anim
                className="animate-fade-up mt-5 max-w-xl text-base text-foreground/80 sm:text-lg"
                style={{ animationDelay: "180ms" }}
              >
                Upload a bare PCB board image, run KerasCV defect detection on the Django backend,
                compare against an aligned reference, and record reviewer decisions.
              </p>
              <div
                data-anim
                className="animate-fade-up mt-8 flex flex-wrap items-center gap-3"
                style={{ animationDelay: "270ms" }}
              >
                <Link
                  to="/login"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "group btn-shine h-12 px-6 text-base shadow-lift",
                  )}
                >
                  Reviewer sign in
                  <ArrowRight
                    className="transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </Link>
              </div>
              <p
                data-anim
                className="animate-fade-up mt-6 flex max-w-xl items-start gap-2 text-sm text-muted-foreground"
                style={{ animationDelay: "360ms" }}
              >
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {VISUAL_ONLY_NOTE}
              </p>
            </div>

            <div data-anim className="animate-fade-up min-w-0" style={{ animationDelay: "320ms" }}>
              <div data-tilt className="tilt">
                <figure
                  data-anim
                  className="animate-float-slow rounded-2xl border border-border bg-card p-3 shadow-lift"
                >
                  <InspectionIllustration />
                  <figcaption className="px-2 pt-3 pb-1 text-xs text-muted-foreground">
                    Illustration of the idea, not an actual inspection result.
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow */}
        <section
          aria-labelledby="workflow-heading"
          className="relative isolate mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20"
        >
          <div
            aria-hidden="true"
            className="dot-grid absolute inset-x-0 top-8 -z-10 h-56 mask-b-from-20% opacity-70"
          />
          <div className="reveal-on-scroll max-w-2xl">
            <p className="text-sm font-medium text-primary">How it works</p>
            <h2
              id="workflow-heading"
              className="mt-2 text-3xl font-semibold text-foreground sm:text-4xl"
            >
              Three steps from board upload to inspection report
            </h2>
          </div>
          <ol className="relative mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map(({ title, text, icon: Icon }, index) => (
              <li
                key={title}
                data-spotlight
                className="group reveal-on-scroll hover-lift spotlight rounded-2xl border border-border bg-card p-6 shadow-panel"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="font-display text-sm font-semibold text-muted-foreground">
                    Step {index + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-foreground">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Defect classes */}
        <section
          aria-labelledby="defects-heading"
          className="relative isolate overflow-hidden border-y border-border bg-card"
        >
          <CircuitBackdrop className="-z-10 opacity-25" />
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <div className="reveal-on-scroll max-w-2xl">
              <p className="text-sm font-medium text-primary">What it looks for</p>
              <h2
                id="defects-heading"
                className="mt-2 text-3xl font-semibold text-foreground sm:text-4xl"
              >
                Six PCB defect classes
              </h2>
              <p className="mt-3 text-base text-muted-foreground">
                Each prediction is drawn on the board in its own colour and always named, so colour
                is never the only clue.
              </p>
            </div>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DEFECT_CLASSES.map((defectClass) => (
                <li
                  key={defectClass}
                  data-spotlight
                  className="group reveal-on-scroll hover-lift spotlight flex items-center gap-4 rounded-2xl border border-border bg-background/80 p-4 backdrop-blur-sm"
                >
                  <div className="flex shrink-0 items-center justify-center rounded-xl border border-border bg-card px-1 transition-transform duration-300 group-hover:scale-110">
                    <DefectGlyph defectClass={defectClass} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-foreground">
                      {DEFECT_LABELS[defectClass]}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {DEFECT_NOTES[defectClass]}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Features */}
        <section
          aria-labelledby="features-heading"
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20"
        >
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <div className="group reveal-on-scroll relative overflow-hidden rounded-3xl shadow-lift">
              <img
                src={boardCloseup}
                alt="Close-up of a bare green circuit board under an inspection light"
                width={1086}
                height={1448}
                loading="lazy"
                className="aspect-4/5 w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
              />
              <div
                data-anim
                aria-hidden="true"
                className="animate-scan-vertical absolute inset-x-0 h-0.5 bg-brand-glow shadow-[0_0_24px_6px_var(--brand-glow)]"
              />
            </div>
            <div className="min-w-0">
              <div className="reveal-on-scroll">
                <p className="text-sm font-medium text-primary">Inside the app</p>
                <h2
                  id="features-heading"
                  className="mt-2 text-3xl font-semibold text-foreground sm:text-4xl"
                >
                  Built for looking closely
                </h2>
              </div>
              <ul className="mt-8 grid gap-4 sm:grid-cols-2">
                {FEATURES.map(({ title, text, icon: Icon }) => (
                  <li
                    key={title}
                    data-spotlight
                    className="group reveal-on-scroll hover-lift spotlight rounded-2xl border border-border bg-card p-5 shadow-panel"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-colors duration-300 group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Call to action */}
        <section className="px-4 pb-16 sm:px-6 lg:pb-20">
          <div className="reveal-on-scroll relative isolate mx-auto max-w-6xl overflow-hidden rounded-3xl bg-brand-deep px-6 py-14 text-center sm:px-12">
            <img
              src={boardCloseup}
              alt=""
              width={1086}
              height={1448}
              loading="lazy"
              className="absolute inset-0 -z-20 size-full object-cover opacity-35"
            />
            <div className="absolute inset-0 -z-10 bg-linear-to-b from-brand-deep/70 to-brand-deep" />
            <h2 className="mx-auto max-w-2xl text-3xl font-semibold text-balance text-brand-deep-foreground sm:text-4xl">
              Ready to inspect a PCB?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-base text-brand-deep-foreground/80">
              Sign in with your Django reviewer account to upload a board, inspect detections, and
              save reviews.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/login"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "lg" }),
                  "group btn-shine h-12 bg-card px-6 text-base text-accent-foreground hover:bg-card/90",
                )}
              >
                Reviewer sign in
                <ArrowRight
                  className="transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Brand />
          <p>AI-Based Visual Inspection and Defect Localization for Printed Circuit Boards</p>
        </div>
      </footer>
    </div>
  );
}
