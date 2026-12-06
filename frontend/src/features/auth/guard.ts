import { redirect } from "@tanstack/react-router";

import { session } from "@/lib/api/session";

/** Only same-site paths are accepted as a place to return to after signing in. */
export function safeRedirectPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/login"))
    return undefined;
  return value;
}

/**
 * beforeLoad guard for signed-in pages.
 * On SSR or before the initial client `/api/session/` check completes, the layout waits
 * so a valid Django session cookie is restored across a page refresh.
 */
export function requireSession({ location }: { location: { href: string } }) {
  if (typeof window === "undefined") return;
  if (!session.isChecked()) return;
  if (!session.isAuthenticated()) {
    const target = safeRedirectPath(location.href);
    throw redirect({ to: "/login", search: target ? { redirect: target } : {} });
  }
}

/** beforeLoad guard for public landing/login: signed-in users go to the overview. */
export function redirectIfSignedIn() {
  if (typeof window === "undefined") return;
  if (session.isChecked() && session.isAuthenticated()) {
    throw redirect({ to: "/overview" });
  }
}
