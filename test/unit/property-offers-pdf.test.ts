// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { downloadOffersPdf } from "@/components/dashboard/property-offers-pdf";
import { NO_CONTINGENCIES, type OfferTerms } from "../../convex/lib/offers";

/** Make the real PDF the way the screen does, then read every page back as text with its height on the page. */
async function readBack(offers: OfferTerms[]) {
  let blob: Blob | null = null;
  const saved = { window: (globalThis as { window?: unknown }).window, document: (globalThis as { document?: unknown }).document };
  Object.assign(globalThis, { window: globalThis, document: { createElement: () => ({ click() {} }) } });
  Object.assign(URL, {
    createObjectURL: (made: Blob) => {
      blob = made;
      return "blob:offers";
    },
    revokeObjectURL: () => {},
  });
  try {
    await downloadOffersPdf({ address: "12 Palm Way, Cape Coral, FL 33904", sellerName: "Pat Seller", offers, agent, preparedOn: new Date(2026, 11, 8, 16, 32) });
  } finally {
    Object.assign(globalThis, saved);
  }
  const data = new Uint8Array(await blob!.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false }).promise;
  const pages: { text: string; items: { str: string; x: number; y: number }[] }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    const items = (content.items as { str: string; transform: number[] }[]).map((item) => ({ str: item.str, x: item.transform[4], y: item.transform[5] }));
    pages.push({ text: items.map((item) => item.str).join(" "), items });
  }
  return pages;
}

const agent = {
  name: "Sam Agent",
  title: "Broker Associate",
  brokerageName: "Sample Realty",
  phone: "239-555-0100",
  officePhone: "239-555-0199",
  email: "sam@example.com",
  officeAddress: "100 Main Street, Suite 200, Cape Coral, FL 33904",
  licenseNumber: "BK1234567",
};
const sentence = "The buyer asks for the washer and dryer to stay with the house. ";
const offer = (n: number, extra: Partial<OfferTerms> = {}): OfferTerms => ({
  label: `Offer ${n}`,
  priceCents: 40_000_000 + n * 100_000,
  financing: "conventional",
  downPaymentPercentHundredths: 2000,
  earnestMoneyCents: 1_000_000,
  closingDate: "2027-03-05",
  contingencies: { ...NO_CONTINGENCIES, inspection: true },
  ...extra,
});
const full = (n: number) =>
  offer(n, {
    notes: (`N${n}Z ` + sentence.repeat(16)).slice(0, 1000).trim(),
    contingencyNotes: (`C${n}Z ` + sentence.repeat(8)).slice(0, 500).trim(),
    escalationNotes: (`E${n}Z ` + sentence.repeat(4)).slice(0, 200).trim(),
    otherContingencies: (`O${n}Z ` + sentence.repeat(4)).slice(0, 200).trim(),
  });
function squash(text: string) {
  return text.replace(/\s+/g, "");
}
const labelsOn = (page: { text: string }, offers: OfferTerms[]) =>
  offers.filter((each) => new RegExp(`\\b${each.label}\\b`).test(page.text)).map((each) => each.label);
/**
 * Nothing in the table reaches the footer: every piece of text from the not-advice line down belongs to the footer,
 * and the table's lowest line sits at least a line above it (PDF heights count up from the foot of the page).
 */
const FOOTER_TEXT = squash(
  "The terms your agent entered, side by side. This sheet does not rank the offers or recommend one; each offer has its full terms." +
    "Sam Agent, Broker Associate · Sample Realty (239) 555-0100 · Office (239) 555-0199 sam@example.com 100 Main Street, Suite 200, Cape Coral, FL 33904 License BK1234567",
);
function clearOfFooter(page: { items: { str: string; y: number }[] }) {
  const footerTop = page.items.find((item) => item.str.startsWith("The terms your agent entered"))!.y;
  const table = page.items.filter((item) => item.str.trim() && !(item.y <= footerTop && FOOTER_TEXT.includes(squash(item.str))));
  return table.every((item) => item.y > footerTop + 9);
}

/**
 * Every row fragment on a page has its heading beside it: the topmost line of the table under the names, and each
 * heading's line, carry text in the heading column (left of the first offer's name).
 */
