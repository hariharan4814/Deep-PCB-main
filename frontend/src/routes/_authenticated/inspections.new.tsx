import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { History } from "lucide-react";

import { PageHeader } from "@/components/layout/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { UploadForm } from "@/features/inspections/UploadForm";
import { queryKeys } from "@/lib/inspections/query-keys";
import { VISUAL_ONLY_NOTE } from "@/lib/inspections/status";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/inspections/new")({
  head: () =>
    pageHead(
      "New inspection",
      "Upload a PCB board photograph and optional aligned reference to run KerasCV defect detection.",
    ),
  component: NewInspectionPage,
});

function NewInspectionPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const openSavedInspection = (inspectionId: number) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.inspectionLists });
    void navigate({ to: "/inspections/$id", params: { id: String(inspectionId) } });
  };

  return (
    <>
      <PageHeader
        title="New inspection"
        description="Upload a tested PCB board image (640 × 640 JPEG for KerasCV) and an optional aligned reference."
        actions={
          <Link to="/inspections" className={buttonVariants({ variant: "outline" })}>
            <History aria-hidden="true" />
            View history
          </Link>
        }
      />
      <div className="max-w-3xl">
        <UploadForm
          onUploaded={(inspection) => {
            queryClient.setQueryData(queryKeys.inspectionDetail(inspection.id), inspection);
            openSavedInspection(inspection.id);
          }}
          onFailedInspection={(inspection) => {
            openSavedInspection(inspection.id);
          }}
        />
        <p className="mt-6 text-xs text-muted-foreground">{VISUAL_ONLY_NOTE}</p>
      </div>
    </>
  );
}
