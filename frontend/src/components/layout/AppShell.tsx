import { Link, useRouterState } from "@tanstack/react-router";
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanSearch,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useAuth } from "@/features/auth/AuthProvider";
import { cn } from "@/lib/utils";

import { Brand } from "./Logo";

type NavTarget = "/overview" | "/inspections/new" | "/inspections" | "/account";

const NAV_ITEMS: ReadonlyArray<{ to: NavTarget; label: string; icon: LucideIcon }> = [
  { to: "/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/inspections/new", label: "New Inspection", icon: ScanSearch },
  { to: "/inspections", label: "Inspection History", icon: ClipboardList },
  { to: "/account", label: "Account", icon: UserRound },
];

function activeTarget(pathname: string): NavTarget | null {
  if (pathname.startsWith("/overview")) return "/overview";
  if (pathname.startsWith("/inspections/new")) return "/inspections/new";
  if (pathname.startsWith("/inspections")) return "/inspections";
  if (pathname.startsWith("/account")) return "/account";
  return null;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { username, logout } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const active = activeTarget(pathname);

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Brand />
      </div>
      <nav aria-label="Main" className="flex-1 space-y-1 px-3 py-2">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
          const isActive = active === to;
          return (
            <Link
              key={to}
              to={to}
              {...(onNavigate ? { onClick: onNavigate } : {})}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon
                className="size-4 shrink-0 transition-transform duration-200 group-hover:scale-110"
                aria-hidden="true"
              />
              <span className="transition-transform duration-200 group-hover:translate-x-0.5">
                {label}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <UserRound className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Signed in as</p>
            <p className="truncate text-sm font-medium text-foreground">{username ?? "—"}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          className="mt-3 w-full"
          onClick={() => void logout()}
        >
          <LogOut aria-hidden="true" />
          Sign out
        </Button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow-panel"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-card lg:block">
        <SidebarContent />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-4 lg:hidden">
        <Brand className="min-w-0 [&_svg]:size-8" />
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" size="icon" aria-label="Open navigation menu">
              <Menu aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 max-w-[85vw] p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Move between sections of PCB Inspector.
            </SheetDescription>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </SheetContent>
        </Sheet>
      </header>

      <div className="lg:pl-64">
        <main
          id="main-content"
          className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          {/* Re-keyed per page so each one eases in. */}
          <div key={pathname} data-anim className="animate-page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
