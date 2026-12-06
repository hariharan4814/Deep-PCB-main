import { LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";

import { ErrorNotice } from "@/components/common/ErrorNotice";
import { Spinner } from "@/components/common/Indeterminate";
import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { ApiError, fieldErrorsFrom } from "@/lib/api/errors";

import { useAuth } from "./AuthProvider";
import { FormField } from "./FormField";

export function LoginForm({ onSuccess }: { onSuccess: (user: { username: string }) => void }) {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const next: { username?: string; password?: string } = {};
    if (username.trim() === "") next.username = "Enter your username.";
    if (password === "") next.password = "Enter your password.";
    setErrors(next);
    setSubmitError(null);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const user = await login(username.trim(), password);
      onSuccess(user);
    } catch (error) {
      const fields = fieldErrorsFrom(error);
      const fromServer: { username?: string; password?: string } = {};
      if (fields["username"]) fromServer.username = fields["username"];
      if (fields["password"]) fromServer.password = fields["password"];
      setErrors(fromServer);
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const badCredentials =
    submitError instanceof ApiError &&
    submitError.kind === "http" &&
    (submitError.status === 401 ||
      (submitError.status === 403 && submitError.code !== "csrf_failed"));

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {submitError ? (
        badCredentials ? (
          <Notice tone="danger" title="Sign in failed">
            <p>{(submitError as ApiError).message}</p>
          </Notice>
        ) : (
          <ErrorNotice error={submitError} />
        )
      ) : null}
      <FormField
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        error={errors.username}
        disabled={submitting}
      />
      <FormField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={errors.password}
        disabled={submitting}
      />
      <Button type="submit" className="h-10 w-full" disabled={submitting} aria-busy={submitting}>
        {submitting ? <Spinner /> : <LogIn aria-hidden="true" />}
        {submitting ? "Signing in" : "Sign in"}
      </Button>
    </form>
  );
}
