// Coordinates are native pixels. SVG's viewBox scales these without rounding.
export function scaleBox(box, nativeWidth, nativeHeight, displayWidth, displayHeight) {
  return box.map((value, i) => value * (i % 2 ? displayHeight / nativeHeight : displayWidth / nativeWidth));
}
export function cropRegion(box, width, height, padding = 32) {
  const x = Math.max(0, Math.floor(box[0] - padding));
  const y = Math.max(0, Math.floor(box[1] - padding));
  return [x, y, Math.min(width, Math.ceil(box[2] + padding)) - x,
    Math.min(height, Math.ceil(box[3] + padding)) - y];
}
