import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  RefreshCw,
  Replace,
  Trash2,
  Upload,
  WifiOff,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";

import { ErrorNotice } from "@/components/common/ErrorNotice";
import { IndeterminateBar, Spinner, ToneBadge } from "@/components/common/Indeterminate";
import { Notice } from "@/components/common/Notice";
import { Panel, PanelHeader } from "@/components/common/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInspection, getHealth } from "@/lib/api/endpoints";
import { ApiError, fieldErrorsFrom } from "@/lib/api/errors";
import { formatFileSize } from "@/lib/inspections/format";
import { queryKeys } from "@/lib/inspections/query-keys";
import { DETECTOR_DESCRIPTIONS, DETECTOR_LABELS } from "@/lib/inspections/status";
import { DETECTORS, type DetectorId, type Inspection } from "@/lib/inspections/types";
import {
  ACCEPT_ATTRIBUTE,
  JPEG_ACCEPT_ATTRIBUTE,
  MAX_BATCH_ID_LENGTH,
  checkImageDimensions,
  checkImageFile,
  checkReferenceDimensions,
  readImageDimensions,
} from "@/lib/inspections/upload-validation";
import { cn } from "@/lib/utils";

interface SelectedImage {
  file: File;
  previewUrl: string;
  dimensions: { width: number; height: number } | null;
}

