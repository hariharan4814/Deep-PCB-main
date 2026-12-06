import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  History,
  Layers,
  Play,
  Plus,
  RefreshCw,
  UploadCloud,
  WifiOff,
  type LucideIcon,
} from "lucide-react";

import { ErrorNotice } from "@/components/common/ErrorNotice";
import { Spinner, ToneBadge } from "@/components/common/Indeterminate";
import { Panel, PanelHeader } from "@/components/common/Panel";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/AuthProvider";
import { InspectionTable, InspectionTableSkeleton } from "@/features/inspections/InspectionTable";
import { getHealth, listInspections } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/inspections/query-keys";
import { DETECTOR_LABELS, VISUAL_ONLY_NOTE } from "@/lib/inspections/status";
import type { DetectorId } from "@/lib/inspections/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/overview")({
  head: () =>
    pageHead(
      "Overview",
      "Backend connectivity, KerasCV and Ultralytics detector availability, and recent PCB inspections.",
    ),
  component: OverviewPage,
});

const WORKFLOW: ReadonlyArray<{ title: string; text: string; icon: LucideIcon }> = [
  {
    title: "Upload board & reference",
    text: "Select KerasCV (640 × 640 JPEG), upload the tested board, and optionally attach an aligned reference.",
    icon: UploadCloud,
  },
  {
    title: "CPU inference & overlay",
    text: "Inspect predicted defect boxes drawn in native pixel coordinates over the display image.",
    icon: Play,
  },
  {
    title: "Review & printable report",
    text: "Zoom in side by side, confirm/reject/correct predictions, and open the printable HTML report.",
    icon: ClipboardCheck,
  },
];

function DetectorStatusCard({ detector }: { detector: DetectorId }) {
  const query = useQuery({
    queryKey: queryKeys.health(detector),
    queryFn: ({ signal }) => getHealth(detector, signal),
    staleTime: 0,
  });

  const info = query.data?.detector;
  const settings = info?.model?.settings;

  return (
    <div className="rounded-lg border border-border bg-background/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{DETECTOR_LABELS[detector]}</h3>
        {query.isPending ? (
          <ToneBadge tone="neutral">
            <Spinner />
            Checking
          </ToneBadge>
        ) : query.isError ? (
          <ToneBadge tone="danger">
            <WifiOff aria-hidden="true" />
            Unreachable
          </ToneBadge>
        ) : info?.available ? (
          <ToneBadge tone="success">
            <CheckCircle2 aria-hidden="true" />
            Available ({info.state})
          </ToneBadge>
        ) : (
          <ToneBadge tone="warning">
            <AlertCircle aria-hidden="true" />
            Unavailable
          </ToneBadge>
        )}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {query.isPending
          ? `Checking ${DETECTOR_LABELS[detector]} runtime…`
          : query.isError
            ? "Could not query detector health."
            : info?.available
              ? `${info.model?.filename ?? "Model ready"}${
                  settings
                    ? ` · imgsz ${settings.imgsz ?? "—"} · conf ${settings.conf ?? "—"} · IoU ${settings.iou ?? "—"}`
                    : ""
                }`
              : (info?.message ?? "Model unavailable.")}
      </p>
    </div>
  );
}

