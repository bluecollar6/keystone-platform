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

/**
 * Prepare a screenshot for the assistant to read text from.
 *
 * A full-page screenshot is very tall, and shrinking it to fit one image makes
 * the text unreadable, which is how a price gets missed. So a tall image is cut
 * into consecutive pieces, top to bottom, each at a readable size. Returns the
 * original file untouched when the browser cannot decode it.
 */
export async function sliceForReading(file: Blob, maxPieces: number, edge = SMALL_COPY_EDGE): Promise<Blob[]> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return [file];
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return [file];
  }
  try {
    const scale = Math.min(1, edge / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    if (height <= edge) {
      const whole = await makeSmallCopy(file, edge);
      return [whole ?? file];
    }
    // Each piece is about as tall as it is wide, with a little overlap so a
    // line of text cut by one edge is whole in the next piece.
    const pieces = Math.min(maxPieces, Math.ceil(height / width));
    const step = height / pieces;
    const overlap = Math.min(60, step * 0.1);
    const out: Blob[] = [];
    for (let index = 0; index < pieces; index++) {
      const top = Math.max(0, index * step - overlap);
      const bottom = Math.min(height, (index + 1) * step + overlap);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round(bottom - top));
      const context = canvas.getContext("2d");
      if (!context) return [file];
      context.drawImage(bitmap, 0, top / scale, bitmap.width, (bottom - top) / scale, 0, 0, width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) return [file];
      out.push(blob);
    }
    return out;
  } catch {
    return [file];
  } finally {
    bitmap.close();
  }
}
