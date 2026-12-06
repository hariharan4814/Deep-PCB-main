import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UploadForm } from "@/features/inspections/UploadForm";
import { session } from "@/lib/api/session";
import {
  MAX_UPLOAD_BYTES,
  checkImageDimensions,
  checkImageFile,
  checkReferenceDimensions,
} from "@/lib/inspections/upload-validation";

import {
  TEST_ID,
  envelopeResponse,
  errorResponse,
  makeInspection,
  mockFetch,
  renderWithClient,
  signIn,
} from "./helpers";

afterEach(() => {
  session.reset();
  vi.unstubAllGlobals();
});

const jpgFile = (name = "20085291_test.jpg") =>
  new File([new Uint8Array([0xff, 0xd8, 0xff])], name, { type: "image/jpeg" });
const pngFile = (name = "board.png") =>
  new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });

function pickTested(file: File) {
  fireEvent.change(screen.getByLabelText("Tested board image file"), { target: { files: [file] } });
}

function pickReference(file: File) {
  fireEvent.change(screen.getByLabelText("Aligned reference image file"), {
    target: { files: [file] },
  });
}

function mockHealthAndHandler(
  handler?: (call: {
    url: string;
    method: string;
    init: RequestInit;
  }) => Response | Promise<Response>,
) {
  return mockFetch((call) => {
    if (call.url.includes("/health/")) {
      const isKeras = call.url.includes("detector=keras");
      return envelopeResponse({
        backend: "ok",
        selected_detector: isKeras ? "keras" : "ultralytics",
        detector: isKeras
          ? { available: true, state: "ready", model: { filename: "pcb_yolov8_detector.keras" } }
          : { available: false, state: "unavailable", message: "Supply best.pt" },
      });
    }
    if (handler) return handler(call);
    return envelopeResponse(makeInspection(), 201);
  });
}

describe("upload validation", () => {
  it("enforces Keras 640x640 JPEG and server size/pixel/reference rules", () => {
    expect(
      checkImageFile({ name: "a.jpg", type: "image/jpeg", size: 10 }, { jpegOnly: true }).error,
    ).toBeNull();
    expect(
      checkImageFile({ name: "a.png", type: "image/png", size: 10 }, { jpegOnly: true }).error,
    ).toContain("640 × 640 JPEG");
    expect(checkImageFile({ name: "a.gif", type: "image/gif", size: 10 }).error).toBe(
      "Use a single-frame JPEG or PNG image.",
    );
    expect(
      checkImageFile({ name: "a.jpg", type: "image/jpeg", size: MAX_UPLOAD_BYTES + 1 }).error,
    ).toContain("10 MiB");

    expect(checkImageDimensions({ width: 640, height: 640 }, "keras")).toBeNull();
    expect(checkImageDimensions({ width: 416, height: 416 }, "keras")).toContain("640 × 640");
    expect(checkImageDimensions({ width: 4000, height: 2001 }, "ultralytics")).toContain(
      "8 million pixels",
    );
    expect(
      checkReferenceDimensions({ width: 640, height: 640 }, { width: 416, height: 416 }),
    ).toContain("must match");
  });

  it("rejects PNG when KerasCV is selected by default", async () => {
    signIn();
    const api = mockHealthAndHandler();
    renderWithClient(<UploadForm onUploaded={vi.fn()} />);

    pickTested(pngFile());

    expect(await screen.findByRole("alert")).toHaveTextContent("KerasCV requires a 640 × 640 JPEG");
    expect(screen.getByRole("button", { name: "Inspect board" })).toBeDisabled();
    expect(api.count("/inspections/", "POST")).toBe(0);
  });

  it("disables Inspect board when no tested image is selected", () => {
    signIn();
    mockHealthAndHandler();
    renderWithClient(<UploadForm onUploaded={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Inspect board" })).toBeDisabled();
  });

  it("rejects wrong Keras dimensions and mismatched reference dimensions via browser decoding", async () => {
    signIn();
    mockHealthAndHandler();
    const originalCreateImageBitmap = globalThis.createImageBitmap;
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async (blob: Blob) => {
        const name = (blob as File).name ?? "";
        const size = name.includes("416") ? 416 : 640;
        return { width: size, height: size, close: vi.fn() } as unknown as ImageBitmap;
      }),
    );

    try {
      renderWithClient(<UploadForm onUploaded={vi.fn()} />);

      pickTested(jpgFile("wrong_416.jpg"));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "KerasCV requires a 640 × 640 JPEG tested image (selected image is 416 × 416 px).",
      );
      expect(screen.getByRole("button", { name: "Inspect board" })).toBeDisabled();

      pickTested(jpgFile("valid_640.jpg"));
      await waitFor(() => expect(screen.getByText("640 × 640 px")).toBeInTheDocument());

      pickReference(jpgFile("ref_416.jpg"));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Reference image (416 × 416 px) must match tested image dimensions (640 × 640 px)",
      );
      expect(screen.getByRole("button", { name: "Inspect board" })).toBeDisabled();
    } finally {
      vi.stubGlobal("createImageBitmap", originalCreateImageBitmap);
    }
  });
});

