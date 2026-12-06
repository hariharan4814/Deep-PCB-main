import { describe, expect, it } from "vitest";

import {
  boxToDisplayRect,
  clampPan,
  cropRegion,
  fitScale,
  imageRect,
} from "@/lib/inspections/geometry";

const box = { x_min: 120.5, y_min: 200, x_max: 160.5, y_max: 240 };

describe("bounding-box alignment at resized dimensions", () => {
  it("scales boxes with a square image letterboxed in a wide viewer", () => {
    const container = { width: 800, height: 400 };
    const image = { width: 640, height: 640 };
    const scale = fitScale(container, image);
    expect(scale).toBeCloseTo(0.625);

    const stage = imageRect(container, image, scale);
    expect(stage).toEqual({ left: 200, top: 0, width: 400, height: 400 });

    const rect = boxToDisplayRect(box, stage, image);
    expect(rect.left).toBeCloseTo(200 + 120.5 * 0.625);
    expect(rect.top).toBeCloseTo(200 * 0.625);
    expect(rect.width).toBeCloseTo(40 * 0.625);
    expect(rect.height).toBeCloseTo(40 * 0.625);
  });

  it("keeps boxes aligned for a wide image letterboxed top and bottom", () => {
    const container = { width: 400, height: 600 };
    const image = { width: 1600, height: 800 };
    const scale = fitScale(container, image);
    expect(scale).toBeCloseTo(0.25);
    const stage = imageRect(container, image, scale);
    expect(stage).toEqual({ left: 0, top: 200, width: 400, height: 200 });

    const rect = boxToDisplayRect([800, 400, 1600, 800], stage, image);
    expect(rect).toEqual({ left: 200, top: 300, width: 200, height: 100 });
  });

  it("moves image and boxes together when zoomed and panned", () => {
    const container = { width: 400, height: 400 };
    const image = { width: 640, height: 640 };
    const pan = clampPan(container, image, 2, { x: -100, y: 5000 });
    expect(pan).toEqual({ x: -100, y: 440 });

    const stage = imageRect(container, image, 2, pan);
    const rect = boxToDisplayRect(box, stage, image);
    expect(rect.left - stage.left).toBeCloseTo(241);
    expect(rect.top - stage.top).toBeCloseTo(400);
    expect(rect.width).toBeCloseTo(80);
  });

  it("clips padded crop regions cleanly at top-left and bottom-right image edges", () => {
    expect(cropRegion([5.2, 10.7, 25.4, 30.1], 640, 640, 32)).toEqual([0, 0, 58, 63]);
    expect(cropRegion([615.2, 620.1, 638.9, 639.2], 640, 640, 32)).toEqual([583, 588, 57, 52]);
    expect(cropRegion([100, 100, 140, 140], 640, 640, 32)).toEqual([68, 68, 104, 104]);
  });
});
