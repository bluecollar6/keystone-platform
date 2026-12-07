/**
 * The first page of a PDF as a picture, so a flyer can be shown on the screen
 * without the browser's own PDF viewer and its toolbar (and on phones, which
 * do not show a PDF inside a page at all).
 *
 * Returns an object address for an <img>, or null when the page cannot be drawn.
 * The worker file in /public is a copy of pdfjs-dist's
 * legacy/build/pdf.worker.min.mjs and must be copied again when that package
 * is updated.
 */
export async function pdfPageToPicture(pdf: Blob, width = 1224): Promise<string | null> {
  if (typeof document === "undefined") return null;
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const task = pdfjs.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
    const document_ = await task.promise;
    try {
      const page = await document_.getPage(1);
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) return null;
      await page.render({ canvasContext: context, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      return blob ? URL.createObjectURL(blob) : null;
    } finally {
      void task.destroy();
    }
  } catch {
    return null;
  }
}
