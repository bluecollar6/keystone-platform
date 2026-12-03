/** The long edge, in pixels, of the copy the assistant reads. */
export const SMALL_COPY_EDGE = 1568;

/**
 * Make a reduced JPEG copy of a photo in the browser, for the assistant to
 * read instead of the multi-megabyte original. Returns null when the browser
 * cannot decode the file; the original is then used as it is.
 */
export async function makeSmallCopy(file: Blob, edge = SMALL_COPY_EDGE): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
