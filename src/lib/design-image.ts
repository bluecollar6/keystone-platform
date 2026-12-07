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

/**
 * A piece cut out of a picture, as a PNG. `box` is in fractions of the picture
 * (0 to 1). With `clearPaleBackground`, a flat pale background is made
 * see-through, so a logo cut from a flyer does not carry a grey box with it;
 * a dark background is kept, because a white logo would vanish without it.
 */
export async function cropPicture(
  file: Blob,
  box: { x: number; y: number; w: number; h: number },
  options: { clearPaleBackground?: boolean } = {},
): Promise<Blob | null> {
  const image = await decode(file);
  if (!image) return null;
  try {
    const left = Math.max(0, Math.round(box.x * image.width));
    const top = Math.max(0, Math.round(box.y * image.height));
    const width = Math.min(image.width - left, Math.round(box.w * image.width));
    const height = Math.min(image.height - top, Math.round(box.h * image.height));
    if (width < 24 || height < 24) return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image.source, left, top, width, height, 0, 0, width, height);
    if (options.clearPaleBackground) {
      const pixels = context.getImageData(0, 0, width, height);
      const data = pixels.data;
      // The background is taken from the four corners; it must be pale and the corners must agree.
      const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((index) => [data[index * 4], data[index * 4 + 1], data[index * 4 + 2]]);
      const back = [0, 1, 2].map((channel) => corners.reduce((sum, corner) => sum + corner[channel], 0) / corners.length);
      const near = (r: number, g: number, b: number, reach: number) =>
        Math.abs(r - back[0]) <= reach && Math.abs(g - back[1]) <= reach && Math.abs(b - back[2]) <= reach;
      const pale = Math.min(...back) >= 200;
      if (pale && corners.every((corner) => near(corner[0], corner[1], corner[2], 14))) {
        for (let index = 0; index < data.length; index += 4) {
          if (near(data[index], data[index + 1], data[index + 2], 26)) data[index + 3] = 0;
        }
        context.putImageData(pixels, 0, 0);
      }
    }
    return await toBlob(canvas, "image/png");
  } catch {
    return null;
  } finally {
    image.close();
  }
}
