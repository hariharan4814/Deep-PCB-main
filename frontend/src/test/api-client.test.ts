import { afterEach, describe, expect, it, vi } from "vitest";

import { apiJson, apiPaginated } from "@/lib/api/client";
import { buildApiUrl, getInspectionReportUrl, normalizeBaseUrl } from "@/lib/api/config";
import { createInspection, loginSession, logoutSession } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { session } from "@/lib/api/session";

import { envelopeResponse, errorResponse, mockFetch, paginatedResponse, signIn } from "./helpers";

afterEach(() => {
  session.reset();
  vi.unstubAllGlobals();
});

describe("API URLs", () => {
  it("normalises trailing slashes and builds report URLs", () => {
    expect(normalizeBaseUrl("/api///")).toBe("/api");
    expect(buildApiUrl("/inspections/", { page: 2, batch_id: "" }, "/api/")).toBe(
      "/api/inspections/?page=2",
    );
    expect(buildApiUrl("session/login", undefined, "/api")).toBe("/api/session/login/");
    expect(getInspectionReportUrl(15, "/api")).toBe("/api/inspections/15/report/");
  });
});

describe("Django session & CSRF flow", () => {
  it("bootstraps CSRF, logs in, and rotates to the new CSRF token", async () => {
    const api = mockFetch((call) => {
      if (call.url.endsWith("/session/")) {
        return envelopeResponse({ authenticated: false, username: null, csrf_token: "csrf-1" });
      }
      if (call.url.endsWith("/session/login/")) {
        return envelopeResponse({ username: "reviewer", csrf_token: "csrf-2-rotated" });
      }
      if (call.url.endsWith("/inspections/") && call.method === "POST") {
        return envelopeResponse({ id: 9 }, 201);
      }
      throw new Error(`Unexpected: ${call.method} ${call.url}`);
    });

    await loginSession({ username: "reviewer", password: "secret" });
    expect(session.isAuthenticated()).toBe(true);
    expect(session.getUsername()).toBe("reviewer");
    expect(session.getCsrfToken()).toBe("csrf-2-rotated");
    expect(api.calls[1]?.headers["X-CSRFToken"]).toBe("csrf-1");
    expect(api.calls[1]?.init.credentials).toBe("include");

    const file = new File([new Uint8Array([1, 2, 3])], "board.jpg", { type: "image/jpeg" });
    await createInspection({ image: file, detector: "keras", batchId: "Batch-1" });
    expect(api.calls[2]?.headers["X-CSRFToken"]).toBe("csrf-2-rotated");
  });

  it("marks session expired when a protected call receives 403 forbidden and /session confirms unauthenticated", async () => {
    signIn("reviewer", "csrf-1");
    const api = mockFetch((call) => {
      if (call.url.endsWith("/inspections/")) {
        return errorResponse(403, "forbidden", "Authentication credentials were not provided.");
      }
      if (call.url.endsWith("/session/")) {
        return envelopeResponse({ authenticated: false, username: null, csrf_token: "csrf-fresh" });
      }
      throw new Error(`Unexpected: ${call.url}`);
    });

    await expect(apiPaginated("inspections")).rejects.toMatchObject({
      status: 403,
      code: "SESSION_EXPIRED",
    });
    expect(session.isAuthenticated()).toBe(false);
    expect(session.consumeEndReason()).toBe("expired");
    expect(api.fn).toHaveBeenCalledTimes(2);
  });

  it("preserves csrf_failed distinctly without falsely expiring an active session", async () => {
    signIn("reviewer", "stale-csrf");
    mockFetch((call) => {
      if (call.url.endsWith("/detections/1/reviews/")) {
        return errorResponse(
          403,
          "csrf_failed",
          "CSRF verification failed. Refresh the session token and try again.",
        );
      }
      if (call.url.endsWith("/session/")) {
        return envelopeResponse({
          authenticated: true,
          username: "reviewer",
          csrf_token: "csrf-refreshed",
        });
      }
      throw new Error(`Unexpected: ${call.url}`);
    });

    await expect(
      apiJson("detections/1/reviews", { method: "POST", json: { decision: "confirmed" } }),
    ).rejects.toMatchObject({ status: 403, code: "csrf_failed" });

    expect(session.isAuthenticated()).toBe(true);
    expect(session.getCsrfToken()).toBe("csrf-refreshed");
  });

  it("clears session on logout", async () => {
    signIn("reviewer", "csrf-1");
    mockFetch(() => envelopeResponse({ authenticated: false, csrf_token: "csrf-after-logout" }));

    await logoutSession();
    expect(session.isAuthenticated()).toBe(false);
    expect(session.getUsername()).toBeNull();
    expect(session.getCsrfToken()).toBe("csrf-after-logout");
  });

  it("reports a connection failure without clearing session", async () => {
    signIn();
    mockFetch(() => {
      throw new TypeError("Failed to fetch");
    });

    await expect(apiPaginated("inspections")).rejects.toBeInstanceOf(ApiError);
    expect(session.isAuthenticated()).toBe(true);
  });
});
