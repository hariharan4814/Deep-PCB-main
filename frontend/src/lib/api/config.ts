const DEFAULT_API_BASE_URL = "/api";

/** Trims whitespace and trailing slashes so paths can be appended safely. */
export function normalizeBaseUrl(raw: string | undefined | null): string {
  const value = (raw ?? "").trim();
  return (value === "" ? DEFAULT_API_BASE_URL : value).replace(/\/+$/, "");
}

export const API_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

export type QueryParams = Record<string, string | number | undefined | null>;

/**
 * Joins the configured base URL with an endpoint path. Django expects a trailing
 * slash on every endpoint, so exactly one is kept before the query string.
 */
export function buildApiUrl(
  path: string,
  params?: QueryParams,
  baseUrl: string = API_BASE_URL,
): string {
  const cleanPath = path.replace(/^\/+/, "").replace(/\/+$/, "");
  let url = `${baseUrl.replace(/\/+$/, "")}/${cleanPath}/`;
  if (params) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
    }
    const text = query.toString();
    if (text) url += `?${text}`;
  }
  return url;
}

export function getInspectionReportUrl(
  id: string | number,
  baseUrl: string = API_BASE_URL,
): string {
  return buildApiUrl(`inspections/${encodeURIComponent(String(id))}/report`, undefined, baseUrl);
}
