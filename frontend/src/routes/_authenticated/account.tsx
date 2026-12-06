import { createFileRoute } from "@tanstack/react-router";
import { LogOut } from "lucide-react";

import { Panel, PanelHeader } from "@/components/common/Panel";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/AuthProvider";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => pageHead("Account", "Signed-in Django reviewer session details."),
  component: AccountPage,
});

function AccountPage() {
  const { username, logout } = useAuth();

  return (
    <>
      <PageHeader title="Account" description="Your active Django reviewer session." />
      <div className="max-w-2xl space-y-5">
        <Panel className="overflow-hidden">
          <PanelHeader
            title="Reviewer session"
            description="Authenticated via Django session cookie and CSRF protection."
          />
          <dl className="divide-y divide-border">
            <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
              <dt className="text-sm text-muted-foreground">Username</dt>
              <dd className="text-sm font-medium break-all text-foreground">{username ?? "—"}</dd>
            </div>
            <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
              <dt className="text-sm text-muted-foreground">Authentication</dt>
              <dd className="text-sm font-medium text-foreground">
                Django session (shared inspection history)
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">Sign out</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Ends your Django session on the backend and clears cached data in this browser.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => void logout()}>
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </Panel>
      </div>
    </>
  );
}
