import {
  DEFECT_CLASSES,
  DETECTORS,
  INSPECTION_STATUSES,
  REVIEW_DECISIONS,
  type DefectClass,
  type DetectorId,
  type InspectionStatus,
  type ReviewDecision,
  type ReviewStatus,
} from "./types";

export type Tone = "neutral" | "info" | "success" | "danger" | "warning";

export const DETECTOR_LABELS: Record<DetectorId, string> = {
  keras: "KerasCV",
  ultralytics: "Ultralytics",
};

export const DETECTOR_DESCRIPTIONS: Record<DetectorId, string> = {
  keras: "Verified local .keras model on CPU (requires 640 × 640 JPEG tested image).",
  ultralytics: "Default Ultralytics YOLOv8 path (requires trained PCB .pt checkpoint).",
};

export function isDetectorId(value: unknown): value is DetectorId {
  return typeof value === "string" && (DETECTORS as readonly string[]).includes(value);
}

export function detectorLabel(value: string): string {
  return isDetectorId(value) ? DETECTOR_LABELS[value] : value;
}

export const STATUS_LABELS: Record<InspectionStatus, string> = {
  processing: "Processing",
  completed: "Completed",
  failed: "Failed",
};

export const STATUS_TONES: Record<InspectionStatus, Tone> = {
  processing: "info",
  completed: "success",
  failed: "danger",
};

export function isInspectionStatus(value: unknown): value is InspectionStatus {
  return typeof value === "string" && (INSPECTION_STATUSES as readonly string[]).includes(value);
}

export const DEFECT_LABELS: Record<DefectClass, string> = {
  open: "Open circuit",
  short: "Short circuit",
  mousebite: "Mousebite",
  spur: "Spur",
  copper: "Spurious copper",
  "pin-hole": "Pin hole",
};

/** CSS custom properties defined in src/styles.css, one per canonical class. */
const DEFECT_COLOR_VARS: Record<DefectClass, string> = {
  open: "var(--defect-open)",
  short: "var(--defect-short)",
  mousebite: "var(--defect-mousebite)",
  spur: "var(--defect-spur)",
  copper: "var(--defect-copper)",
  "pin-hole": "var(--defect-pin-hole)",
};

export function isDefectClass(value: unknown): value is DefectClass {
  return typeof value === "string" && (DEFECT_CLASSES as readonly string[]).includes(value);
}

/** Friendly label for display; the canonical value is what goes to the API. */
export function defectLabel(value: string): string {
  return isDefectClass(value) ? DEFECT_LABELS[value] : value;
}

export function defectColor(value: string): string {
  return isDefectClass(value) ? DEFECT_COLOR_VARS[value] : "var(--defect-other)";
}

export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  pending: "Pending review",
  confirmed: "Confirmed",
  rejected: "Rejected",
  corrected: "Corrected",
};

export const REVIEW_TONES: Record<ReviewStatus, Tone> = {
  pending: "neutral",
  confirmed: "success",
  rejected: "warning",
  corrected: "info",
};

export function isReviewDecision(value: unknown): value is ReviewDecision {
  return typeof value === "string" && (REVIEW_DECISIONS as readonly string[]).includes(value);
}

export const MODEL_UNAVAILABLE_CODE = "model_unavailable";
export const INFERENCE_FAILED_CODE = "inference_failed";
export const PROCESSING_FAILED_CODE = "processing_failed";

export const MODEL_UNAVAILABLE_MESSAGE =
  "The selected PCB detector or checkpoint is unavailable on the backend. Check detector status or select KerasCV if available.";
export const ZERO_DETECTION_MESSAGE = "No defects detected at the fixed model settings.";
export const VISUAL_ONLY_NOTE =
  "Visual inspection highlights suspected visible defects. It does not verify electrical functionality.";
