import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";

import { session } from "@/lib/api/session";
import type { Detection, Inspection, Review } from "@/lib/inspections/types";

// Mocked API responses live only in tests; the application never uses them.

export const TEST_ID = 42;

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function envelopeResponse<T>(data: T, status = 200) {
  return jsonResponse({ data, error: null }, status);
}

export function paginatedResponse<T>(
  data: T[],
  pagination: { count: number; next: string | null; previous: string | null },
  status = 200,
) {
  return jsonResponse({ data, pagination, error: null }, status);
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
  data: unknown = null,
) {
  return jsonResponse(
    {
      data,
      error: { code, message, ...(details !== undefined ? { details } : {}) },
    },
    status,
  );
}

export interface RecordedCall {
  url: string;
  method: string;
  init: RequestInit;
  headers: Record<string, string>;
}

export function mockFetch(handler: (call: RecordedCall) => Response | Promise<Response>) {
  const calls: RecordedCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: RecordedCall = {
      url: String(input),
      method: init?.method ?? "GET",
      init: init ?? {},
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    return handler(call);
  });
  vi.stubGlobal("fetch", fn);
  const count = (suffix: string, method = "GET") =>
    calls.filter((call) => call.url.split("?")[0]?.endsWith(suffix) && call.method === method)
      .length;
  return { fn, calls, count };
}

export function signIn(username = "reviewer", csrfToken = "csrf-initial") {
  session.setFromServer({ authenticated: true, username, csrfToken });
}

export function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const result = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { client, ...result };
}

export function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    id: 100,
    decision: "confirmed",
    corrected_class_id: null,
    corrected_class_name: "",
    comment: "",
    reviewer_name: "reviewer",
    created_at: "2026-12-06T14:00:00Z",
    ...overrides,
  };
}

export function makeDetection(overrides: Partial<Detection> = {}): Detection {
  return {
    id: 1,
    class_id: 0,
    class_name: "open",
    confidence: 0.92,
    bbox_xyxy: [120.5, 200, 160.5, 240],
    review_status: "pending",
    latest_review: null,
    reviews: [],
    ...overrides,
  };
}

export const DEFAULT_CLASSES = {
  "0": "open",
  "1": "short",
  "2": "mousebite",
  "3": "spur",
  "4": "copper",
  "5": "pin-hole",
};

export function makeInspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    id: TEST_ID,
    batch_id: "Batch-A",
    detector_name: "keras",
    status: "completed",
    image_url: "/media/inspections/original.jpg",
    reference_image_url: null,
    display_image_url: "/media/inspections/display.png",
    reference_display_image_url: null,
    width: 640,
    height: 640,
    image_sha256: "a".repeat(64),
    reference_sha256: "",
    created_at: "2026-12-06T14:00:00Z",
    updated_at: "2026-12-06T14:00:01Z",
    completed_at: "2026-12-06T14:00:01Z",
    model_info: {
      detector: "keras",
      filename: "pcb_yolov8_detector.keras",
      sha256: "71caf40688e0b57f61aa563ad3e83d5a8c7ed03f14fc442cd98c7f75a42c8046",
      classes: DEFAULT_CLASSES,
      settings: { device: "cpu", imgsz: 640, conf: 0.2, iou: 0.7 },
      inference_seconds: 1.25,
    },
    error_code: "",
    error_message: "",
    detections: [makeDetection()],
    ...overrides,
  };
}
