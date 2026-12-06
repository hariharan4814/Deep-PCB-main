import type {
  Detection,
  DetectorId,
  HealthStatus,
  Inspection,
  Paginated,
  ReviewDecision,
  SessionInfo,
} from "@/lib/inspections/types";

import { apiJson, apiPaginated, fetchAndSyncSession } from "./client";
import { session } from "./session";

/** CPU inference with cold Keras model load + tracing can take up to PCB_KERAS_TIMEOUT (180s). */
export const INSPECTION_TIMEOUT_MS = 185_000;

export function getSession(signal?: AbortSignal): Promise<SessionInfo> {
  return fetchAndSyncSession(signal);
}

export async function loginSession(input: {
  username: string;
  password: string;
}): Promise<{ username: string; csrf_token: string }> {
  if (!session.getCsrfToken()) {
    await fetchAndSyncSession();
  }
  const data = await apiJson<{ username: string; csrf_token: string }>("session/login", {
    method: "POST",
    json: input,
    requiresAuth: false,
  });
  session.setFromServer({
    authenticated: true,
    username: data.username,
    csrfToken: data.csrf_token,
  });
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    const data = await apiJson<{ authenticated: boolean; csrf_token: string }>("session/logout", {
      method: "POST",
    });
    session.clear("signed-out", data.csrf_token);
  } catch (error) {
    // If already unauthenticated/expired on the server, still clear local session state.
    session.clear("signed-out");
    throw error;
  }
}

export function getHealth(
  detector: DetectorId = "keras",
  signal?: AbortSignal,
): Promise<HealthStatus> {
  return apiJson<HealthStatus>("health", {
    params: { detector },
    requiresAuth: false,
    timeoutMs: detector === "keras" ? 60_000 : 15_000,
    ...(signal ? { signal } : {}),
  });
}

export interface InspectionListFilters {
  page?: number;
  batch_id?: string;
}

export function listInspections(
  filters: InspectionListFilters = {},
  signal?: AbortSignal,
): Promise<Paginated<Inspection>> {
  return apiPaginated<Inspection>("inspections", {
    params: {
      page: filters.page && filters.page > 1 ? filters.page : undefined,
      batch_id: filters.batch_id?.trim() ? filters.batch_id.trim() : undefined,
    },
    ...(signal ? { signal } : {}),
  });
}

export function getInspection(id: string | number, signal?: AbortSignal): Promise<Inspection> {
  return apiJson<Inspection>(
    `inspections/${encodeURIComponent(String(id))}`,
    signal ? { signal } : {},
  );
}

export interface CreateInspectionInput {
  image: File;
  referenceImage?: File | null;
  batchId?: string;
  detector: DetectorId;
}

/**
 * Uploads exact image bytes and runs synchronous CPU prediction.
 * Never retried automatically because Django may have already created the inspection.
 */
export function createInspection(input: CreateInspectionInput): Promise<Inspection> {
  const formData = new FormData();
  formData.append("image", input.image);
  if (input.referenceImage) {
    formData.append("reference_image", input.referenceImage);
  }
  formData.append("batch_id", (input.batchId ?? "").trim());
  formData.append("detector", input.detector);
  return apiJson<Inspection>("inspections", {
    method: "POST",
    formData,
    timeoutMs: INSPECTION_TIMEOUT_MS,
  });
}

export interface CreateReviewInput {
  decision: ReviewDecision;
  corrected_class_id?: number;
  comment?: string;
}

export function createReview(detectionId: number, input: CreateReviewInput): Promise<Detection> {
  const payload: Record<string, unknown> = {
    decision: input.decision,
  };
  if (input.decision === "corrected" && input.corrected_class_id !== undefined) {
    payload["corrected_class_id"] = input.corrected_class_id;
  }
  if (input.comment !== undefined && input.comment !== "") {
    payload["comment"] = input.comment;
  }
  return apiJson<Detection>(`detections/${detectionId}/reviews`, {
    method: "POST",
    json: payload,
  });
}
