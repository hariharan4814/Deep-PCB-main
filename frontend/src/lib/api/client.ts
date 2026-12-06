import type { Paginated, SessionInfo } from "@/lib/inspections/types";

import { buildApiUrl, type QueryParams } from "./config";
import { ApiError, errorFromResponse, isAbortError } from "./errors";
import { session } from "./session";

export const DEFAULT_TIMEOUT_MS = 30_000;

export interface RequestOptions {
  method?: "GET" | "POST";
  params?: QueryParams;
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as multipart/form-data; the browser supplies the Content-Type boundary. */
  formData?: FormData;
  /** Whether this endpoint requires an active Django session. Defaults to true. */
  requiresAuth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  accept?: string;
}

interface Envelope<T> {
  data: T;
  pagination?: {
    count: number;
    next: string | null;
    previous: string | null;
  };
  error: null;
}

async function send(
  url: string,
  options: RequestOptions,
  csrfToken: string | null,
): Promise<Response> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: options.accept ?? "application/json" };
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  }
  if (method !== "GET" && csrfToken) {
    headers["X-CSRFToken"] = csrfToken;
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onCallerAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", onCallerAbort, { once: true });
  }

  try {
    const init: RequestInit = {
      method,
      headers,
      credentials: "include",
      signal: controller.signal,
    };
    if (body !== undefined) init.body = body;
    return await fetch(url, init);
  } catch (error) {
    if (options.signal?.aborted && !timedOut) {
      throw isAbortError(error) ? error : new DOMException("Aborted", "AbortError");
    }
    if (timedOut) {
      throw new ApiError({
        kind: "timeout",
        message: "The server took too long to respond.",
      });
    }
    throw new ApiError({
      kind: "network",
      message: "The backend could not be reached.",
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onCallerAbort);
  }
}

let sessionBootstrapInFlight: Promise<SessionInfo> | null = null;

/** Fetches `/api/session/` once concurrently, syncing CSRF token and login state. */
export function fetchAndSyncSession(signal?: AbortSignal): Promise<SessionInfo> {
  if (!sessionBootstrapInFlight) {
    sessionBootstrapInFlight = (async () => {
      const response = await send(buildApiUrl("session"), signal ? { signal } : {}, null);
      if (!response.ok) throw await errorFromResponse(response);
      const envelope = (await response.json()) as Envelope<SessionInfo>;
      session.setFromServer({
        authenticated: envelope.data.authenticated,
        username: envelope.data.username,
        csrfToken: envelope.data.csrf_token,
      });
      return envelope.data;
    })().finally(() => {
      sessionBootstrapInFlight = null;
    });
  }
  return sessionBootstrapInFlight;
}

async function handleAuthOrCsrfFailure(error: ApiError, requiresAuth: boolean): Promise<never> {
  if (error.status !== 403) throw error;

  if (error.code === "csrf_failed") {
    // Refresh the CSRF token cleanly for the next user action without hiding the CSRF error.
    try {
      await fetchAndSyncSession();
    } catch {
      /* Preserve the original CSRF error if the refresh check also fails. */
    }
    throw error;
  }

  if (requiresAuth && error.code === "forbidden") {
    let authenticated = false;
    try {
      const current = await fetchAndSyncSession();
      authenticated = current.authenticated;
    } catch {
      authenticated = false;
    }
    if (!authenticated) {
      session.clear("expired");
      throw new ApiError({
        kind: "http",
        status: 403,
        code: "SESSION_EXPIRED",
        message: "Your session has expired. Sign in again.",
        details: error.details,
      });
    }
  }

  throw error;
}

export async function apiFetch(path: string, options: RequestOptions = {}): Promise<Response> {
  const url = buildApiUrl(path, options.params);
  const method = options.method ?? "GET";
  const requiresAuth = options.requiresAuth !== false;

  if (method !== "GET" && !session.getCsrfToken()) {
    await fetchAndSyncSession(options.signal);
  }

  const response = await send(url, options, session.getCsrfToken());
  if (!response.ok) {
    const error = await errorFromResponse(response);
    await handleAuthOrCsrfFailure(error, requiresAuth);
  }
  return response;
}

export async function apiJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiFetch(path, options);
  const envelope = (await response.json()) as Envelope<T>;
  return envelope.data;
}

export async function apiPaginated<T>(
  path: string,
  options: RequestOptions = {},
): Promise<Paginated<T>> {
  const response = await apiFetch(path, options);
  const envelope = (await response.json()) as Envelope<T[]>;
  return {
    results: envelope.data,
    count: envelope.pagination?.count ?? envelope.data.length,
    next: envelope.pagination?.next ?? null,
    previous: envelope.pagination?.previous ?? null,
  };
}
