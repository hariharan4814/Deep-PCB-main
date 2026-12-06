import { Check, CheckCircle2, CircleSlash, PencilLine, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ErrorNotice } from "@/components/common/ErrorNotice";
import { Spinner } from "@/components/common/Indeterminate";
import { NativeSelect } from "@/components/common/NativeSelect";
import { Notice } from "@/components/common/Notice";
import { Panel, PanelHeader } from "@/components/common/Panel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createReview } from "@/lib/api/endpoints";
import { fieldErrorsFrom } from "@/lib/api/errors";
import { formatConfidence, formatCoordinate, formatDateTime } from "@/lib/inspections/format";
import { cropRegion } from "@/lib/inspections/geometry";
import { defectColor, defectLabel } from "@/lib/inspections/status";
import type { Detection, Inspection, ReviewDecision } from "@/lib/inspections/types";

import { DefectTag, ReviewBadge } from "./badges";
import { resolveMediaUrl } from "./ImageViewer";

interface DetectionZoomReviewProps {
  inspection: Inspection;
  detection: Detection;
  onClose: () => void;
  onReviewed: (updated: Detection) => void;
}

function ZoomCanvas({
  imageUrl,
  region,
  bbox,
  defectClass,
  alt,
  showOverlayBox,
}: {
  imageUrl: string | null;
  region: [number, number, number, number];
  bbox: readonly [number, number, number, number];
  defectClass: string;
  alt: string;
  showOverlayBox: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    imageUrl ? "loading" : "idle",
  );
  const [sx, sy, sw, sh] = region;

  useEffect(() => {
    if (!imageUrl) {
      setStatus("idle");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, sw, sh);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        }
      }
      setStatus("ready");
    };
    img.onerror = () => {
      if (!cancelled) setStatus("error");
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl, sx, sy, sw, sh]);

  if (!imageUrl) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 px-4 text-center text-sm text-muted-foreground">
        No aligned reference supplied.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        className="relative mx-auto flex max-h-64 w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted"
        style={{ aspectRatio: `${sw} / ${sh}` }}
      >
        <canvas
          ref={canvasRef}
          aria-label={alt}
          data-testid={showOverlayBox ? "tested-zoom-canvas" : "reference-zoom-canvas"}
          className="block size-full"
          style={{ imageRendering: "pixelated" }}
        />
        {showOverlayBox && status === "ready" ? (
          <svg
            viewBox={`${sx} ${sy} ${sw} ${sh}`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full"
            aria-hidden="true"
          >
            <rect
              x={bbox[0]}
              y={bbox[1]}
              width={Math.max(0, bbox[2] - bbox[0])}
              height={Math.max(0, bbox[3] - bbox[1])}
              fill="none"
              stroke={defectColor(defectClass)}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : null}
        {status === "loading" ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-muted/80 text-xs text-muted-foreground">
            <Spinner />
            Rendering crop
          </div>
        ) : null}
        {status === "error" ? (
          <div className="absolute inset-0 flex items-center justify-center bg-muted px-3 text-center text-xs text-danger">
            Could not load image crop.
          </div>
        ) : null}
      </div>
      <p className="text-xs tabular-nums text-muted-foreground">
        Crop region: ({sx}, {sy}) – ({sx + sw}, {sy + sh}) px ({sw} × {sh} px)
      </p>
    </div>
  );
}

