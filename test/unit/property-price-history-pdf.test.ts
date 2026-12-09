// @vitest-environment node
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  PRICE_HISTORY_NOT_ADVICE,
  downloadPriceHistoryPdf,
  priceHistoryPrintText,
  type PriceHistoryPrint,
} from "@/components/dashboard/property-price-history-pdf";
import { PLATFORM_NAME } from "@/lib/constants";
import { formatChangedAt } from "../../convex/lib/priceChange";

const agent = {
  name: "Sam Agent",
  brokerageName: "Sample Realty",
  phone: "2395550100",
  email: "sam@example.com",
  licenseNumber: "BK1234567",
};
const NOV = new Date(2026, 10, 20, 9, 5).getTime();
const DEC = new Date(2026, 11, 4, 14, 20).getTime();
const input: PriceHistoryPrint = {
  address: "12 Palm Way, Cape Coral, FL 33904",
  priceCents: 46_500_000,
  // Newest first, as the history gives them.
  changes: [
    { fromCents: 47_500_000, toCents: 46_500_000, at: DEC, recordedAfterwards: true },
    { fromCents: 48_900_000, toCents: 47_500_000, at: NOV, recordedAfterwards: false },
  ],
  agent,
  preparedOn: new Date(2026, 11, 8, 13, 37, 42),
};

/** Make the real PDF the way the screen will, then read every page back as text. */
async function readBack(print: PriceHistoryPrint, stillCurrent?: () => boolean) {
  let blob: Blob | null = null;
  const link = { download: "", href: "", click() {} };
  const saved = { window: (globalThis as { window?: unknown }).window, document: (globalThis as { document?: unknown }).document };
  Object.assign(globalThis, { window: globalThis, document: { createElement: () => link } });
  Object.assign(URL, {
    createObjectURL: (made: Blob) => {
      blob = made;
      return "blob:history";
    },
    revokeObjectURL: () => {},
  });
  let done: boolean;
  try {
    done = await downloadPriceHistoryPdf(print, stillCurrent);
  } finally {
    Object.assign(globalThis, saved);
  }
  if (!blob) return { done, pages: [] as string[], fileName: link.download };
  const data = new Uint8Array(await (blob as Blob).arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push((content.items as { str: string }[]).map((item) => item.str).join(" ").replace(/\s+/g, " "));
  }
  return { done, pages, fileName: link.download };
}

describe("E-m: the printable price history", () => {
  it("says the price now and each change, newest first, in the screen's words, with no names and no platform name", () => {
    const text = priceHistoryPrintText(input);
    expect(text.now).toBe("Asking price now: $465,000");
    expect(text.rows).toEqual([
      { price: "$465,000, down from $475,000", when: `Recorded afterwards on ${formatChangedAt(DEC)}` },
      { price: "$475,000, down from $489,000", when: formatChangedAt(NOV) },
    ]);
    expect(text.notAdvice).toBe(PRICE_HISTORY_NOT_ADVICE);
    expect(text.agentLines.join(" ")).toContain("Sam Agent");
    expect(text.agentLines.join(" ")).toContain("(239) 555-0100");
    expect(text.plain).not.toContain(PLATFORM_NAME);
    expect(text.plain.split("\n").slice(0, 3)).toEqual(["Price history", input.address, "Prepared December 8, 2026, 1:37:42 PM"]);
  });

  it("with the newest change as the price now, no note", () => {
    expect(priceHistoryPrintText(input).note).toBeNull();
  });

  it("E-m review: a cleared price says no price is set now, so the newest row never reads as current", () => {
    const text = priceHistoryPrintText({ ...input, priceCents: null });
    expect(text.now).toBe("No asking price is set now.");
    expect(text.note).toBeNull();
    expect(text.plain.split("\n").slice(3, 6)).toEqual(["", "No asking price is set now.", ""]);
    // With no changes at all there is nothing to explain.
    expect(priceHistoryPrintText({ ...input, priceCents: null, changes: [] }).now).toBeNull();
  });

  it("E-m review: a price changed after the newest row (up or down) says its date is not on record", async () => {
    const note = "This price was set after the newest change below. The date it was set is not on record.";
    for (const priceCents of [45_900_000, 46_900_000]) {
      const text = priceHistoryPrintText({ ...input, priceCents });
      expect(text.note).toBe(note);
      expect(text.plain.split("\n").slice(4, 6)).toEqual([`Asking price now: ${priceCents === 45_900_000 ? "$459,000" : "$469,000"}`, note]);
    }
    const { pages } = await readBack({ ...input, priceCents: 45_900_000 });
    expect(pages[0]).toContain(note);
    expect(pages[0].indexOf("Asking price now: $459,000")).toBeLessThan(pages[0].indexOf(note));
    expect(pages[0].indexOf(note)).toBeLessThan(pages[0].indexOf("$465,000, down from"));
  });

  it("prints the same words on a real PDF, with the footer, and names the file by address and time", async () => {
    const { done, pages, fileName } = await readBack(input);
    expect(done).toBe(true);
    expect(fileName).toBe("price-history-12-palm-way-cape-coral-fl-33904-2026-12-08-133742.pdf");
    expect(pages).toHaveLength(1);
    const [page] = pages;
    // The eyebrow is letter-spaced, so it reads back a letter at a time.
    expect(page.replace(/ /g, "")).toContain("PRICEHISTORY");
    for (const words of [
      "12 Palm Way, Cape Coral, FL 33904",
      "Asking price now: $465,000",
      "$465,000, down from $475,000",
      "Recorded afterwards on",
      "$475,000, down from $489,000",
      PRICE_HISTORY_NOT_ADVICE,
      "Sam Agent",
    ]) {
      expect(page).toContain(words);
    }
    expect(page.indexOf("$465,000, down from")).toBeLessThan(page.indexOf("$475,000, down from"));
    expect(page).not.toContain(PLATFORM_NAME);
  });

  it("downloads nothing when the screen has moved on while the file was made", async () => {
    const { done, fileName } = await readBack(input, () => false);
    expect(done).toBe(false);
    expect(fileName).toBe("");
  });
});
