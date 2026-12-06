import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, RefreshCw } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { CopyButton } from "@/components/common/CopyButton";
import { ErrorNotice } from "@/components/common/ErrorNotice";
import { IndeterminateBar, Spinner } from "@/components/common/Indeterminate";
import { Notice } from "@/components/common/Notice";
import { Panel, PanelHeader } from "@/components/common/Panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getInspectionReportUrl } from "@/lib/api/config";
import { getInspection } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { formatDateTime, formatDimensions, formatDurationSeconds } from "@/lib/inspections/format";
import { queryKeys } from "@/lib/inspections/query-keys";
import {
  MODEL_UNAVAILABLE_CODE,
  MODEL_UNAVAILABLE_MESSAGE,
  ZERO_DETECTION_MESSAGE,
  detectorLabel,
} from "@/lib/inspections/status";
import type { Detection, Inspection } from "@/lib/inspections/types";

import { StatusBadge } from "./badges";
import {
  DetectionList,
  NO_DETECTION_FILTERS,
  filterDetections,
  type DetectionFilters,
} from "./DetectionList";
import { DetectionZoomReview } from "./DetectionZoomReview";
import { ImageViewer } from "./ImageViewer";

export const POLL_INTERVAL_MS = 3000;

interface InspectionDetailViewProps {
  inspectionId: string;
  headerActions?: ReactNode;
  pollIntervalMs?: number;
}

function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

