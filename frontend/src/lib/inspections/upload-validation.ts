import type { DetectorId } from "./types";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_PIXELS = 8_000_000;
export const MAX_IMAGE_EDGE = 8192;
export const MAX_BATCH_ID_LENGTH = 120;
export const KERAS_REQUIRED_SIZE = 640;
export const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png"];
export const ACCEPT_ATTRIBUTE = ".jpg,.jpeg,.png,image/jpeg,image/png";
export const JPEG_ACCEPT_ATTRIBUTE = ".jpg,.jpeg,image/jpeg";

export interface FileCheck {
  error: string | null;
  format: "jpeg" | "png" | null;
}

export function detectImageFormat(file: { name: string; type: string }): "jpeg" | "png" | null {
  if (file.type === "image/jpeg" || file.type === "image/jpg") return "jpeg";
  if (file.type === "image/png") return "png";
  if (file.type === "") {
    if (/\.jpe?g$/i.test(file.name)) return "jpeg";
    if (/\.png$/i.test(file.name)) return "png";
  }
  return null;
}

/** Client-side check matching Django's decode_upload rules; server validation stays authoritative. */
export function checkImageFile(
  file: { name: string; type: string; size: number },
  options: { jpegOnly?: boolean } = {},
): FileCheck {
  const format = detectImageFormat(file);
  if (!format) {
    return { error: "Use a single-frame JPEG or PNG image.", format: null };
  }
  if (options.jpegOnly && format !== "jpeg") {
    return {
      error: "KerasCV requires a 640 × 640 JPEG tested image. PNG is not accepted for KerasCV.",
      format,
    };
  }
  if (file.size === 0) {
    return { error: "This file is empty.", format };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "Image exceeds the 10 MiB upload limit.", format };
  }
  return { error: null, format };
}

export function checkImageDimensions(
  dimensions: { width: number; height: number } | null,
  detector: DetectorId,
  isReference = false,
): string | null {
  if (!dimensions) return null;
  const { width, height } = dimensions;
  if (width * height > MAX_UPLOAD_PIXELS || Math.max(width, height) > MAX_IMAGE_EDGE) {
    return "Image exceeds 8 million pixels or an 8192-pixel edge.";
  }
  if (
    !isReference &&
    detector === "keras" &&
    (width !== KERAS_REQUIRED_SIZE || height !== KERAS_REQUIRED_SIZE)
  ) {
    return `KerasCV requires a ${KERAS_REQUIRED_SIZE} × ${KERAS_REQUIRED_SIZE} JPEG tested image (selected image is ${width} × ${height} px).`;
  }
  return null;
}

export function checkReferenceDimensions(
  tested: { width: number; height: number } | null,
  reference: { width: number; height: number } | null,
): string | null {
  if (!tested || !reference) return null;
  if (tested.width !== reference.width || tested.height !== reference.height) {
    return `Reference image (${reference.width} × ${reference.height} px) must match tested image dimensions (${tested.width} × ${tested.height} px) and already be aligned.`;
  }
  return null;
}

/** Reads pixel dimensions in the browser; resolves null when decoding fails (letting the server reject corrupt files). */
export async function readImageDimensions(
  file: Blob,
): Promise<{ width: number; height: number } | null> {
  try {
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return size;
    }
  } catch {
    return null;
  }
  return null;
}
