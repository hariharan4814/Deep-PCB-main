import type { InspectionListFilters } from "@/lib/api/endpoints";
import type { DetectorId } from "./types";

export const queryKeys = {
  health: (detector: DetectorId) => ["health", detector] as const,
  session: ["session"] as const,
  inspections: ["inspections"] as const,
  inspectionLists: ["inspections", "list"] as const,
  inspectionList: (filters: InspectionListFilters) =>
    ["inspections", "list", { page: filters.page ?? 1, batch_id: filters.batch_id ?? "" }] as const,
  inspectionDetail: (id: string | number) => ["inspections", "detail", String(id)] as const,
};
