export const DETECTORS = ["keras", "ultralytics"] as const;
export type DetectorId = (typeof DETECTORS)[number];

export const INSPECTION_STATUSES = ["processing", "completed", "failed"] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export const DEFECT_CLASSES = ["open", "short", "mousebite", "spur", "copper", "pin-hole"] as const;
export type DefectClass = (typeof DEFECT_CLASSES)[number];

export const REVIEW_DECISIONS = ["confirmed", "rejected", "corrected"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export type ReviewStatus = "pending" | ReviewDecision;

export interface Review {
  id: number;
  decision: ReviewDecision;
  corrected_class_id: number | null;
  corrected_class_name: string;
  comment: string;
  reviewer_name: string;
  created_at: string;
}

export interface Detection {
  id: number;
  class_id: number;
  class_name: string;
  confidence: number;
  bbox_xyxy: [number, number, number, number];
  review_status: ReviewStatus;
  latest_review: Review | null;
  reviews: Review[];
}

export interface ModelInfo {
  detector?: string;
  filename?: string;
  sha256?: string;
  size_bytes?: number;
  classes?: Record<string, string>;
  class_mapping_source?: string;
  environment?: Record<string, string>;
  settings?: {
    device?: string;
    imgsz?: number;
    conf?: number;
    iou?: number;
    max_detections?: number;
  };
  input?: string;
  inference_seconds?: number;
  model_load_seconds?: number;
  test_only?: boolean;
}

export interface Inspection {
  id: number;
  batch_id: string;
  detector_name: DetectorId;
  status: InspectionStatus;
  image_url: string;
  reference_image_url: string | null;
  display_image_url: string;
  reference_display_image_url: string | null;
  width: number;
  height: number;
  image_sha256: string;
  reference_sha256: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  model_info: ModelInfo;
  error_code: string;
  error_message: string;
  detections: Detection[];
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface SessionInfo {
  authenticated: boolean;
  username: string | null;
  csrf_token: string;
}

export interface DetectorHealth {
  available: boolean;
  state: string;
  model?: ModelInfo | null;
  message?: string;
}

export interface HealthStatus {
  backend: string;
  selected_detector: DetectorId;
  detector: DetectorHealth;
}

export const HISTORY_PAGE_SIZE = 10;
