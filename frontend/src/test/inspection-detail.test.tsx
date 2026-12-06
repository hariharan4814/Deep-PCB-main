import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InspectionDetailView } from "@/features/inspections/InspectionDetailView";
import { session } from "@/lib/api/session";
import { MODEL_UNAVAILABLE_MESSAGE, ZERO_DETECTION_MESSAGE } from "@/lib/inspections/status";
import type { Inspection } from "@/lib/inspections/types";

import {
  TEST_ID,
  envelopeResponse,
  errorResponse,
  makeDetection,
  makeInspection,
  makeReview,
  mockFetch,
  renderWithClient,
  signIn,
  type RecordedCall,
} from "./helpers";

afterEach(() => {
  session.reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DETAIL = `/inspections/${TEST_ID}/`;

function setup(handlers: {
  detail: (n: number) => Response | Inspection;
  review?: (call: RecordedCall) => Response;
}) {
  signIn();
  let detailCalls = 0;
  const wrap = (value: Response | Inspection) =>
    value instanceof Response ? value : envelopeResponse(value);
  const api = mockFetch((call) => {
    const path = call.url.split("?")[0] ?? "";
    if (path.endsWith("/reviews/") && handlers.review) return handlers.review(call);
    if (path.endsWith(DETAIL)) return wrap(handlers.detail(++detailCalls));
    throw new Error(`Unexpected request: ${call.method} ${call.url}`);
  });
  const view = renderWithClient(
    <InspectionDetailView inspectionId={String(TEST_ID)} pollIntervalMs={20} />,
  );
  return { api, ...view };
}

describe("inspection states", () => {
  it("polls while processing and stops when completed", async () => {
    const { api } = setup({
      detail: (n) =>
        n < 3 ? makeInspection({ status: "processing", detections: [] }) : makeInspection(),
    });

    expect(
      await screen.findByRole("heading", { name: "Inspection in progress" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Findings (1)" })).toBeInTheDocument();
    expect(api.count(DETAIL)).toBe(3);
  });

  it("distinguishes model_unavailable failure from zero detections", async () => {
    setup({
      detail: () =>
        makeInspection({
          status: "failed",
          error_code: "model_unavailable",
          error_message: "PCB model unavailable: supply best.pt",
          detections: [],
        }),
    });

    expect(await screen.findByText("Inspection failed")).toBeInTheDocument();
    expect(screen.getByText("Error code: model_unavailable")).toBeInTheDocument();
    expect(screen.getByText(MODEL_UNAVAILABLE_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(ZERO_DETECTION_MESSAGE)).not.toBeInTheDocument();
  });

  it("shows zero-findings message when completed with no detections", async () => {
    setup({ detail: () => makeInspection({ detections: [] }) });

    expect(await screen.findByText(ZERO_DETECTION_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Findings/ })).not.toBeInTheDocument();
  });
});

describe("overlay, synchronized selection, and review workflow", () => {
  it("renders boxes in native coordinates, synchronizes table/overlay selection, and links report", async () => {
    setup({ detail: () => makeInspection() });

    const overlay = await screen.findByTestId("detection-overlay");
    expect(overlay.getAttribute("viewBox")).toBe("0 0 640 640");
    const rect = overlay.querySelector("rect.box");
    expect(rect?.getAttribute("x")).toBe("120.5");
    expect(rect?.getAttribute("y")).toBe("200");
    expect(rect?.getAttribute("width")).toBe("40");
    expect(rect?.getAttribute("height")).toBe("40");

    const reportLink = screen.getByRole("link", { name: /Printable report/ });
    expect(reportLink).toHaveAttribute("href", `/api/inspections/${TEST_ID}/report/`);

    const box = within(overlay).getByRole("button", { name: /Open circuit 92.0%/ });
    fireEvent.click(box);

    expect(document.querySelector('[data-detection-row="1"]')).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByTestId("selected-detection-panel")).toBeInTheDocument();
    expect(screen.getByText("No aligned reference supplied.")).toBeInTheDocument();
  });

  it("submits corrected class review from checkpoint classes and keeps original prediction unchanged", async () => {
    const original = makeDetection();
    const updatedReview = makeReview({
      decision: "corrected",
      corrected_class_id: 2,
      corrected_class_name: "mousebite",
      comment: "Edge notch visible on tested trace",
    });
    const { api } = setup({
      detail: () => makeInspection({ detections: [original] }),
      review: () =>
        envelopeResponse(
          {
            ...original,
            review_status: "corrected",
            latest_review: updatedReview,
            reviews: [updatedReview],
          },
          201,
        ),
    });

    const overlay = await screen.findByTestId("detection-overlay");
    fireEvent.click(within(overlay).getByRole("button", { name: /Open circuit 92.0%/ }));

    const panel = await screen.findByTestId("selected-detection-panel");
    fireEvent.change(within(panel).getByLabelText("Decision"), { target: { value: "corrected" } });
    fireEvent.change(within(panel).getByLabelText("Corrected class (checkpoint classes)"), {
      target: { value: "2" },
    });
    fireEvent.change(within(panel).getByLabelText(/Reviewer comment/), {
      target: { value: "Edge notch visible on tested trace" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Save review" }));

    expect(await within(panel).findByText("Review saved")).toBeInTheDocument();
    const post = api.calls.find(
      (c) => c.method === "POST" && c.url.endsWith("/detections/1/reviews/"),
    );
    expect(JSON.parse(String(post?.init.body))).toEqual({
      decision: "corrected",
      corrected_class_id: 2,
      comment: "Edge notch visible on tested trace",
    });

    const table = screen.getByRole("table");
    expect(within(table).getByText("Open circuit")).toBeInTheDocument();
    expect(within(table).getByText("92.0%")).toBeInTheDocument();
    expect(within(table).getByText("Corrected: Mousebite")).toBeInTheDocument();
  });

  it("preserves entered comment when saving the review fails", async () => {
    setup({
      detail: () => makeInspection(),
      review: () => errorResponse(500, "internal_error", "Database write failed."),
    });

    const overlay = await screen.findByTestId("detection-overlay");
    fireEvent.click(within(overlay).getByRole("button", { name: /Open circuit 92.0%/ }));

    const panel = await screen.findByTestId("selected-detection-panel");
    const commentBox = within(panel).getByLabelText(/Reviewer comment/) as HTMLTextAreaElement;
    fireEvent.change(commentBox, { target: { value: "Important reviewer note" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save review" }));

    expect(await within(panel).findByText("Database write failed.")).toBeInTheDocument();
    expect(commentBox.value).toBe("Important reviewer note");
    expect(within(panel).queryByText("Review saved")).not.toBeInTheDocument();
  });
});
