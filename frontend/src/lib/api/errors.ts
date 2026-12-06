export type ApiErrorKind = "http" | "network" | "timeout";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly data: unknown;

  constructor(init: {
    kind: ApiErrorKind;
    message: string;
    status?: number;
    code?: string;
    details?: unknown;
    data?: unknown;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.kind = init.kind;
    this.status = init.status ?? 0;
    this.code = init.code ?? "";
    this.details = init.details;
    this.data = init.data;
  }

  /** True when no HTTP response arrived, so the server-side outcome is unknown. */
  get isAmbiguous(): boolean {
    return this.kind !== "http";
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError({
    kind: "network",
    message: error instanceof Error ? error.message : "Unexpected error.",
  });
}

const STATUS_MESSAGES: Record<number, string> = {
  400: "The request was not valid. Check the values and try again.",
  401: "You are not signed in, or your session has expired.",
  403: "Authentication or permission check failed.",
  404: "The requested item was not found.",
  413: "The upload is too large for the server.",
  415: "The server does not accept this type of content.",
  500: "The server ran into an internal error.",
  503: "The selected PCB detector is unavailable.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstText(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = firstText(item);
      if (text) return text;
    }
  }
  return null;
}

/** Builds an ApiError from an unsuccessful Django/DRF response. */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  const status = response.status;
  const fallback =
    STATUS_MESSAGES[status] ?? `The server responded with an error (HTTP ${status}).`;
  let body: unknown = null;
  try {
    const type = response.headers.get("content-type") ?? "";
    if (type.includes("json")) body = await response.json();
  } catch {
    body = null;
  }

  if (isRecord(body)) {
    const envelope = body["error"];
    const payloadData = body["data"] ?? null;
    if (isRecord(envelope)) {
      const details = envelope["details"];
      let message = firstText(envelope["message"]) ?? fallback;
      if (message === "Request validation failed." && isRecord(details)) {
        const firstField = Object.values(details).map(firstText).find(Boolean);
        if (firstField) message = firstField;
      }
      return new ApiError({
        kind: "http",
        status,
        code: typeof envelope["code"] === "string" ? envelope["code"] : "",
        message,
        details,
        data: payloadData,
      });
    }
    const detail = firstText(body["detail"]);
    if (detail) {
      return new ApiError({
        kind: "http",
        status,
        code: typeof body["code"] === "string" ? body["code"] : "",
        message: detail,
        data: payloadData,
      });
    }
    return new ApiError({
      kind: "http",
      status,
      message: fallback,
      details: body,
      data: payloadData,
    });
  }
  return new ApiError({ kind: "http", status, message: fallback });
}

/** Extracts per-field validation messages from an error's details, when present. */
export function fieldErrorsFrom(error: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!(error instanceof ApiError) || !isRecord(error.details)) return result;
  for (const [key, value] of Object.entries(error.details)) {
    const text = firstText(value);
    if (text) result[key] = text;
  }
  return result;
}