export function DetectionZoomReview({
  inspection,
  detection,
  onClose,
  onReviewed,
}: DetectionZoomReviewProps) {
  const classOptions = useMemo(
    () =>
      Object.entries(inspection.model_info.classes ?? {}).map(([id, name]) => ({
        value: id,
        label: `${id}: ${defectLabel(name)} (${name})`,
      })),
    [inspection.model_info.classes],
  );

  const defaultClassId = classOptions[0]?.value ?? "";
  const [decision, setDecision] = useState<ReviewDecision>("confirmed");
  const [correctedClassId, setCorrectedClassId] = useState<string>(defaultClassId);
  const [comment, setComment] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    corrected_class_id?: string | undefined;
    comment?: string | undefined;
  }>({});
  const [saveError, setSaveError] = useState<unknown>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saving, setSaving] = useState(false);

  const commentId = useId();
  const decisionId = useId();
  const classSelectId = useId();

  useEffect(() => {
    setDecision("confirmed");
    setCorrectedClassId(classOptions[0]?.value ?? "");
    setComment("");
    setFieldErrors({});
    setSaveError(null);
    setSavedNotice(false);
  }, [detection.id, classOptions]);

  const region = useMemo(
    () => cropRegion(detection.bbox_xyxy, inspection.width, inspection.height, 32),
    [detection.bbox_xyxy, inspection.width, inspection.height],
  );

  const testedDisplayUrl = resolveMediaUrl(inspection.display_image_url);
  const refDisplayUrl = resolveMediaUrl(inspection.reference_display_image_url);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const nextFieldErrors: {
      corrected_class_id?: string | undefined;
      comment?: string | undefined;
    } = {};
    if (decision === "corrected") {
      const parsed = Number(correctedClassId);
      const validIds = Object.keys(inspection.model_info.classes ?? {});
      if (
        correctedClassId === "" ||
        !Number.isInteger(parsed) ||
        !validIds.includes(String(parsed))
      ) {
        nextFieldErrors.corrected_class_id =
          "Choose a class from this inspection's verified checkpoint classes.";
      }
    }
    if (comment.length > 2000) {
      nextFieldErrors.comment = "Comment cannot exceed 2000 characters.";
    }
    setFieldErrors(nextFieldErrors);
    setSaveError(null);
    setSavedNotice(false);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSaving(true);
    try {
      const updated = await createReview(detection.id, {
        decision,
        ...(decision === "corrected" ? { corrected_class_id: Number(correctedClassId) } : {}),
        ...(comment.trim() !== "" ? { comment: comment.trim() } : {}),
      });
      onReviewed(updated);
      setComment("");
      setSavedNotice(true);
      toast.success("Review saved. Original model prediction is unchanged.");
    } catch (error) {
      const serverFields = fieldErrorsFrom(error);
      const mapped: { corrected_class_id?: string | undefined; comment?: string | undefined } = {};
      if (serverFields["corrected_class_id"])
        mapped.corrected_class_id = serverFields["corrected_class_id"];
      if (serverFields["comment"]) mapped.comment = serverFields["comment"];
      setFieldErrors(mapped);
      setSaveError(error);
      // Intentionally keep `comment`, `decision`, and `correctedClassId` intact when saving fails.
    } finally {
      setSaving(false);
    }
  };

  const [x1, y1, x2, y2] = detection.bbox_xyxy;

  return (
    <Panel className="overflow-hidden" data-testid="selected-detection-panel">
      <PanelHeader
        title={`Finding #${detection.id} — ${defectLabel(detection.class_name)}`}
        description="Zoomed region comparison and reviewer audit decision."
        actions={
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            <X aria-hidden="true" />
            Close detail
          </Button>
        }
      />

      <div className="space-y-6 p-5">
        {/* Original model prediction preserved separately from reviewer decision */}
        <div className="grid gap-4 rounded-lg border border-border bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Original model prediction</p>
            <div className="mt-1">
              <DefectTag defectClass={detection.class_name} />
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Model confidence</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
              {formatConfidence(detection.confidence)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Native box (xyxy)</p>
            <p className="mt-1 text-xs font-mono tabular-nums text-foreground">
              [{formatCoordinate(x1)}, {formatCoordinate(y1)}, {formatCoordinate(x2)},{" "}
              {formatCoordinate(y2)}]
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Latest reviewer decision</p>
            <div className="mt-1">
              <ReviewBadge
                state={detection.review_status}
                correctedClassName={detection.latest_review?.corrected_class_name}
              />
            </div>
          </div>
        </div>

        {/* Paired zoom comparison */}
        <div className="grid gap-5 md:grid-cols-2">
          <figure className="space-y-2">
            <figcaption className="text-sm font-medium text-foreground">
              Tested board — enlarged region
            </figcaption>
            <ZoomCanvas
              imageUrl={testedDisplayUrl}
              region={region}
              bbox={detection.bbox_xyxy}
              defectClass={detection.class_name}
              alt={`Enlarged tested board crop around finding ${detection.id}`}
              showOverlayBox={true}
            />
          </figure>
          <figure className="space-y-2">
            <figcaption className="text-sm font-medium text-foreground">
              Aligned reference — same region
            </figcaption>
            <ZoomCanvas
              imageUrl={refDisplayUrl}
              region={region}
              bbox={detection.bbox_xyxy}
              defectClass={detection.class_name}
              alt={`Aligned reference crop around finding ${detection.id}`}
              showOverlayBox={false}
            />
          </figure>
        </div>

        {/* Review decision form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4 rounded-lg border border-border p-4"
        >
          <h3 className="text-sm font-semibold text-foreground">Record reviewer decision</h3>

          {savedNotice ? (
            <Notice tone="success" title="Review saved">
              <p>
                Saved to the audit trail. The model&apos;s original prediction remains unchanged.
              </p>
            </Notice>
          ) : null}

          {saveError ? <ErrorNotice error={saveError} title="Could not save review" /> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect
              id={decisionId}
              label="Decision"
              value={decision}
              disabled={saving}
              onChange={(event) => {
                setDecision(event.target.value as ReviewDecision);
                setFieldErrors((prev) => ({ ...prev, corrected_class_id: undefined }));
                setSavedNotice(false);
              }}
              options={[
                { value: "confirmed", label: "Confirm defect" },
                { value: "rejected", label: "Reject (false positive)" },
                { value: "corrected", label: "Correct defect class" },
              ]}
            />

            <div className="space-y-1">
              <NativeSelect
                id={classSelectId}
                label="Corrected class (checkpoint classes)"
                value={correctedClassId}
                disabled={saving || decision !== "corrected" || classOptions.length === 0}
                onChange={(event) => {
                  setCorrectedClassId(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, corrected_class_id: undefined }));
                  setSavedNotice(false);
                }}
                options={
                  classOptions.length > 0
                    ? classOptions
                    : [{ value: "", label: "No checkpoint classes available" }]
                }
              />
              {fieldErrors.corrected_class_id ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {fieldErrors.corrected_class_id}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={commentId} className="text-xs font-medium text-muted-foreground">
              Reviewer comment (optional, max 2000 characters)
            </Label>
            <Textarea
              id={commentId}
              value={comment}
              maxLength={2000}
              rows={3}
              disabled={saving}
              placeholder="Note visual evidence, board alignment check, or reason for correction…"
              onChange={(event) => {
                setComment(event.target.value);
                setFieldErrors((prev) => ({ ...prev, comment: undefined }));
                setSavedNotice(false);
              }}
              className="bg-card"
            />
            {fieldErrors.comment ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors.comment}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving} aria-busy={saving}>
              {saving ? (
                <Spinner />
              ) : decision === "confirmed" ? (
                <Check aria-hidden="true" />
              ) : decision === "rejected" ? (
                <CircleSlash aria-hidden="true" />
              ) : (
                <PencilLine aria-hidden="true" />
              )}
              {saving ? "Saving review…" : "Save review"}
            </Button>
            <span className="text-xs text-muted-foreground">
              Reviews are append-only and never overwrite original predictions.
            </span>
          </div>
        </form>

        {/* Review audit trail */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">
            Review history ({detection.reviews.length})
          </h3>
          {detection.reviews.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No reviews recorded for this finding yet.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {detection.reviews.map((review) => (
                <li key={review.id} className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <ReviewBadge
                        state={review.decision}
                        correctedClassName={review.corrected_class_name}
                      />
                      <span className="font-medium text-foreground">
                        {review.reviewer_name || "Reviewer"}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(review.created_at)}
                    </span>
                  </div>
                  {review.comment ? (
                    <p className="text-sm whitespace-pre-wrap text-foreground/85">
                      {review.comment}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}