export function UploadForm({
  onUploaded,
  onFailedInspection,
}: {
  onUploaded: (inspection: Inspection) => void;
  onFailedInspection?: (inspection: Inspection) => void;
}) {
  const queryClient = useQueryClient();
  const testedInputRef = useRef<HTMLInputElement | null>(null);
  const referenceInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const [detector, setDetector] = useState<DetectorId>("keras");
  const [tested, setTested] = useState<SelectedImage | null>(null);
  const [reference, setReference] = useState<SelectedImage | null>(null);
  const [batchId, setBatchId] = useState("");

  const [detectorError, setDetectorError] = useState<string | null>(null);
  const [testedError, setTestedError] = useState<string | null>(null);
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

  const [draggingTested, setDraggingTested] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);

  const batchInputId = useId();
  const detectorGroupId = useId();

  const kerasHealth = useQuery({
    queryKey: queryKeys.health("keras"),
    queryFn: ({ signal }) => getHealth("keras", signal),
    staleTime: 15_000,
  });

  const ultraHealth = useQuery({
    queryKey: queryKeys.health("ultralytics"),
    queryFn: ({ signal }) => getHealth("ultralytics", signal),
    staleTime: 15_000,
  });

  const testedPreview = tested?.previewUrl;
  useEffect(
    () => () => {
      if (testedPreview) URL.revokeObjectURL(testedPreview);
    },
    [testedPreview],
  );

  const refPreview = reference?.previewUrl;
  useEffect(
    () => () => {
      if (refPreview) URL.revokeObjectURL(refPreview);
    },
    [refPreview],
  );

  const revalidateSelection = (
    nextDetector: DetectorId,
    nextTested: SelectedImage | null,
    nextReference: SelectedImage | null,
  ) => {
    if (nextTested) {
      const fileCheck = checkImageFile(nextTested.file, { jpegOnly: nextDetector === "keras" });
      const dimCheck = fileCheck.error
        ? fileCheck.error
        : checkImageDimensions(nextTested.dimensions, nextDetector, false);
      setTestedError(dimCheck);
    } else {
      setTestedError(null);
    }

    if (nextReference) {
      const refFileCheck = checkImageFile(nextReference.file);
      const refDimCheck = refFileCheck.error
        ? refFileCheck.error
        : (checkImageDimensions(nextReference.dimensions, nextDetector, true) ??
          checkReferenceDimensions(nextTested?.dimensions ?? null, nextReference.dimensions));
      setReferenceError(refDimCheck);
    } else {
      setReferenceError(null);
    }
  };

  const handleDetectorChange = (next: DetectorId) => {
    setDetector(next);
    setDetectorError(null);
    setUploadError(null);
    revalidateSelection(next, tested, reference);
  };

  const chooseTestedFile = (file: File | undefined, extraCount = 0) => {
    setUploadError(null);
    if (!file) return;
    if (extraCount > 0) {
      setTestedError("Choose a single tested-board image.");
      return;
    }
    const check = checkImageFile(file, { jpegOnly: detector === "keras" });
    if (check.error) {
      setTestedError(check.error);
      return;
    }
    const next: SelectedImage = {
      file,
      previewUrl: URL.createObjectURL(file),
      dimensions: null,
    };
    setTested(next);
    revalidateSelection(detector, next, reference);

    void readImageDimensions(file).then((dimensions) => {
      setTested((current) => {
        if (!current || current.file !== file) return current;
        const updated: SelectedImage = { ...current, dimensions };
        revalidateSelection(detector, updated, reference);
        return updated;
      });
    });
  };

  const chooseReferenceFile = (file: File | undefined, extraCount = 0) => {
    setUploadError(null);
    if (!file) return;
    if (extraCount > 0) {
      setReferenceError("Choose a single aligned reference image.");
      return;
    }
    const check = checkImageFile(file);
    if (check.error) {
      setReferenceError(check.error);
      return;
    }
    const next: SelectedImage = {
      file,
      previewUrl: URL.createObjectURL(file),
      dimensions: null,
    };
    setReference(next);
    revalidateSelection(detector, tested, next);

    void readImageDimensions(file).then((dimensions) => {
      setReference((current) => {
        if (!current || current.file !== file) return current;
        const updated: SelectedImage = { ...current, dimensions };
        revalidateSelection(detector, tested, updated);
        return updated;
      });
    });
  };

  const removeTested = () => {
    setTested(null);
    setTestedError(null);
    setUploadError(null);
    if (testedInputRef.current) testedInputRef.current.value = "";
    revalidateSelection(detector, null, reference);
  };

  const removeReference = () => {
    setReference(null);
    setReferenceError(null);
    setUploadError(null);
    if (referenceInputRef.current) referenceInputRef.current.value = "";
  };

  const handleDropTested = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingTested(false);
    if (uploading) return;
    const files = event.dataTransfer.files;
    chooseTestedFile(files[0], files.length - 1);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || uploading) return;

    if (!tested) {
      setTestedError("Choose a tested PCB board image to inspect.");
      return;
    }
    if (batchId.trim().length > MAX_BATCH_ID_LENGTH) {
      setBatchError(`Batch identifier cannot exceed ${MAX_BATCH_ID_LENGTH} characters.`);
      return;
    }
    if (testedError || referenceError || batchError) return;

    submittingRef.current = true;
    setUploading(true);
    setUploadError(null);
    setDetectorError(null);
    setBatchError(null);

    try {
      const inspection = await createInspection({
        image: tested.file,
        referenceImage: reference?.file ?? null,
        batchId: batchId.trim(),
        detector,
      });
      onUploaded(inspection);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.data &&
        typeof error.data === "object" &&
        "id" in error.data
      ) {
        const failedInspection = error.data as Inspection;
        queryClient.setQueryData(queryKeys.inspectionDetail(failedInspection.id), failedInspection);
        void queryClient.invalidateQueries({ queryKey: queryKeys.inspectionLists });
        if (onFailedInspection) {
          onFailedInspection(failedInspection);
          return;
        }
      }

      const fields = fieldErrorsFrom(error);
      if (fields["image"]) setTestedError(fields["image"]);
      if (fields["reference_image"]) setReferenceError(fields["reference_image"]);
      if (fields["batch_id"]) setBatchError(fields["batch_id"]);
      if (fields["detector"]) setDetectorError(fields["detector"]);
      setUploadError(error);
    } finally {
      submittingRef.current = false;
      setUploading(false);
    }
  };

  const ambiguousFailure = uploadError instanceof ApiError && uploadError.isAmbiguous;

  const healthFor = (id: DetectorId) => (id === "keras" ? kerasHealth : ultraHealth);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Detector"
          description="Select which backend detector runs CPU inference."
          actions={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                void kerasHealth.refetch();
                void ultraHealth.refetch();
              }}
              disabled={kerasHealth.isFetching || ultraHealth.isFetching}
            >
              <RefreshCw
                className={
                  kerasHealth.isFetching || ultraHealth.isFetching ? "animate-spin" : undefined
                }
                aria-hidden="true"
              />
              Refresh status
            </Button>
          }
        />
        <div className="space-y-3 p-5" role="radiogroup" aria-labelledby={detectorGroupId}>
          <span id={detectorGroupId} className="sr-only">
            PCB detector selection
          </span>
          <div className="grid gap-3 sm:grid-cols-2">
            {DETECTORS.map((id) => {
              const selected = detector === id;
              const h = healthFor(id);
              const available = h.data?.detector.available;
              return (
                <label
                  key={id}
                  className={cn(
                    "flex cursor-pointer flex-col justify-between gap-2 rounded-lg border p-4 transition-colors",
                    selected
                      ? "border-primary bg-accent/50"
                      : "border-border bg-card hover:bg-muted/40",
                    uploading && "cursor-not-allowed opacity-60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="detector"
                        value={id}
                        checked={selected}
                        disabled={uploading}
                        onChange={() => handleDetectorChange(id)}
                        className="size-4 accent-primary"
                      />
                      <span className="text-sm font-semibold text-foreground">
                        {DETECTOR_LABELS[id]}
                      </span>
                    </div>
                    {h.isPending ? (
                      <ToneBadge tone="neutral">
                        <Spinner />
                        Checking
                      </ToneBadge>
                    ) : h.isError ? (
                      <ToneBadge tone="danger">
                        <WifiOff aria-hidden="true" />
                        Offline
                      </ToneBadge>
                    ) : available ? (
                      <ToneBadge tone="success">
                        <CheckCircle2 aria-hidden="true" />
                        Ready
                      </ToneBadge>
                    ) : (
                      <ToneBadge tone="warning">
                        <AlertCircle aria-hidden="true" />
                        Unavailable
                      </ToneBadge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {h.isError
                      ? "Backend unreachable."
                      : h.data && !available
                        ? h.data.detector.message
                        : DETECTOR_DESCRIPTIONS[id]}
                  </p>
                </label>
              );
            })}
          </div>
          {detectorError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {detectorError}
            </p>
          ) : null}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader
          title="Tested board image"
          description={
            detector === "keras"
              ? "Required. Must be a 640 × 640 JPEG. Exact bytes are sent without resizing or cropping."
              : "Required. Single-frame JPEG or PNG up to 10 MiB and 8 million pixels."
          }
        />
        <div className="p-5">
          <input
            ref={testedInputRef}
            type="file"
            accept={detector === "keras" ? JPEG_ACCEPT_ATTRIBUTE : ACCEPT_ATTRIBUTE}
            aria-label="Tested board image file"
            className="sr-only"
            tabIndex={-1}
            disabled={uploading}
            onChange={(event) => {
              const files = event.target.files;
              chooseTestedFile(files?.[0] ?? undefined);
              event.target.value = "";
            }}
          />

          {tested ? (
            <div className="grid gap-5 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                <img
                  src={tested.previewUrl}
                  alt={`Preview of ${tested.file.name}`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="min-w-0 space-y-4">
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">File name</dt>
                    <dd className="font-medium break-all text-foreground">{tested.file.name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">File size</dt>
                    <dd className="text-foreground">{formatFileSize(tested.file.size)}</dd>
                  </div>
                  {tested.dimensions ? (
                    <div>
                      <dt className="text-xs font-medium text-muted-foreground">
                        Pixel dimensions
                      </dt>
                      <dd className="text-foreground">
                        {tested.dimensions.width} × {tested.dimensions.height} px
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => testedInputRef.current?.click()}
                    disabled={uploading}
                  >
                    <Replace aria-hidden="true" />
                    Replace tested image
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={removeTested}
                    disabled={uploading}
                  >
                    <Trash2 aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDraggingTested(true);
              }}
              onDragLeave={() => setDraggingTested(false)}
              onDrop={handleDropTested}
              className={cn(
                "flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors",
                draggingTested ? "border-primary bg-accent" : "border-input bg-muted/40",
              )}
            >
              <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <ImagePlus className="size-6" aria-hidden="true" />
              </div>
              <p className="mt-4 text-sm font-medium text-foreground">
                Drag and drop the tested PCB image here
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {detector === "keras"
                  ? "640 × 640 JPEG required for KerasCV"
                  : "Single-frame JPEG or PNG"}
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-4"
                onClick={() => testedInputRef.current?.click()}
                disabled={uploading}
              >
                Choose tested image
              </Button>
            </div>
          )}

          {testedError ? (
            <p role="alert" className="mt-3 text-sm font-medium text-danger">
              {testedError}
            </p>
          ) : null}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader
          title="Aligned reference image (optional)"
          description="Display-only template for side-by-side defect zoom comparison. Never sent to the detector."
        />
        <div className="space-y-4 p-5">
          <input
            ref={referenceInputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            aria-label="Aligned reference image file"
            className="sr-only"
            tabIndex={-1}
            disabled={uploading}
            onChange={(event) => {
              const files = event.target.files;
              chooseReferenceFile(files?.[0] ?? undefined);
              event.target.value = "";
            }}
          />

          {reference ? (
            <div className="grid gap-5 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                <img
                  src={reference.previewUrl}
                  alt={`Preview of reference ${reference.file.name}`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="min-w-0 space-y-4">
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">File name</dt>
                    <dd className="font-medium break-all text-foreground">{reference.file.name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground">File size</dt>
                    <dd className="text-foreground">{formatFileSize(reference.file.size)}</dd>
                  </div>
                  {reference.dimensions ? (
                    <div>
                      <dt className="text-xs font-medium text-muted-foreground">
                        Pixel dimensions
                      </dt>
                      <dd className="text-foreground">
                        {reference.dimensions.width} × {reference.dimensions.height} px
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => referenceInputRef.current?.click()}
                    disabled={uploading}
                  >
                    <Replace aria-hidden="true" />
                    Replace reference
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={removeReference}
                    disabled={uploading}
                  >
                    <Trash2 aria-hidden="true" />
                    Remove reference
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-input bg-muted/30 px-4 py-4">
              <p className="text-sm text-muted-foreground">
                No reference selected. Tested-board zoom still works without a reference.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => referenceInputRef.current?.click()}
                disabled={uploading}
              >
                <ImagePlus aria-hidden="true" />
                Add aligned reference
              </Button>
            </div>
          )}

          {referenceError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {referenceError}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            The reference must have the exact same pixel dimensions as the tested board and must
            already show the same aligned board region (matching dimensions alone do not prove
            alignment).
          </p>
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader
          title="Batch identifier (optional)"
          description="Tag this inspection for history filtering."
        />
        <div className="space-y-2 p-5">
          <Label htmlFor={batchInputId} className="text-xs font-medium text-muted-foreground">
            Board / batch identifier
          </Label>
          <Input
            id={batchInputId}
            name="batch_id"
            value={batchId}
            maxLength={MAX_BATCH_ID_LENGTH}
            placeholder="e.g. Batch A-104"
            disabled={uploading}
            aria-invalid={batchError ? true : undefined}
            onChange={(event) => {
              setBatchId(event.target.value);
              if (event.target.value.trim().length <= MAX_BATCH_ID_LENGTH) setBatchError(null);
            }}
            className="h-10 max-w-md bg-card"
          />
          {batchError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {batchError}
            </p>
          ) : null}
        </div>
      </Panel>

      {uploadError ? <ErrorNotice error={uploadError} title="Inspection request failed" /> : null}
      {ambiguousFailure ? (
        <Notice tone="warning" title="Connection interrupted during processing">
          <p>
            Django may have already saved and processed this inspection. Do not automatically
            resubmit; check Inspection History first to avoid duplicate records.
          </p>
        </Notice>
      ) : null}

      {uploading ? (
        <div className="space-y-2" role="status">
          <p className="text-sm text-muted-foreground">
            Uploading exact image bytes and running {DETECTOR_LABELS[detector]} CPU inference…
          </p>
          <IndeterminateBar label="Running PCB inspection on CPU" />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          className="h-10"
          disabled={
            uploading ||
            !tested ||
            testedError !== null ||
            referenceError !== null ||
            batchError !== null
          }
          aria-busy={uploading}
        >
          {uploading ? <Spinner /> : <Upload aria-hidden="true" />}
          {uploading ? "Inspecting on CPU…" : "Inspect board"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Limits: 10 MiB per file · 8 million pixels · 8192 px max edge. Server validation is
          authoritative.
        </p>
      </div>
    </form>
  );
}
