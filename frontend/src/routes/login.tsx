import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { Notice } from "@/components/common/Notice";
import { AuthCard } from "@/features/auth/AuthCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { LoginForm } from "@/features/auth/LoginForm";
import { redirectIfSignedIn, safeRedirectPath } from "@/features/auth/guard";
import { pageHead } from "@/lib/seo";

interface LoginSearch {
  redirect?: string;
  reason?: "expired";
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => {
    const result: LoginSearch = {};
    const target = safeRedirectPath(search["redirect"]);
    if (target) result.redirect = target;
    if (search["reason"] === "expired") result.reason = "expired";
    return result;
  },
  beforeLoad: redirectIfSignedIn,
  head: () =>
    pageHead("Sign in", "Sign in to PCB Inspector with your Django reviewer credentials."),
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const router = useRouter();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;
    if (search.redirect) router.history.push(search.redirect);
    else void navigate({ to: "/overview", replace: true });
  }, [isAuthenticated, navigate, router.history, search.redirect]);

  return (
    <AuthCard
      title="Reviewer sign in"
      description="Sign in with your Django reviewer username and password."
      footer={
        <span className="text-xs">
          Accounts are managed in Django (`manage.py createsuperuser` or Django Admin).
        </span>
      }
    >
      {search.reason === "expired" ? (
        <Notice tone="warning" title="Your session has ended" className="mb-4">
          <p>Sign in again to continue.</p>
        </Notice>
      ) : null}
      <LoginForm
        onSuccess={() => {
          if (search.redirect) router.history.push(search.redirect);
          else void navigate({ to: "/overview" });
        }}
      />
    </AuthCard>
  );
}