export function InspectionDetailView({
  inspectionId,
  headerActions,
  pollIntervalMs = POLL_INTERVAL_MS,
}: InspectionDetailViewProps) {
  const queryClient = useQueryClient();
  const detailKey = queryKeys.inspectionDetail(inspectionId);
  const [filters, setFilters] = useState<DetectionFilters>(NO_DETECTION_FILTERS);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const query = useQuery({
    queryKey: detailKey,
    queryFn: ({ signal }) => getInspection(inspectionId, signal),
    refetchInterval: (state) =>
      state.state.data?.status === "processing" ? pollIntervalMs : false,
  });
  const inspection = query.data;

  const visibleDetections = useMemo(
    () => filterDetections(inspection?.detections ?? [], filters),
    [inspection?.detections, filters],
  );

  const selectedDetection = useMemo(
    () => inspection?.detections.find((d) => d.id === selectedId) ?? null,
    [inspection?.detections, selectedId],
  );

  const handleReviewed = (updated: Detection) => {
    queryClient.setQueryData<Inspection>(detailKey, (current) =>
      current
        ? {
            ...current,
            detections: current.detections.map((item) => (item.id === updated.id ? updated : item)),
          }
        : current,
    );
  };

  const reportHref = inspection ? getInspectionReportUrl(inspection.id) : null;

  const header = (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold text-foreground sm:text-[1.75rem]">
          {inspection
            ? `Inspection #${inspection.id}${inspection.batch_id ? ` · ${inspection.batch_id}` : ""}`
            : `Inspection #${inspectionId}`}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {inspection ? (
            <>
              <span>{detectorLabel(inspection.detector_name)}</span>
              <span>Created {formatDateTime(inspection.created_at)}</span>
              <StatusBadge status={inspection.status} />
            </>
          ) : query.isPending ? (
            <Skeleton className="h-5 w-48" />
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {reportHref ? (
          <a
            href={reportHref}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            <FileText aria-hidden="true" />
            Printable report
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        ) : null}
        {headerActions}
      </div>
    </header>
  );

  if (!inspection) {
    return (
      <>
        {header}
        {query.isPending ? (
          <Panel className="space-y-4 p-5" aria-busy="true">
            <span className="sr-only" role="status">
              Loading inspection
            </span>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-72 w-full" />
          </Panel>
        ) : (
          <ErrorNotice
            error={query.error}
            title={
              query.error instanceof ApiError && query.error.status === 404
                ? "Inspection not found"
                : "Unable to load this inspection"
            }
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        )}
      </>
    );
  }

  const modelUnavailable = inspection.error_code === MODEL_UNAVAILABLE_CODE;
  const settings = inspection.model_info.settings;

  return (
    <>
      {header}
      <div className="space-y-5">
        {inspection.status === "processing" ? (
          <Panel className="p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Spinner className="text-primary" />
                <h2 className="text-base font-semibold text-foreground">Inspection in progress</h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
                disabled={query.isFetching}
              >
                <RefreshCw
                  className={query.isFetching ? "animate-spin" : undefined}
                  aria-hidden="true"
                />
                Refresh status
              </Button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground" role="status">
              This inspection is currently marked as processing. Checking for completion…
            </p>
            <IndeterminateBar label="Inspection in progress" className="mt-4" />
          </Panel>
        ) : null}

        {inspection.status === "failed" ? (
          <Panel className="p-5">
            <Notice tone="danger" title="Inspection failed">
              <p>
                {inspection.error_message ||
                  "The backend did not complete inference for this board."}
              </p>
              {inspection.error_code ? (
                <p className="text-xs text-muted-foreground">Error code: {inspection.error_code}</p>
              ) : null}
            </Notice>
            {modelUnavailable ? (
              <Notice tone="info" className="mt-3" live={false}>
                <p>{MODEL_UNAVAILABLE_MESSAGE}</p>
              </Notice>
            ) : null}
          </Panel>
        ) : null}

        <Panel className="p-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
            <DetailItem label="Detector">{detectorLabel(inspection.detector_name)}</DetailItem>
            <DetailItem label="Image dimensions">
              {formatDimensions(inspection.width, inspection.height)}
            </DetailItem>
            <DetailItem label="Inference time">
              {formatDurationSeconds(inspection.model_info.inference_seconds)}
            </DetailItem>
            <DetailItem label="Model file">
              {inspection.model_info.filename ? (
                <span className="truncate font-mono text-xs">{inspection.model_info.filename}</span>
              ) : (
                "—"
              )}
            </DetailItem>
            <DetailItem label="Input SHA-256">
              <span className="flex min-w-0 items-center gap-1">
                <span
                  className="min-w-0 truncate font-mono text-xs"
                  title={inspection.image_sha256}
                >
                  {inspection.image_sha256}
                </span>
                <CopyButton value={inspection.image_sha256} label="Copy input SHA-256" />
              </span>
            </DetailItem>
            <DetailItem label="Model SHA-256">
              {inspection.model_info.sha256 ? (
                <span className="flex min-w-0 items-center gap-1">
                  <span
                    className="min-w-0 truncate font-mono text-xs"
                    title={inspection.model_info.sha256}
                  >
                    {inspection.model_info.sha256}
                  </span>
                  <CopyButton value={inspection.model_info.sha256} label="Copy model SHA-256" />
                </span>
              ) : (
                "—"
              )}
            </DetailItem>
            <DetailItem label="Model settings">
              {settings
                ? `imgsz ${settings.imgsz ?? "—"} · conf ${settings.conf ?? "—"} · IoU ${settings.iou ?? "—"}`
                : "—"}
            </DetailItem>
            <DetailItem label="Aligned reference">
              {inspection.reference_display_image_url ? "Supplied (display only)" : "Not supplied"}
            </DetailItem>
          </dl>
        </Panel>

        {inspection.status === "completed" && inspection.detections.length === 0 ? (
          <Notice tone="info" title={ZERO_DETECTION_MESSAGE} />
        ) : null}

        <Panel className="overflow-hidden">
          <PanelHeader
            title="Board inspection viewer"
            description="Origin is top-left of the tested image in native detector orientation. Click any defect box to zoom and review."
          />
          <ImageViewer
            inspection={inspection}
            detections={visibleDetections}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </Panel>

        {selectedDetection ? (
          <DetectionZoomReview
            inspection={inspection}
            detection={selectedDetection}
            onClose={() => setSelectedId(null)}
            onReviewed={handleReviewed}
          />
        ) : inspection.status === "completed" && inspection.detections.length > 0 ? (
          <Notice tone="info" live={false}>
            <p>
              Select a box on the board or a row in the findings table below to inspect enlarged
              crops, compare against the aligned reference, and record your review.
            </p>
          </Notice>
        ) : null}

        {inspection.status === "completed" && inspection.detections.length > 0 ? (
          <Panel className="overflow-hidden">
            <PanelHeader
              title={`Findings (${inspection.detections.length})`}
              description="Original predictions are immutable. Reviewer decisions are recorded separately."
            />
            <DetectionList
              inspectionId={inspection.id}
              detections={inspection.detections}
              visible={visibleDetections}
              filters={filters}
              onFiltersChange={setFilters}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          </Panel>
        ) : null}
      </div>
    </>
  );
}