function everyFragmentHeaded(page: { items: { str: string; x: number; y: number }[] }) {
  const names = page.items.filter((item) => /^Offer \d+$/.test(item.str));
  const namesY = Math.min(...names.map((item) => item.y));
  const firstColumn = Math.min(...names.map((item) => item.x));
  const footerTop = page.items.find((item) => item.str.startsWith("The terms your agent entered"))!.y;
  const table = page.items.filter((item) => item.str.trim() && item.y < namesY - 1 && item.y > footerTop);
  const top = Math.max(...table.map((item) => item.y));
  return table.some((item) => item.x < firstColumn - 1 && Math.abs(item.y - top) < 2);
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("the offers PDF, read back from the real file", () => {
  it("a note running onto a second page still has the title, the page line and every offer's name above it", async () => {
    const notes = Array.from({ length: 11 }, (_, k) => `P${k + 1}. The buyer asks for the washer and dryer to stay with the house, as listed.`)
      .join("\n\n")
      .slice(0, 1000)
      .trim();
    const offers = [offer(1, { notes }), offer(2)];
    const pages = await readBack(offers);
    expect(pages.length).toBeGreaterThan(1);
    pages.forEach((page, at) => {
      expect(page.text).toContain("Offers side by side");
      expect(page.text).toContain(`Page ${at + 1} of ${pages.length}`);
      expect(labelsOn(page, offers)).toEqual(["Offer 1", "Offer 2"]);
      expect(page.text).toContain("does not rank the offers");
      expect(clearOfFooter(page)).toBe(true);
    });
    const all = pages.map((page) => page.text).join(" ");
    for (const paragraph of notes.split("\n\n")) expect(all).toContain(paragraph.slice(0, 4));
  }, 60_000);

  it("twelve full offers: every page carries the names of exactly the offers whose columns it shows, in order", async () => {
    const offers = Array.from({ length: 12 }, (_, at) => full(at + 1));
    const pages = await readBack(offers);
    const groups = [offers.slice(0, 4), offers.slice(4, 8), offers.slice(8, 12)].map((group) => group.map((each) => each.label));
    const seen = pages.map((page) => labelsOn(page, offers));
    for (const labels of seen) expect(groups).toContainEqual(labels);
    // Group by group, never back again.
    const order = seen.map((labels) => groups.findIndex((group) => group.join() === labels.join()));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order)).toEqual(new Set([0, 1, 2]));
    pages.forEach((page, at) => {
      expect(page.text).toContain(`Page ${at + 1} of ${pages.length}`);
      expect(page.text).toContain("In the order your agent listed them.");
      expect(clearOfFooter(page)).toBe(true);
      expect(everyFragmentHeaded(page), `page ${at + 1}`).toBe(true);
    });
    // Every long text is in the file, whole, in its own offer's column (read down the column, page after page).
    const columns = new Map<string, string>();
    for (const page of pages) {
      const heads = page.items.filter((item) => /^Offer \d+$/.test(item.str)).sort((a, b) => a.x - b.x);
      heads.forEach((head, at) => {
        const right = heads[at + 1]?.x ?? Infinity;
        const footerTop = page.items.find((item) => item.str.startsWith("The terms your agent entered"))!.y;
        const below = page.items.filter((item) => item.y < head.y && item.y > footerTop && item.x >= head.x - 1 && item.x < right - 1);
        columns.set(head.str, (columns.get(head.str) ?? "") + below.map((item) => item.str).join(" "));
      });
    }
    for (const each of offers) {
      // Whole, and no word split at a line end with a hyphen ("dry-er"): the texts have no hyphens of their own.
      const column = squash(columns.get(each.label) ?? "");
      expect(column).not.toContain("-");
      for (const text of [each.notes, each.contingencyNotes, each.escalationNotes, each.otherContingencies]) {
        expect(column).toContain(squash(text!));
      }
    }
  }, 60_000);

  it("a note of 124 short lines keeps every line, and none is printed over the footer", async () => {
    const notes = Array.from({ length: 124 }, (_, k) => `L${k + 1}`).join("\n");
    const pages = await readBack([offer(1, { notes }), offer(2)]);
    const all = pages.map((page) => page.text).join(" ");
    for (let k = 1; k <= 124; k++) expect(all).toMatch(new RegExp(`\\bL${k}\\b`));
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(labelsOn(page, [offer(1), offer(2)])).toEqual(["Offer 1", "Offer 2"]);
      expect(clearOfFooter(page)).toBe(true);
      // The rest of "Notes" on a later page is headed "Notes" there too.
      expect(everyFragmentHeaded(page)).toBe(true);
      expect(page.text).toMatch(/\bNotes\b/);
    }
    // Only the row that runs on is headed again: the rows that ended on page 1 are not repeated.
    for (const page of pages.slice(1)) expect(page.text).not.toMatch(/\bPrice\b|Closing date/);
  }, 60_000);

  it("one short page says no page number", async () => {
    const pages = await readBack([offer(1), offer(2)]);
    expect(pages).toHaveLength(1);
    expect(pages[0].text).not.toMatch(/Page \d+ of/);
    expect(pages[0].text).toContain("Prepared December 8, 2026, 4:32:00 PM");
  }, 60_000);

  it("a withdrawn offer's dated name wraps inside its own column: no other column moves, and the table stays clear of the footer", async () => {
    const plain = [offer(1), offer(2), offer(3), offer(4)];
    const dated = [offer(1), offer(2, { label: "Mr Castillo (withdrawn December 8, 2026)" }), offer(3), offer(4)];
    const [before] = await readBack(plain);
    const [after] = await readBack(dated);
    const xOf = (page: { items: { str: string; x: number }[] }, text: string) => page.items.find((item) => item.str === text)!.x;
    for (const name of ["Offer 1", "Offer 3", "Offer 4"]) expect(xOf(after, name)).toBe(xOf(before, name));
    expect(xOf(after, "$402,000.00")).toBe(xOf(before, "$402,000.00"));
    expect(squash(after.text)).toContain(squash("Mr Castillo (withdrawn December 8, 2026)"));
    expect(clearOfFooter(after)).toBe(true);
  }, 60_000);
});
