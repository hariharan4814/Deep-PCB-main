import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleSlash, FilterX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { describeError } from "@/components/common/ErrorNotice";
import { IconButton } from "@/components/common/IconButton";
import { Spinner } from "@/components/common/Indeterminate";
import { NativeSelect } from "@/components/common/NativeSelect";
import { Button } from "@/components/ui/button";
import { createReview } from "@/lib/api/endpoints";
import { formatConfidence, formatCoordinate } from "@/lib/inspections/format";
import { queryKeys } from "@/lib/inspections/query-keys";
import { DEFECT_LABELS, REVIEW_LABELS, defectLabel } from "@/lib/inspections/status";
import {
  DEFECT_CLASSES,
  type Detection,
  type Inspection,
  type ReviewDecision,
  type ReviewStatus,
} from "@/lib/inspections/types";
import { cn } from "@/lib/utils";

import { DefectTag, ReviewBadge } from "./badges";

export interface DetectionFilters {
  defectClass: string;
  reviewStatus: string;
}

export const NO_DETECTION_FILTERS: DetectionFilters = { defectClass: "", reviewStatus: "" };

const REVIEW_FILTER_OPTIONS: readonly ReviewStatus[] = [
  "pending",
  "confirmed",
  "rejected",
  "corrected",
];

export function filterDetections(detections: Detection[], filters: DetectionFilters): Detection[] {
  return detections.filter(
    (detection) =>
      (filters.defectClass === "" || detection.class_name === filters.defectClass) &&
      (filters.reviewStatus === "" || detection.review_status === filters.reviewStatus),
  );
}

const QUICK_ACTIONS: ReadonlyArray<{
  decision: Extract<ReviewDecision, "confirmed" | "rejected">;
  label: string;
  icon: typeof Check;
}> = [
  { decision: "confirmed", label: "Confirm defect", icon: Check },
  { decision: "rejected", label: "Reject finding", icon: CircleSlash },
];

function boundingBoxText(detection: Detection) {
  const [x1, y1, x2, y2] = detection.bbox_xyxy;
  return `(${formatCoordinate(x1)}, ${formatCoordinate(y1)}) – (${formatCoordinate(x2)}, ${formatCoordinate(y2)})`;
}

interface DetectionListProps {
  inspectionId: number;
  detections: Detection[];
  visible: Detection[];
  filters: DetectionFilters;
  onFiltersChange: (filters: DetectionFilters) => void;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

export function DetectionList({
  inspectionId,
  detections,
  visible,
  filters,
  onFiltersChange,
  selectedId,
  onSelect,
}: DetectionListProps) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [announcement, setAnnouncement] = useState("");
  const rowRefs = useRef(new Map<number, HTMLElement>());

