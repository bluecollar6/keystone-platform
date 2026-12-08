// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { downloadSellerUpdatePdf, fitLongWords, pdfCanDraw, pdfPrintable, sellerUpdatePrintText } from "@/components/dashboard/property-showings-pdf";
import { PLATFORM_NAME } from "@/lib/constants";
import type { ShowingTerms } from "../../convex/lib/showings";

type Item = { str: string; x: number; y: number; w: number };

/** Make the real PDF the way the screen does, then read every page back as text with its height on the page. */
async function readBack(showings: ShowingTerms[], logged = showings.length, address = "12 Palm Way, Cape Coral, FL 33904") {
  let blob: Blob | null = null;
  const link = { download: "", href: "", click() {} };
  const saved = { window: (globalThis as { window?: unknown }).window, document: (globalThis as { document?: unknown }).document };
  Object.assign(globalThis, { window: globalThis, document: { createElement: () => link } });
  Object.assign(URL, {
    createObjectURL: (made: Blob) => {
      blob = made;
      return "blob:update";
    },
    revokeObjectURL: () => {},
  });
  try {
    await downloadSellerUpdatePdf({
      address,
      from: "2026-11-01",
      to: "2026-12-08",
      showings,
      logged,
      agent,
      preparedOn: new Date(2026, 11, 8, 13, 37, 42),
    });
  } finally {
    Object.assign(globalThis, saved);
  }
  const data = new Uint8Array(await blob!.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false }).promise;
  const pages: { text: string; items: Item[] }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    const items = (content.items as { str: string; transform: number[]; width: number }[]).map((item) => ({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      w: item.width,
    }));
    pages.push({ text: items.map((item) => item.str).join(" "), items });
  }
  return { pages, fileName: link.download };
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
// Long words, so a line end lands inside one often: they must move to the next line whole, never split "un-".
const sentence = "Uncharacteristically, the buyers found the refurbishment extraordinarily thoughtful and the neighbourhood unquestionably welcoming. ";
const showing = (day: number, extra: Partial<ShowingTerms> = {}): ShowingTerms => ({
  date: `2026-11-${String(day).padStart(2, "0")}`,
  time: "10:30",
  priceCameUp: false,
  conditionCameUp: false,
  followUp: true,
  showingAgent: "Pat Jones",
  brokerage: "Gulf Realty",
  ...extra,
});
const squash = (text: string) => text.replace(/\s+/g, "");
const NOT_ADVICE = "This lists what showing agents told your agent, as written.";
const FOOTER_TEXT = squash(
  "This lists what showing agents told your agent, as written. It is not advice and does not value the house." +
    "Sam Agent, Broker Associate · Sample Realty (239) 555-0100 · Office (239) 555-0199 sam@example.com 100 Main Street, Suite 200, Cape Coral, FL 33904 License BK1234567",
);
const footerTop = (page: { items: Item[] }) => page.items.find((item) => item.str.startsWith("This lists what showing agents"))!.y;
/** Nothing in the body reaches the footer (PDF heights count up from the foot of the page). */
function clearOfFooter(page: { items: Item[] }) {
  const top = footerTop(page);
  const body = page.items.filter((item) => item.str.trim() && !(item.y <= top && FOOTER_TEXT.includes(squash(item.str))));
  return body.every((item) => item.y > top + 9);
}
/** The body's first line under the fixed header. */
function firstBodyLine(page: { items: Item[] }) {
  const prepared = page.items.find((item) => item.str.startsWith("Prepared"))!.y;
  const body = page.items.filter((item) => item.str.trim() && item.y < prepared - 1 && item.y > footerTop(page));
  const top = Math.max(...body.map((item) => item.y));
  return body
    .filter((item) => Math.abs(item.y - top) < 2)
    .map((item) => item.str)
    .join("");
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("the seller update PDF, read back from the real file", () => {
  it("long feedback runs onto later pages: each carries the title, the page line and the footer, and a showing carried over keeps its date above it", async () => {
    const showings = Array.from({ length: 6 }, (_, at) =>
      showing(at + 2, { feedback: (`F${at + 1}Z ` + sentence.repeat(12)).slice(0, 1000).trim(), interest: at % 2 ? "interested" : "notInterested" }),
    );
    const { pages, fileName } = await readBack(showings);
    expect(pages.length).toBeGreaterThan(2);
    pages.forEach((page, at) => {
      expect(squash(page.text)).toContain("SELLERUPDATE");
      expect(page.text).toContain("Showings at 12 Palm Way");
      expect(page.text).toContain(`Prepared December 8, 2026, 1:37:42 PM · Page ${at + 1} of ${pages.length}`);
      expect(page.text).toContain(NOT_ADVICE);
      expect(clearOfFooter(page), `page ${at + 1}`).toBe(true);
      // Every later page starts with a showing's date: either a new showing or the rest of one with its date again.
      if (at > 0) expect(firstBodyLine(page), `page ${at + 1}`).toMatch(/^November \d+, 2026, 10:30 AM$/);
    });
    // Every feedback is in the file, whole, read down the body page after page (leaving out the dates and the
    // words lines, which a carried-over showing repeats), and no word is split with a hyphen.
    const body = squash(
      pages
        .map((page) => {
          const prepared = page.items.find((item) => item.str.startsWith("Prepared"))!.y;
          return page.items
            .filter((item) => item.y < prepared - 1 && item.y > footerTop(page))
            .filter((item) => !/^(November \d+, 2026, 10:30 AM|Not interested|Interested|\d+ showings\.)$/.test(item.str.replace(/\s+/g, " ").trim()))
            .map((item) => item.str)
            .join(" ");
        })
        .join(" "),
    );
    expect(body).not.toContain("-");
    for (const each of showings) expect(body).toContain(squash(each.feedback!));
    expect(squash(pages[0].text)).toContain("6showings.");
    expect(fileName).toMatch(/^seller-update-.*-2026-12-08-133742\.pdf$/);
  }, 60_000);

  it("says only the count and each showing as written: no showing agent, brokerage, follow-up, tally or platform name", async () => {
    const { pages } = await readBack([
      showing(20, { interest: "interested", feedback: "Loved the lanai." }),
      showing(5, { interest: "notInterested", priceCameUp: true, conditionCameUp: true }),
    ]);
    expect(pages).toHaveLength(1);
    const text = pages[0].text;
    expect(text).not.toMatch(/Page \d+ of/);
    expect(text).toContain("Prepared December 8, 2026, 1:37:42 PM");
    expect(squash(text)).toContain("2showings.");
    expect(squash(text)).toContain(squash("November 5, 2026, 10:30 AM Not interested · Price came up · Condition came up No feedback written."));
    expect(squash(text)).toContain(squash("November 20, 2026, 10:30 AM Interested Loved the lanai."));
    expect(text.indexOf("November 5")).toBeLessThan(text.indexOf("November 20"));
    expect(text).not.toMatch(/Pat Jones|Gulf Realty|follow|came up in|\b1 interested/i);
    expect(text).not.toContain(PLATFORM_NAME);
  }, 60_000);

  it("a pasted link wider than the line is printed whole, in pieces that stay on the page; ordinary words stay whole", async () => {
    const link = "X".repeat(20) + "https://example.com/" + "a".repeat(110);
    const feedback = `See ${link} please, the agent said the kitchen was wonderful.`;
    const { pages } = await readBack([showing(3, { feedback })]);
    expect(pages).toHaveLength(1);
    const body = pages[0].items.filter((item) => item.str.trim());
    // Nothing runs past the right margin (612 points wide, 56 each side).
    for (const item of body) expect(item.x + item.w, item.str).toBeLessThanOrEqual(612 - 56 + 0.5);
    expect(squash(pages[0].text)).toContain(squash(feedback));
    expect(pages[0].text).not.toMatch(/wonder-|kitch-/);
  }, 60_000);

  it("leaving showings off never lowers the count, and a showing with no interest said and nothing ticked has no words line", async () => {
    const { pages } = await readBack([showing(4, { feedback: "Quiet street." }), showing(9, { interest: "interested" })], 4);
    const text = squash(pages[0].text);
    expect(text).toContain(squash("4 showings. 2 are listed below."));
    expect(text).toContain(squash("November 4, 2026, 10:30 AM Quiet street."));
    expect(text).not.toContain("Notsaid");
    expect(text).toContain(squash("November 9, 2026, 10:30 AM Interested No feedback written."));
  }, 60_000);

  it("with none in the dates, it says so", async () => {
    const { pages } = await readBack([]);
    expect(pages[0].text).toContain("No showings were logged from November 1, 2026 to December 8, 2026.");
  }, 60_000);
});

describe("the seller update PDF: what the fonts can draw, and long runs", () => {
  it("knows what the fonts can draw: accents, curly quotes, dashes, % and the euro do; emoji and Chinese do not", () => {
    for (const character of Array.from("aZ09 %&é ñ ü Ç ß “”‘’–—…€•°½")) expect(pdfCanDraw(character), character).toBe(true);
    for (const character of ["😀", "房", "Ł", "\u0301", "👨‍👩‍👧"]) expect(pdfCanDraw(character), character).toBe(false);
    expect(pdfPrintable("Buyers loved it 😍 but the price is high.")).toBe("Buyers loved it but the price is high.");
    expect(pdfPrintable("😀 Nice")).toBe("Nice");
    expect(pdfPrintable("Nice 😀")).toBe("Nice");
    // The space left before punctuation or at a line end closes up too; spacing the agent typed is kept.
    expect(pdfPrintable("loved the garden 🌿, thought")).toBe("loved the garden, thought");
    expect(pdfPrintable("loved it 🌿 . Next")).toBe("loved it. Next");
    expect(pdfPrintable("Great 😀\nNext line")).toBe("Great\nNext line");
    expect(pdfPrintable("Wait , what ?")).toBe("Wait , what ?");
    // An accent typed as two characters is joined, and prints.
    expect(pdfPrintable("Jose\u0301")).toBe("José");
  });

  it("an emoji and Chinese are left out of the PDF, never printed as junk; the rest is whole", async () => {
    const feedback = "Buyers loved it 😍 but the price is high. Señora García said “too dark” – 50% of rooms. 房子很好";
    const { pages } = await readBack([showing(3, { feedback })]);
    const text = pages[0].text;
    expect(squash(text)).toContain(squash("Buyers loved it but the price is high. Señora García said “too dark” – 50% of rooms."));
    expect(text).not.toMatch(/[=\u3400-\u9fff\u{1F300}-\u{1FAFF}]/u);
  }, 60_000);

  it("a long run is cut just after a - or / in reach, and only mid-word when there is none; nothing is added or lost", () => {
    expect(fitLongWords("Okeechobee-Boulevard-Extension,", 25)).toBe("Okeechobee-Boulevard-\nExtension,");
    expect(fitLongWords("x".repeat(30), 25)).toBe("x".repeat(25) + "\n" + "xxxxx");
    expect(fitLongWords("Liked the kitchen.", 25)).toBe("Liked the kitchen.");
    const pool = ["a", "W", " ", "\n", "-", "/", "é"];
    for (let k = 0; k < 500; k++) {
      const text = Array.from({ length: 1 + ((k * 37) % 300) }, (_, at) => pool[(at * 7 + k) % pool.length]).join("");
      expect(fitLongWords(text, 40).replace(/\n/g, "")).toBe(text.replace(/\n/g, ""));
    }
  });

  it("a long street name in the title stays on the page, cut after its hyphen", async () => {
    const address = "4521 Okeechobee-Boulevard-Extension, West Palm Beach, FL 33409";
    const { pages } = await readBack([showing(3, { feedback: "Fine." })], 1, address);
    for (const item of pages[0].items.filter((each) => each.str.trim())) expect(item.x + item.w, item.str).toBeLessThanOrEqual(612 - 56 + 0.5);
    expect(squash(pages[0].text)).toContain(squash(`Showings at ${address}`));
    expect(pages[0].items.some((item) => item.str.trim().endsWith("Okeechobee-Boulevard-"))).toBe(true);
  }, 60_000);

  it("when the screen no longer shows what it was made from, nothing is downloaded", async () => {
    let clicked = false;
    const saved = { window: (globalThis as { window?: unknown }).window, document: (globalThis as { document?: unknown }).document };
    Object.assign(globalThis, { window: globalThis, document: { createElement: () => ({ click: () => (clicked = true) }) } });
    Object.assign(URL, { createObjectURL: () => "blob:update", revokeObjectURL: () => {} });
    try {
      const done = await downloadSellerUpdatePdf(
        { address: "12 Palm Way", from: "2026-11-01", to: "2026-12-08", showings: [showing(3)], logged: 1, agent, preparedOn: new Date() },
        () => false,
      );
      expect(done).toBe(false);
      expect(clicked).toBe(false);
    } finally {
      Object.assign(globalThis, saved);
    }
  }, 60_000);
});

describe("the seller update PDF: feedback that is all emoji", () => {
  it("prints a plain line under the date, never nothing; the copied text keeps the emoji", async () => {
    const feedback = "😀👍🏡";
    const { pages } = await readBack([showing(3, { feedback })]);
    expect(squash(pages[0].text)).toContain(squash("November 3, 2026, 10:30 AM No feedback that can be printed."));
    const copied = sellerUpdatePrintText({ address: "12 Palm Way", from: "2026-11-01", to: "2026-12-08", showings: [showing(3, { feedback })], logged: 1, preparedOn: new Date() }).plain;
    expect(copied).toContain(feedback);
    expect(copied).not.toContain("No feedback that can be printed.");
  }, 60_000);
});

describe("the seller update PDF: the walk's sentence", () => {
  it("a dropped emoji leaves no space before the comma", async () => {
    const { pages } = await readBack([showing(3, { feedback: "My buyers loved the garden 🌿, thought the main bathroom was small." })]);
    expect(pages[0].text.replace(/\s+/g, " ")).toContain("My buyers loved the garden, thought the main bathroom was small.");
  }, 60_000);
});
