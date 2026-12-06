import { Outlet, createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { ErrorNotice } from "@/components/common/ErrorNotice";
import { Spinner } from "@/components/common/Indeterminate";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/features/auth/AuthProvider";
import { requireSession, safeRedirectPath } from "@/features/auth/guard";
import { session } from "@/lib/api/session";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: requireSession,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { isAuthenticated, isCheckingSession, sessionError, retrySession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isCheckingSession || isAuthenticated || sessionError) return;
    const reason = session.consumeEndReason();
    const target = safeRedirectPath(location.href);
    void navigate({
      to: "/login",
      search: {
        ...(reason === "expired" ? { reason: "expired" as const } : {}),
        ...(target ? { redirect: target } : {}),
      },
      replace: true,
    });
  }, [isAuthenticated, isCheckingSession, location.href, navigate, sessionError]);

  if (sessionError && !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="w-full max-w-lg">
          <ErrorNotice
            error={sessionError}
            title="Unable to verify session with Django"
            onRetry={() => void retrySession()}
            retryLabel="Retry connection"
          />
        </div>
      </div>
    );
  }

  if (isCheckingSession || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Spinner />
          Restoring reviewer session…
        </div>
      </div>
    );
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
