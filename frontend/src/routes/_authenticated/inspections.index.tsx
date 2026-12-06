import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FilterX,
  Plus,
  RefreshCw,
  Search,
  SearchX,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { ErrorNotice } from "@/components/common/ErrorNotice";
import { Panel } from "@/components/common/Panel";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InspectionTable, InspectionTableSkeleton } from "@/features/inspections/InspectionTable";
import { listInspections } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/inspections/query-keys";
import { HISTORY_PAGE_SIZE } from "@/lib/inspections/types";
import { pageHead } from "@/lib/seo";

interface HistorySearch {
  page?: number;
  batch_id?: string;
}

function buildSearch(page: number, batchId: string): HistorySearch {
  const result: HistorySearch = {};
  if (page > 1) result.page = page;
  const trimmed = batchId.trim();
  if (trimmed !== "") result.batch_id = trimmed;
  return result;
}

export const Route = createFileRoute("/_authenticated/inspections/")({
  validateSearch: (search: Record<string, unknown>): HistorySearch => {
    const page = Number(search["page"]);
    const batch = typeof search["batch_id"] === "string" ? search["batch_id"] : "";
    return buildSearch(Number.isInteger(page) && page > 0 ? page : 1, batch);
  },
  head: () =>
    pageHead(
      "Inspection history",
      "Browse saved PCB inspections, newest first, and filter by exact batch identifier.",
    ),
  component: HistoryPage,
});

function HistoryPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const page = search.page ?? 1;
  const batchId = search.batch_id ?? "";
  const [batchInput, setBatchInput] = useState(batchId);
  const filtersActive = batchId !== "";

  useEffect(() => {
    setBatchInput(batchId);
  }, [batchId]);

  const filters = {
    page,
    ...(batchId ? { batch_id: batchId } : {}),
  };

  const query = useQuery({
    queryKey: queryKeys.inspectionList(filters),
    queryFn: ({ signal }) => listInspections(filters, signal),
    placeholderData: keepPreviousData,
  });

  const go = (nextPage: number, nextBatch: string) =>
    void navigate({ to: ".", search: buildSearch(nextPage, nextBatch) });

  const handleFilterSubmit = (event: FormEvent) => {
    event.preventDefault();
    go(1, batchInput);
  };

  const data = query.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.count / HISTORY_PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title="Inspection history"
        description="Saved PCB inspections, newest first (10 per page)."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                className={query.isFetching ? "animate-spin" : undefined}
                aria-hidden="true"
              />
              Refresh list
            </Button>
            <Link to="/inspections/new" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              New inspection
            </Link>
          </>
        }
      />

      <Panel className="overflow-hidden">
        <form
          onSubmit={handleFilterSubmit}
          className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1 space-y-1.5 sm:max-w-sm">
            <Label
              htmlFor="history-batch-filter"
              className="text-xs font-medium text-muted-foreground"
            >
              Batch identifier (exact match)
            </Label>
            <Input
              id="history-batch-filter"
              value={batchInput}
              maxLength={120}
              placeholder="e.g. Batch-A"
              onChange={(event) => setBatchInput(event.target.value)}
              className="h-9 bg-card"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" className="h-9">
              <Search aria-hidden="true" />
              Filter
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-9"
              onClick={() => {
                setBatchInput("");
                go(1, "");
              }}
              disabled={!filtersActive && batchInput.trim() === ""}
            >
              <FilterX aria-hidden="true" />
              Reset
            </Button>
          </div>
        </form>

        {query.isPending ? (
          <InspectionTableSkeleton rows={6} />
        ) : query.isError ? (
          <div className="p-5">
            <ErrorNotice
              error={query.error}
              title="Unable to load the inspection history"
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
              extraActions={
                page > 1 ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => go(1, batchId)}>
                    Go to first page
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : data && data.results.length === 0 ? (
          filtersActive ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <SearchX className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-foreground">
                No inspections match batch &ldquo;{batchId}&rdquo;
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Batch filtering uses an exact match on the saved batch identifier.
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setBatchInput("");
                  go(1, "");
                }}
              >
                <FilterX aria-hidden="true" />
                Reset filter
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <ClipboardList className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-foreground">No inspections yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspections you upload will be listed here.
              </p>
              <Link to="/inspections/new" className={buttonVariants({ className: "mt-4" })}>
                <Plus aria-hidden="true" />
                New inspection
              </Link>
            </div>
          )
        ) : data ? (
          <InspectionTable inspections={data.results} dimmed={query.isPlaceholderData} />
        ) : null}

        {data && data.count > 0 ? (
          <nav
            aria-label="Pagination"
            className="flex flex-col gap-3 border-t border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-muted-foreground" role="status">
              Page {page} of {totalPages} · {data.count}{" "}
              {data.count === 1 ? "inspection" : "inspections"}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!data.previous || query.isPlaceholderData}
                onClick={() => go(Math.max(1, page - 1), batchId)}
              >
                <ChevronLeft aria-hidden="true" />
                Previous page
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!data.next || query.isPlaceholderData}
                onClick={() => go(page + 1, batchId)}
              >
                Next page
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </nav>
        ) : null}
      </Panel>
    </>
  );
}
