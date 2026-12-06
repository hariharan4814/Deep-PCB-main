import { Download, Maximize, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { IconButton } from "@/components/common/IconButton";
import { Spinner } from "@/components/common/Indeterminate";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatConfidence } from "@/lib/inspections/format";
import { clampPan, fitScale, imageRect, type Size } from "@/lib/inspections/geometry";
import { defectColor, defectLabel } from "@/lib/inspections/status";
import type { Detection, Inspection } from "@/lib/inspections/types";
import { cn } from "@/lib/utils";

import { DefectTag } from "./badges";

export type ViewerKind = "tested" | "reference";

interface ViewState {
  scale: number | null;
  pan: { x: number; y: number };
}

const FIT_VIEW: ViewState = { scale: null, pan: { x: 0, y: 0 } };
const ZOOM_STEP = 1.25;

/** Keeps /media/ URLs relative to the active origin so Vite's proxy and canvas crops stay same-origin. */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(
      url,
      typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1",
    );
    if (parsed.pathname.startsWith("/media/")) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    /* Return original url if parsing fails. */
  }
  return url;
}

interface ImageViewerProps {
  inspection: Inspection;
  detections: Detection[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

export function ImageViewer({ inspection, detections, selectedId, onSelect }: ImageViewerProps) {
  const referenceAvailable = Boolean(inspection.reference_display_image_url);
  const [mode, setMode] = useState<ViewerKind>("tested");
  const [showBoxes, setShowBoxes] = useState(true);
  const [view, setView] = useState<ViewState>(FIT_VIEW);
  const [container, setContainer] = useState<Size>({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);
  const dragMoved = useRef(false);
  const switchId = useId();
  const [focusedBox, setFocusedBox] = useState<number | null>(null);

  useEffect(() => {
    if (!referenceAvailable && mode === "reference") {
      setMode("tested");
    }
  }, [referenceAvailable, mode]);

  useEffect(() => {
    setView(FIT_VIEW);
    setLoaded(false);
    setLoadError(false);
  }, [mode, inspection.id]);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const measure = () =>
      setContainer({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => dragCleanup.current?.(), []);

  const imageSize: Size =
    inspection.width && inspection.height
      ? { width: inspection.width, height: inspection.height }
      : { width: 640, height: 640 };

  const fit = fitScale(container, imageSize);
  const scale = view.scale ?? fit;
  const pan = useMemo(
    () => clampPan(container, imageSize, scale, view.pan),
    [container, imageSize.width, imageSize.height, scale, view.pan],
  );
  const stage = imageRect(container, imageSize, scale, pan);
  const pannable = stage.width > container.width + 0.5 || stage.height > container.height + 0.5;
  const minScale = Math.min(fit, 1) * 0.5;
  const maxScale = Math.max(8, fit * 4);

  const zoomBy = useCallback(
    (factor: number) => {
      setView((previous) => {
        const from = previous.scale ?? fit;
        const next = Math.min(maxScale, Math.max(minScale, from * factor));
        const ratio = next / from;
        return { scale: next, pan: { x: previous.pan.x * ratio, y: previous.pan.y * ratio } };
      });
    },
    [fit, maxScale, minScale],
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    dragMoved.current = false;
    if (event.button !== 0 || !pannable) return;
    const start = { x: event.clientX, y: event.clientY, pan };
    const move = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) dragMoved.current = true;
      if (!dragMoved.current) return;
      setView((previous) => ({
        scale: previous.scale ?? fit,
        pan: { x: start.pan.x + dx, y: start.pan.y + dy },
      }));
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      dragCleanup.current = null;
    };
    dragCleanup.current?.();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    dragCleanup.current = stop;
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const step = 40;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const delta = moves[event.key];
    if (delta && pannable) {
      event.preventDefault();
      setView((previous) => ({
        scale: previous.scale ?? fit,
        pan: { x: pan.x + delta[0], y: pan.y + delta[1] },
      }));
    } else if (event.key === "+" || event.key === "=") {
      zoomBy(ZOOM_STEP);
    } else if (event.key === "-") {
      zoomBy(1 / ZOOM_STEP);
    }
  };

  const rawDisplayUrl =
    mode === "reference" ? inspection.reference_display_image_url : inspection.display_image_url;
  const displayUrl = resolveMediaUrl(rawDisplayUrl);
  const srcWithRetry =
    displayUrl && retryCount > 0
      ? `${displayUrl}${displayUrl.includes("?") ? "&" : "?"}retry=${retryCount}`
      : displayUrl;

  const originalDownloadUrl = resolveMediaUrl(
    mode === "reference" ? inspection.reference_image_url : inspection.image_url,
  );

  const selectBox = (id: number) => {
    if (dragMoved.current) return;
    onSelect(selectedId === id ? null : id);
  };

  const boxesVisible =
    mode === "tested" && showBoxes && !loadError && inspection.width > 0 && inspection.height > 0;
  const classesShown = useMemo(
    () => [...new Set(detections.map((detection) => detection.class_name))],
    [detections],
  );
  const fontSize = 12 / scale;

  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {referenceAvailable ? (
            <div
              role="group"
              aria-label="Board view"
              className="inline-flex rounded-lg border border-border bg-muted p-0.5"
            >
              {(["tested", "reference"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={mode === option}
                  onClick={() => setMode(option)}
                  className={cn(
                    "cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    mode === option
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option === "tested" ? "Tested board" : "Aligned reference"}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-sm font-medium text-foreground">
              Tested board (native orientation)
            </span>
          )}

          {mode === "tested" && inspection.status === "completed" ? (
            <div className="flex items-center gap-2">
              <Switch id={switchId} checked={showBoxes} onCheckedChange={setShowBoxes} />
              <Label htmlFor={switchId} className="text-sm font-normal text-foreground">
                Show boxes
              </Label>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <IconButton
            label="Zoom out"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
            disabled={loadError || scale <= minScale + 1e-6}
          >
            <ZoomOut aria-hidden="true" />
          </IconButton>
          <span
            className="w-14 text-center text-sm tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            <span className="sr-only">Zoom </span>
            {Math.round(scale * 100)}%
          </span>
          <IconButton
            label="Zoom in"
            onClick={() => zoomBy(ZOOM_STEP)}
            disabled={loadError || scale >= maxScale - 1e-6}
          >
            <ZoomIn aria-hidden="true" />
          </IconButton>
          <IconButton label="Fit to view" onClick={() => setView(FIT_VIEW)} disabled={loadError}>
            <Maximize aria-hidden="true" />
          </IconButton>
          <IconButton
            label="Reset zoom to 100%"
            onClick={() => setView({ scale: 1, pan: { x: 0, y: 0 } })}
            disabled={loadError}
          >
            <RotateCcw aria-hidden="true" />
          </IconButton>
          {originalDownloadUrl ? (
            <a
              href={originalDownloadUrl}
              download
              aria-label={`Download original ${mode} image`}
              title={`Download original ${mode} image`}
              className="inline-flex size-9 items-center justify-center rounded-md border border-input bg-background text-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <Download className="size-4" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>

      <div
        ref={viewportRef}
        tabIndex={0}
        role="group"
        aria-label={`${mode === "tested" ? "Tested PCB" : "Aligned reference"} image viewer. Use arrow keys to pan and plus or minus to zoom.`}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
        className={cn(
          "relative h-[min(62vh,560px)] min-h-72 w-full overflow-hidden bg-muted select-none",
          pannable && "cursor-grab touch-none active:cursor-grabbing",
        )}
      >
        {srcWithRetry && !loadError ? (
          <div
            data-testid="image-stage"
            className="absolute"
            style={{ left: stage.left, top: stage.top, width: stage.width, height: stage.height }}
          >
            <img
              src={srcWithRetry}
              alt={
                mode === "tested"
                  ? "Tested PCB image in detector orientation"
                  : "Aligned reference PCB image (display only)"
              }
              draggable={false}
              onLoad={() => {
                setLoaded(true);
                setLoadError(false);
              }}
              onError={() => {
                setLoaded(false);
                setLoadError(true);
              }}
              className="block size-full"
            />
            {boxesVisible ? (
              <svg
                data-testid="detection-overlay"
                viewBox={`0 0 ${inspection.width} ${inspection.height}`}
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible"
              >
                {detections.map((detection) => {
                  const [xMin, yMin, xMax, yMax] = detection.bbox_xyxy;
                  const selected = detection.id === selectedId;
                  const color = defectColor(detection.class_name);
                  const text = `${defectLabel(detection.class_name)} ${formatConfidence(detection.confidence)}`;
                  const labelHeight = fontSize * 1.5;
                  const labelWidth = text.length * fontSize * 0.58 + fontSize;
                  const labelY = yMin - labelHeight < 0 ? yMin : yMin - labelHeight;
                  const labelX = Math.min(xMin, Math.max(0, inspection.width - labelWidth));
                  return (
                    <g
                      key={detection.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected}
                      aria-label={`${text} confidence, finding ${detection.id}`}
                      data-detection-id={detection.id}
                      className="cursor-pointer"
                      style={{ outline: "none" }}
                      onFocus={() => setFocusedBox(detection.id)}
                      onBlur={() =>
                        setFocusedBox((current) => (current === detection.id ? null : current))
                      }
                      onPointerDown={() => {
                        dragMoved.current = false;
                      }}
                      onClick={() => selectBox(detection.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelect(selected ? null : detection.id);
                        }
                      }}
                    >
                      <rect
                        className="box"
                        x={xMin}
                        y={yMin}
                        width={Math.max(0, xMax - xMin)}
                        height={Math.max(0, yMax - yMin)}
                        fill={color}
                        fillOpacity={selected ? 0.24 : 0.04}
                        stroke={color}
                        strokeWidth={selected ? 4 : 2}
                        vectorEffect="non-scaling-stroke"
                        pointerEvents="all"
                      />
                      {focusedBox === detection.id ? (
                        <rect
                          x={xMin}
                          y={yMin}
                          width={Math.max(0, xMax - xMin)}
                          height={Math.max(0, yMax - yMin)}
                          fill="none"
                          stroke="var(--card)"
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                          pointerEvents="none"
                        />
                      ) : null}
                      <rect
                        x={labelX}
                        y={labelY}
                        width={labelWidth}
                        height={labelHeight}
                        fill={color}
                        pointerEvents="none"
                      />
                      <text
                        x={labelX + fontSize * 0.5}
                        y={labelY + labelHeight * 0.72}
                        fontSize={fontSize}
                        fontWeight={selected ? 700 : 500}
                        fill="var(--primary-foreground)"
                        pointerEvents="none"
                      >
                        {text}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : null}
          </div>
        ) : null}

        {!loaded && !loadError && srcWithRetry ? (
          <div
            role="status"
            className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <Spinner />
            Loading image
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center"
          >
            <p className="text-sm font-medium text-foreground">The image could not be loaded</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Verify that Django is running and Vite is proxying /media/ requests.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(false);
                setRetryCount((n) => n + 1);
              }}
            >
              Try loading again
            </Button>
          </div>
        ) : null}
      </div>

      {mode === "tested" && boxesVisible && classesShown.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3">
          <span className="text-xs font-medium text-muted-foreground">Box colours</span>
          {classesShown.map((defectClass) => (
            <DefectTag key={defectClass} defectClass={defectClass} className="text-xs" />
          ))}
        </div>
      ) : null}
      {mode === "reference" ? (
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
          Aligned reference image (display only). Switch to Tested board to select or review defect
          boxes.
        </p>
      ) : null}
    </div>
  );
}
