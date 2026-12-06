import { isRedirect } from "@tanstack/react-router";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "@/features/auth/AuthProvider";
import { LoginForm } from "@/features/auth/LoginForm";
import { requireSession } from "@/features/auth/guard";
import { session } from "@/lib/api/session";

import { envelopeResponse, errorResponse, mockFetch, renderWithClient, signIn } from "./helpers";

afterEach(() => {
  act(() => session.reset());
  vi.unstubAllGlobals();
});

function renderLogin(onSuccess = vi.fn()) {
  renderWithClient(
    <AuthProvider>
      <LoginForm onSuccess={onSuccess} />
    </AuthProvider>,
  );
  return onSuccess;
}

function guardResult(): unknown {
  try {
    requireSession({ location: { href: "/inspections?page=2" } });
    return null;
  } catch (thrown) {
    return thrown;
  }
}

describe("login", () => {
  it("validates empty fields without calling the API", () => {
    signIn();
    act(() => session.clear("signed-out", "csrf-1"));
    const api = mockFetch(() => envelopeResponse({}));
    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your username.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(api.fn).not.toHaveBeenCalled();
  });

  it("signs in via Django session/CSRF and never writes to localStorage or sessionStorage", async () => {
    const api = mockFetch((call) => {
      if (call.url.endsWith("/session/")) {
        return envelopeResponse({ authenticated: false, username: null, csrf_token: "csrf-boot" });
      }
      if (call.url.endsWith("/session/login/")) {
        return envelopeResponse({ username: "reviewer", csrf_token: "csrf-rotated" });
      }
      throw new Error(`Unexpected: ${call.url}`);
    });
    const onSuccess = renderLogin();

    await waitFor(() => expect(session.isChecked()).toBe(true));

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "reviewer" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "pw-123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ username: "reviewer" }));
    const loginCall = api.calls.find((c) => c.url.endsWith("/session/login/"));
    expect(JSON.parse(String(loginCall?.init.body))).toEqual({
      username: "reviewer",
      password: "pw-123456",
    });
    expect(loginCall?.headers["X-CSRFToken"]).toBe("csrf-boot");
    expect(session.isAuthenticated()).toBe(true);
    expect(session.getCsrfToken()).toBe("csrf-rotated");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("shows Django's 403 message when credentials are invalid", async () => {
    mockFetch((call) => {
      if (call.url.endsWith("/session/")) {
        return envelopeResponse({ authenticated: false, username: null, csrf_token: "csrf-boot" });
      }
      return errorResponse(403, "forbidden", "Invalid username or password.");
    });
    const onSuccess = renderLogin();

    await waitFor(() => expect(session.isChecked()).toBe(true));

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "reviewer" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Invalid username or password.")).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(session.isAuthenticated()).toBe(false);
  });
});

describe("protected navigation", () => {
  it("redirects signed-out visitors to sign in once session check completed", () => {
    session.setFromServer({ authenticated: false, username: null, csrfToken: "csrf-1" });
    const thrown = guardResult();
    expect(isRedirect(thrown)).toBe(true);
    expect(thrown).toMatchObject({
      options: { to: "/login", search: { redirect: "/inspections?page=2" } },
    });
  });

  it("lets signed-in users through, and blocks again after sign-out", () => {
    signIn();
    expect(guardResult()).toBeNull();
    session.clear();
    expect(isRedirect(guardResult())).toBe(true);
  });
});
