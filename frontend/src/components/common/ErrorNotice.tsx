import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { API_BASE_URL } from "@/lib/api/config";
import { ApiError } from "@/lib/api/errors";

import { Notice } from "./Notice";

export function describeError(error: unknown): {
  title: string;
  message: string;
  connection: boolean;
} {
  if (error instanceof ApiError) {
    if (error.kind === "network") {
      return { title: "Cannot reach the backend", message: error.message, connection: true };
    }
    if (error.kind === "timeout") {
      return {
        title: "The backend did not respond in time",
        message: error.message,
        connection: true,
      };
    }
    if (error.code === "csrf_failed") {
      return {
        title: "CSRF verification failed",
        message: error.message || "Refresh the page or session token and try again.",
        connection: false,
      };
    }
    if (error.code === "SESSION_EXPIRED") {
      return {
        title: "Session expired",
        message: error.message || "Your session has expired. Sign in again.",
        connection: false,
      };
    }
    if (error.code === "model_unavailable") {
      return {
        title: "Detector unavailable",
        message: error.message,
        connection: false,
      };
    }
    if (error.code === "inference_failed" || error.code === "processing_failed") {
      return {
        title: "Inspection processing failed",
        message: error.message,
        connection: false,
      };
    }
    if (error.code === "validation_error") {
      return {
        title: "Validation failed",
        message: error.message,
        connection: false,
      };
    }
    return { title: "Request failed", message: error.message, connection: false };
  }
  return {
    title: "Something went wrong",
    message: "An unexpected error occurred.",
    connection: false,
  };
}

/** Shown when the Django backend cannot be reached. */
export function ConnectionHelp() {
  return (
    <ul className="list-disc space-y-1 pl-5">
      <li>
        Ensure the Django backend is running at{" "}
        <span className="font-medium">http://127.0.0.1:8000</span> and reachable through{" "}
        <span className="break-all font-medium">{API_BASE_URL}</span>.
      </li>
      <li>
        Check that the Vite dev proxy forwards <span className="font-medium">/api</span> and{" "}
        <span className="font-medium">/media</span> to Django on the same origin.
      </li>
    </ul>
  );
}

export function ErrorNotice({
  error,
  title,
  onRetry,
  retryLabel = "Try again",
  retrying = false,
  extraActions,
  className,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  extraActions?: ReactNode;
  className?: string;
}) {
  const info = describeError(error);
  const actions =
    onRetry || extraActions ? (
      <>
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
            <RefreshCw className={retrying ? "animate-spin" : undefined} aria-hidden="true" />
            {retryLabel}
          </Button>
        ) : null}
        {extraActions}
      </>
    ) : undefined;
  return (
    <Notice
      tone="danger"
      title={title ?? info.title}
      actions={actions}
      {...(className ? { className } : {})}
    >
      <p>{info.message}</p>
      {info.connection ? <ConnectionHelp /> : null}
    </Notice>
  );
}