describe("multipart upload", () => {
  it("selects KerasCV by default, sends exact FormData fields, and prevents double-click duplicates", async () => {
    signIn();
    let resolvePost!: (res: Response) => void;
    const postPromise = new Promise<Response>((resolve) => {
      resolvePost = resolve;
    });
    const api = mockHealthAndHandler((call) => {
      if (call.url.endsWith("/inspections/") && call.method === "POST") return postPromise;
      throw new Error(`Unexpected: ${call.url}`);
    });
    const onUploaded = vi.fn();
    renderWithClient(<UploadForm onUploaded={onUploaded} />);

    pickTested(jpgFile());
    pickReference(jpgFile("20085291_temp.jpg"));
    fireEvent.change(screen.getByLabelText("Board / batch identifier"), {
      target: { value: "Batch-A" },
    });

    const submit = screen.getByRole("button", { name: "Inspect board" });
    fireEvent.click(submit);
    fireEvent.click(submit);

    await waitFor(() => expect(api.count("/inspections/", "POST")).toBe(1));

    const postCall = api.calls.find((c) => c.url.endsWith("/inspections/") && c.method === "POST");
    const body = postCall?.init.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect((body.get("image") as File).name).toBe("20085291_test.jpg");
    expect((body.get("reference_image") as File).name).toBe("20085291_temp.jpg");
    expect(body.get("batch_id")).toBe("Batch-A");
    expect(body.get("detector")).toBe("keras");
    expect(Object.keys(postCall?.headers ?? {}).map((k) => k.toLowerCase())).not.toContain(
      "content-type",
    );

    resolvePost(envelopeResponse(makeInspection(), 201));
    await waitFor(() =>
      expect(onUploaded).toHaveBeenCalledWith(expect.objectContaining({ id: TEST_ID })),
    );
  });

  it("shows server validation errors inline without navigating", async () => {
    signIn();
    mockHealthAndHandler(() =>
      errorResponse(400, "validation_error", "Request validation failed.", {
        image: ["Image is corrupt or cannot be decoded as JPEG/PNG."],
      }),
    );
    const onUploaded = vi.fn();
    renderWithClient(<UploadForm onUploaded={onUploaded} />);

    pickTested(jpgFile("corrupt.jpg"));
    fireEvent.click(screen.getByRole("button", { name: "Inspect board" }));

    expect(
      await screen.findAllByText("Image is corrupt or cannot be decoded as JPEG/PNG."),
    ).not.toHaveLength(0);
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it("never retries automatically after a network drop or timeout", async () => {
    signIn();
    const api = mockHealthAndHandler(() => {
      throw new TypeError("Failed to fetch");
    });
    renderWithClient(<UploadForm onUploaded={vi.fn()} />);

    pickTested(jpgFile());
    fireEvent.click(screen.getByRole("button", { name: "Inspect board" }));

    expect(await screen.findByText("Connection interrupted during processing")).toBeInTheDocument();
    expect(api.count("/inspections/", "POST")).toBe(1);
  });

  it("passes failed inspection record to onFailedInspection on 503 model_unavailable", async () => {
    signIn();
    const failed = makeInspection({
      id: 77,
      detector_name: "ultralytics",
      status: "failed",
      error_code: "model_unavailable",
      error_message: "PCB model unavailable: supply the trained Ultralytics best.pt checkpoint.",
      detections: [],
    });
    mockHealthAndHandler(() =>
      errorResponse(
        503,
        "model_unavailable",
        "PCB model unavailable: supply the trained Ultralytics best.pt checkpoint.",
        undefined,
        failed,
      ),
    );
    const onFailed = vi.fn();
    renderWithClient(<UploadForm onUploaded={vi.fn()} onFailedInspection={onFailed} />);

    fireEvent.click(screen.getByRole("radio", { name: /Ultralytics/ }));
    pickTested(jpgFile());
    fireEvent.click(screen.getByRole("button", { name: "Inspect board" }));

    await waitFor(() =>
      expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ id: 77, status: "failed" })),
    );
  });
});
