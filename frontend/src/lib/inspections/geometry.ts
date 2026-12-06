export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Scale (display px per image px) at which the whole image fits inside the container. */
export function fitScale(container: Size, image: Size): number {
  if (container.width <= 0 || container.height <= 0 || image.width <= 0 || image.height <= 0) {
    return 1;
  }
  return Math.min(container.width / image.width, container.height / image.height);
}

/**
 * Where the image is drawn inside the container at a given scale and pan offset.
 * The image is centred, so any spare room becomes equal letterbox bars.
 */
export function imageRect(
  container: Size,
  image: Size,
  scale: number,
  pan: { x: number; y: number } = { x: 0, y: 0 },
): Rect {
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    left: (container.width - width) / 2 + pan.x,
    top: (container.height - height) / 2 + pan.y,
    width,
    height,
  };
}

/** Keeps the image from being dragged further than its overflow on each axis. */
export function clampPan(
  container: Size,
  image: Size,
  scale: number,
  pan: { x: number; y: number },
): { x: number; y: number } {
  const maxX = Math.max(0, (image.width * scale - container.width) / 2);
  const maxY = Math.max(0, (image.height * scale - container.height) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y)),
  };
}

function isBoxTuple(
  box:
    | readonly [number, number, number, number]
    | { x_min: number; y_min: number; x_max: number; y_max: number },
): box is readonly [number, number, number, number] {
  return Array.isArray(box);
}

/** Converts a [x_min, y_min, x_max, y_max] box in native image pixels to display coordinates. */
export function boxToDisplayRect(
  box:
    | readonly [number, number, number, number]
    | { x_min: number; y_min: number; x_max: number; y_max: number },
  stage: Rect,
  image: Size,
): Rect {
  const [xMin, yMin, xMax, yMax] = isBoxTuple(box)
    ? box
    : [box.x_min, box.y_min, box.x_max, box.y_max];
  const sx = stage.width / image.width;
  const sy = stage.height / image.height;
  return {
    left: stage.left + xMin * sx,
    top: stage.top + yMin * sy,
    width: (xMax - xMin) * sx,
    height: (yMax - yMin) * sy,
  };
}

/**
 * Computes a padded [sx, sy, sw, sh] crop region in native image pixels,
 * clipped strictly to [0, width] x [0, height].
 */
export function cropRegion(
  box: readonly [number, number, number, number],
  width: number,
  height: number,
  padding = 32,
): [number, number, number, number] {
  const x = Math.max(0, Math.floor(box[0] - padding));
  const y = Math.max(0, Math.floor(box[1] - padding));
  const w = Math.max(1, Math.min(width, Math.ceil(box[2] + padding)) - x);
  const h = Math.max(1, Math.min(height, Math.ceil(box[3] + padding)) - y);
  return [x, y, w, h];
}