  useEffect(() => {
    if (selectedId === null) return;
    const element = rowRefs.current.get(selectedId);
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "nearest" });
    }
  }, [selectedId]);

  const quickReview = async (detection: Detection, decision: "confirmed" | "rejected") => {
    if (saving.has(detection.id)) return;
    setSaving((current) => new Set(current).add(detection.id));
    setRowErrors(({ [detection.id]: _removed, ...rest }) => rest);
    try {
      const updated = await createReview(detection.id, { decision });
      queryClient.setQueryData<Inspection>(queryKeys.inspectionDetail(inspectionId), (current) =>
        current
          ? {
              ...current,
              detections: current.detections.map((item) =>
                item.id === detection.id ? updated : item,
              ),
            }
          : current,
      );
      const message = `Review saved: ${REVIEW_LABELS[updated.review_status] ?? updated.review_status}`;
      setAnnouncement(message);
      toast.success(message);
    } catch (error) {
      const message = describeError(error).message;
      setRowErrors((current) => ({ ...current, [detection.id]: message }));
      setAnnouncement(`Review could not be saved. ${message}`);
      toast.error("Review could not be saved", { description: message });
    } finally {
      setSaving((current) => {
        const next = new Set(current);
        next.delete(detection.id);
        return next;
      });
    }
  };

  const renderQuickActions = (detection: Detection, withText: boolean) => {
    const busy = saving.has(detection.id);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {QUICK_ACTIONS.map(({ decision, label, icon: Icon }) => {
          const disabled = busy;
          return withText ? (
            <Button
              key={decision}
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation();
                void quickReview(detection, decision);
              }}
            >
              <Icon aria-hidden="true" />
              {label}
            </Button>
          ) : (
            <IconButton
              key={decision}
              label={label}
              className="size-8"
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation();
                void quickReview(detection, decision);
              }}
            >
              <Icon aria-hidden="true" />
            </IconButton>
          );
        })}
        {busy ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Spinner className="size-3.5" />
            Saving
          </span>
        ) : null}
      </div>
    );
  };

  const filtersActive = filters.defectClass !== "" || filters.reviewStatus !== "";

  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <fieldset className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
          <legend className="mb-2 text-xs font-medium text-muted-foreground">
            Filter findings in this inspection
          </legend>
          <NativeSelect
            id="detection-class-filter"
            label="Original defect class"
            value={filters.defectClass}
            onChange={(event) => onFiltersChange({ ...filters, defectClass: event.target.value })}
            options={[
              { value: "", label: "All classes" },
              ...DEFECT_CLASSES.map((value) => ({ value, label: DEFECT_LABELS[value] })),
            ]}
          />
          <NativeSelect
            id="detection-review-filter"
            label="Review status"
            value={filters.reviewStatus}
            onChange={(event) => onFiltersChange({ ...filters, reviewStatus: event.target.value })}
            options={[
              { value: "", label: "All review statuses" },
              ...REVIEW_FILTER_OPTIONS.map((value) => ({ value, label: REVIEW_LABELS[value] })),
            ]}
          />
          {filtersActive ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9"
              onClick={() => onFiltersChange(NO_DETECTION_FILTERS)}
            >
              <FilterX aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
        </fieldset>
        <p className="shrink-0 text-sm text-muted-foreground">
          Showing {visible.length} of {detections.length}
        </p>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      {visible.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">
          No predictions in this inspection match the selected filters.
        </p>
      ) : (
        <>
          <div className="hidden md:block">
            <table className="w-full table-fixed text-sm">
              <caption className="sr-only">Predicted defects for this inspection</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th scope="col" className="w-[10%] px-5 py-3 font-medium">
                    Finding
                  </th>
                  <th scope="col" className="w-[20%] px-3 py-3 font-medium">
                    Original class
                  </th>
                  <th scope="col" className="w-[13%] px-3 py-3 font-medium">
                    Confidence
                  </th>
                  <th scope="col" className="w-[23%] px-3 py-3 font-medium">
                    Native box (px)
                  </th>
                  <th scope="col" className="w-[20%] px-3 py-3 font-medium">
                    Review status
                  </th>
                  <th scope="col" className="w-[14%] px-3 py-3 font-medium">
                    Quick actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((detection) => {
                  const selected = detection.id === selectedId;
                  return (
                    <tr
                      key={detection.id}
                      ref={(element) => {
                        if (element) rowRefs.current.set(detection.id, element);
                        else rowRefs.current.delete(detection.id);
                      }}
                      data-detection-row={detection.id}
                      aria-selected={selected}
                      onClick={() => onSelect(selected ? null : detection.id)}
                      className={cn(
                        "cursor-pointer border-b border-border align-middle transition-colors last:border-b-0",
                        selected ? "bg-accent" : "hover:bg-muted/60",
                      )}
                    >
                      <td className="px-5 py-3 font-mono text-foreground">#{detection.id}</td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          aria-pressed={selected}
                          aria-label={`Inspect ${defectLabel(detection.class_name)} finding ${detection.id} zoom and review`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(selected ? null : detection.id);
                          }}
                          className="flex max-w-full cursor-pointer items-center rounded-sm text-left"
                        >
                          <DefectTag defectClass={detection.class_name} />
                        </button>
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        {formatConfidence(detection.confidence)}
                      </td>
                      <td className="px-3 py-3 text-xs tabular-nums text-muted-foreground">
                        {boundingBoxText(detection)}
                      </td>
                      <td className="px-3 py-3">
                        <ReviewBadge
                          state={detection.review_status}
                          correctedClassName={detection.latest_review?.corrected_class_name}
                        />
                      </td>
                      <td className="px-3 py-3">
                        {renderQuickActions(detection, false)}
                        {rowErrors[detection.id] ? (
                          <p role="alert" className="mt-1 text-xs font-medium text-danger">
                            {rowErrors[detection.id]}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul
            className="divide-y divide-border md:hidden"
            aria-label="Predicted defects for this inspection"
          >
            {visible.map((detection) => {
              const selected = detection.id === selectedId;
              return (
                <li
                  key={detection.id}
                  onClick={() => onSelect(selected ? null : detection.id)}
                  className={cn("cursor-pointer space-y-3 px-4 py-4", selected && "bg-accent")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(selected ? null : detection.id);
                      }}
                      className="flex min-w-0 cursor-pointer items-center gap-2 rounded-sm text-left"
                    >
                      <span className="font-mono text-xs text-muted-foreground">
                        #{detection.id}
                      </span>
                      <DefectTag defectClass={detection.class_name} />
                    </button>
                    <ReviewBadge
                      state={detection.review_status}
                      correctedClassName={detection.latest_review?.corrected_class_name}
                    />
                  </div>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Confidence</dt>
                    <dd className="tabular-nums">{formatConfidence(detection.confidence)}</dd>
                    <dt className="text-muted-foreground">Native box (px)</dt>
                    <dd className="text-xs tabular-nums break-words">
                      {boundingBoxText(detection)}
                    </dd>
                  </dl>
                  {renderQuickActions(detection, true)}
                  {rowErrors[detection.id] ? (
                    <p role="alert" className="text-xs font-medium text-danger">
                      {rowErrors[detection.id]}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
        Select any box on the board or row in this table to inspect zoomed regions and add a
        confirmation, rejection, or class correction with comments. Original predictions are
        immutable.
      </p>
    </div>
  );
}