function OverviewPage() {
  const { username } = useAuth();

  const kerasHealth = useQuery({
    queryKey: queryKeys.health("keras"),
    queryFn: ({ signal }) => getHealth("keras", signal),
    staleTime: 0,
  });

  const ultraHealth = useQuery({
    queryKey: queryKeys.health("ultralytics"),
    queryFn: ({ signal }) => getHealth("ultralytics", signal),
    staleTime: 0,
  });

  const allQuery = useQuery({
    queryKey: queryKeys.inspectionList({}),
    queryFn: ({ signal }) => listInspections({}, signal),
  });

  const recent = allQuery.data?.results.slice(0, 5) ?? [];
  const backendReachable = kerasHealth.data?.backend === "ok" || ultraHealth.data?.backend === "ok";
  const checkingAny = kerasHealth.isFetching || ultraHealth.isFetching;
  const bothError = kerasHealth.isError && ultraHealth.isError;

  const refreshHealth = () => {
    void kerasHealth.refetch();
    void ultraHealth.refetch();
  };

  return (
    <>
      <PageHeader
        title={username ? `Welcome, ${username}` : "Overview"}
        description="Upload a bare PCB photograph, run CPU defect detection, and review findings."
        actions={
          <>
            <Link to="/inspections" className={buttonVariants({ variant: "outline" })}>
              <History aria-hidden="true" />
              View history
            </Link>
            <Link to="/inspections/new" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              New inspection
            </Link>
          </>
        }
      />

      <div className="space-y-6">
        <Panel className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold text-foreground">
                  Backend &amp; detector status
                </h2>
                {kerasHealth.isPending && ultraHealth.isPending ? (
                  <ToneBadge tone="neutral">
                    <Spinner />
                    Checking
                  </ToneBadge>
                ) : bothError ? (
                  <ToneBadge tone="danger">
                    <WifiOff aria-hidden="true" />
                    Backend unreachable
                  </ToneBadge>
                ) : backendReachable ? (
                  <ToneBadge tone="success">
                    <CheckCircle2 aria-hidden="true" />
                    Django backend reachable
                  </ToneBadge>
                ) : (
                  <ToneBadge tone="warning">
                    <AlertCircle aria-hidden="true" />
                    Status unknown
                  </ToneBadge>
                )}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Backend connectivity and individual detector availability are reported separately
                below.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={refreshHealth}
              disabled={checkingAny}
            >
              <RefreshCw className={checkingAny ? "animate-spin" : undefined} aria-hidden="true" />
              Check again
            </Button>
          </div>
          {bothError ? (
            <ErrorNotice
              error={kerasHealth.error ?? ultraHealth.error}
              onRetry={refreshHealth}
              retrying={checkingAny}
              className="mt-4"
            />
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <DetectorStatusCard detector="keras" />
              <DetectorStatusCard detector="ultralytics" />
            </div>
          )}
        </Panel>

        <section aria-label="Inspection summary" className="grid gap-4 sm:grid-cols-2">
          <Panel data-spotlight className="hover-lift spotlight p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">Total saved inspections</p>
              <Layers className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <div className="mt-2 flex h-9 items-center">
              {allQuery.isPending ? (
                <Skeleton className="h-7 w-16" />
              ) : (
                <p className="font-display text-3xl font-semibold tabular-nums text-foreground">
                  {allQuery.isError || allQuery.data === undefined ? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">Unavailable</span>
                    </>
                  ) : (
                    allQuery.data.count
                  )}
                </p>
              )}
            </div>
          </Panel>

          <Panel data-spotlight className="hover-lift spotlight p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">Active default detector</p>
              <CheckCircle2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <div className="mt-2 flex h-9 items-center">
              <p className="font-display text-xl font-semibold text-foreground">
                KerasCV (640 × 640 JPEG)
              </p>
            </div>
          </Panel>
        </section>

        <Panel className="overflow-hidden">
          <PanelHeader
            title="Recent inspections"
            description="Newest saved inspections across the shared Django database."
            actions={
              <Link to="/inspections" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                All inspections
                <ArrowRight aria-hidden="true" />
              </Link>
            }
          />
          {allQuery.isPending ? (
            <InspectionTableSkeleton rows={3} />
          ) : allQuery.isError ? (
            <div className="p-5">
              <ErrorNotice
                error={allQuery.error}
                title="Unable to load inspections"
                onRetry={() => void allQuery.refetch()}
                retrying={allQuery.isFetching}
              />
            </div>
          ) : recent.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <ClipboardList className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-foreground">No inspections yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Upload a board photograph to run your first inspection.
              </p>
              <Link to="/inspections/new" className={buttonVariants({ className: "mt-4" })}>
                <Plus aria-hidden="true" />
                New inspection
              </Link>
            </div>
          ) : (
            <InspectionTable inspections={recent} />
          )}
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-foreground">How it works</h2>
          <ol className="mt-4 grid gap-4 md:grid-cols-3">
            {WORKFLOW.map(({ title, text, icon: Icon }, index) => (
              <li
                key={title}
                className="group flex gap-3 rounded-lg border border-border p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {index + 1}. {title}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-muted-foreground">{VISUAL_ONLY_NOTE}</p>
        </Panel>
      </div>
    </>
  );
}
