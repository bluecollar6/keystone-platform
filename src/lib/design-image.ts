import { pictureColors } from "@/lib/look-palette";

/**
 * Getting an agent's own pictures ready in the browser: their logo, their
 * headshot, and the old posts the assistant looks at to learn their look.
 *
 * Every function returns null (never throws) when the browser cannot read the
 * file, so the screen can say so in plain words.
 */

/** Decode any image the browser can show, including SVG logos. */
async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void } | null> {
  if (typeof document === "undefined") return null;
  if (typeof createImageBitmap === "function" && file.type !== "image/svg+xml") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Fall through to the <img> route below.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("unreadable"));
      image.src = url;
    });
    // An SVG with no stated size reports zero; give it a workable one.
    const width = image.naturalWidth || 800;
    const height = image.naturalHeight || 800;
    return { source: image, width, height, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg", quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** A logo as a PNG no larger than `edge`, keeping any see-through background. */
export async function prepareLogo(file: Blob, edge = 1000): Promise<Blob | null> {
  const image = await decode(file);
  if (!image) return null;
  try {
    const scale = Math.min(1, edge / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    return await toBlob(canvas, "image/png");
  } catch {
    return null;
  } finally {
    image.close();
  }
}

/**
 * A headshot as a square JPEG. A tall photo is cut from near the top, where
 * the face is; a wide one is cut from the middle.
 */
export async function prepareHeadshot(file: Blob, edge = 800): Promise<Blob | null> {
  const image = await decode(file);
  if (!image) return null;
  try {
    const side = Math.min(image.width, image.height);
    const left = (image.width - side) / 2;
    const top = image.height > image.width ? (image.height - side) * 0.15 : 0;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(edge, Math.round(side));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image.source, left, top, side, side, 0, 0, canvas.width, canvas.height);
    return await toBlob(canvas, "image/jpeg", 0.9);
  } catch {
    return null;
  } finally {
    image.close();
  }
}

/** An old post reduced for the assistant to look at, with the colours measured from it. */
export async function preparePastPost(
  file: Blob,
  edge = 768,
): Promise<{ picture: Blob; colors: ReturnType<typeof pictureColors> } | null> {
  const image = await decode(file);
  if (!image) return null;
  try {
    const scale = Math.min(1, edge / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    const picture = await toBlob(canvas, "image/jpeg", 0.85);
    if (!picture) return null;
    // A small copy is plenty for counting colours, and keeps it quick.
    const sample = document.createElement("canvas");
    const sampleScale = Math.min(1, 96 / Math.max(canvas.width, canvas.height));
    sample.width = Math.max(1, Math.round(canvas.width * sampleScale));
    sample.height = Math.max(1, Math.round(canvas.height * sampleScale));
    const sampleContext = sample.getContext("2d", { willReadFrequently: true });
    if (!sampleContext) return { picture, colors: new Map() };
    sampleContext.drawImage(canvas, 0, 0, sample.width, sample.height);
    return { picture, colors: pictureColors(sampleContext.getImageData(0, 0, sample.width, sample.height).data) };
  } catch {
    return null;
  } finally {
    image.close();
  }
}

/** Fetch a stored picture and decode it for drawing. Null when it cannot be fetched or read. */
export async function loadBitmap(url: string | null | undefined): Promise<ImageBitmap | null> {
  if (!url || typeof createImageBitmap !== "function") return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  }
}

/**
 * A picture as a data address for a PDF. A PNG by default, optionally cut to a
 * circle (for a headshot); `photo: true` gives a JPEG, which is far smaller for
 * a listing photo.
 */
export async function pictureForPdf(
  url: string | null | undefined,
  options: { round?: boolean; edge?: number; photo?: boolean } = {},
): Promise<string | null> {
  const bitmap = await loadBitmap(url);
  if (!bitmap) return null;
  try {
    const edge = options.edge ?? 600;
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    if (options.round) {
      const radius = Math.min(canvas.width, canvas.height) / 2;
      context.beginPath();
      context.arc(canvas.width / 2, canvas.height / 2, radius, 0, Math.PI * 2);
      context.clip();
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return options.photo ? canvas.toDataURL("image/jpeg", 0.88) : canvas.toDataURL("image/png");
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
