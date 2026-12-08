// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  SHEET_LIMITS,
  SIGN_IN_ROWS,
  bounded,
  downloadOpenHouseSheetPdf,
  drawable,
  openHouseSheetText,
  sheetFileName,
  type OpenHouseSheetPrint,
} from "@/components/dashboard/property-open-house-pdf";

const agent = {
  name: "Sam Agent",
  title: "Broker Associate",
  brokerageName: "Sample Realty",
  phone: "239-555-0100",
  email: "sam@example.com",
  licenseNumber: "BK1234567",
};
const sheet = (extra: Partial<OpenHouseSheetPrint> = {}): OpenHouseSheetPrint => ({
  address: "7 Egret Court",
  city: "Cape Coral",
  state: "FL",
  zip: "33904",
  date: "2026-12-12",
  agent,
  preparedOn: new Date(2026, 11, 8, 16, 32, 7),
  ...extra,
});

const squash = (text: string) => text.replace(/\s+/g, "");

/** Make the real PDF the way the screen does, then read it back as text. */
async function readBack(input: OpenHouseSheetPrint) {
  let blob: Blob | null = null;
  let name = "";
  let revoked = "";
  const saved = { window: (globalThis as { window?: unknown }).window, document: (globalThis as { document?: unknown }).document };
  const timers: { run: () => void; ms: number }[] = [];
  Object.assign(globalThis, {
    window: { setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }) },
    document: {
      createElement: () => ({
        set download(value: string) {
          name = value;
        },
        click() {},
      }),
    },
  });
  Object.assign(URL, {
    createObjectURL: (made: Blob) => {
      blob = made;
      return "blob:sheet";
    },
    revokeObjectURL: (url: string) => {
      revoked = url;
    },
  });
  try {
    await downloadOpenHouseSheetPdf(input);
  } finally {
    Object.assign(globalThis, saved);
  }
  const data = new Uint8Array(await blob!.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false }).promise;
  const pages: string[] = [];
  /** Each piece of text on the first page with its height from the foot of the page (points). */
  let lines: { text: string; y: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items as { str: string; transform: number[] }[];
    pages.push(items.map((item) => item.str).join(" "));
    if (n === 1) lines = items.filter((item) => item.str.trim()).map((item) => ({ text: item.str, y: item.transform[5] }));
  }
  return { pages, lines, name, timers, revoked: () => revoked };
}

describe("open house sign-in sheet", () => {
  it("says only the title, the address, the date, the three columns and the agent's block, on one page", async () => {
    const { pages, name, timers, revoked } = await readBack(sheet());
    expect(pages).toHaveLength(1);
    // pdf.js splits words where letters are spaced out ("N A M E"): compare without the spaces.
    const text = squash(pages[0]);
    for (const words of [
      "Open house sign-in",
      "7 Egret Court",
      "Cape Coral, FL 33904",
      "Saturday, December 12, 2026",
      "NAME",
      "EMAIL",
      "PHONE",
      "Sam Agent, Broker Associate · Sample Realty",
      "(239) 555-0100 · sam@example.com",
      "License BK1234567",
    ]) {
      expect(text).toContain(squash(words));
    }
    // Nothing about texts or consent, no promise about the details, no platform name.
    expect(text).not.toMatch(/textme|texts|consent|agree|STOP|EstateVision|RealPlatform|yourdetails/i);
    // Named for the open house day picked, and the file's address is let go after 10 seconds.
    expect(name).toBe("open-house-sign-in-7-egret-court-2026-12-12.pdf");
    expect(timers.map((timer) => timer.ms)).toEqual([10_000]);
    timers[0].run();
    expect(revoked()).toBe("blob:sheet");
  });

  it("prints the date of an open house still to come, as the sheet is printed before it", async () => {
    const { pages } = await readBack(sheet({ date: "2027-06-05", preparedOn: new Date(2026, 11, 8, 9, 0, 0) }));
    expect(squash(pages[0])).toContain(squash("Saturday, June 5, 2027"));
  });

  it("with no date picked, prints a line to write it on", async () => {
    const { pages } = await readBack(sheet({ date: "" }));
    expect(squash(pages[0])).toContain("Date:____");
    expect(openHouseSheetText(sheet({ date: null })).date).toMatch(/^Date: _+$/);
  });

  it("with no agent details, prints no empty block", () => {
    expect(openHouseSheetText(sheet({ agent: null })).agentLines).toEqual([]);
    expect(openHouseSheetText(sheet()).rows).toBe(SIGN_IN_ROWS);
  });

  it("leaves out characters the sheet's fonts cannot draw instead of printing them wrong", async () => {
    expect(drawable("7 Egret Court 🏡")).toBe("7 Egret Court");
    expect(drawable("Café · Suite “B” – €5")).toBe("Café · Suite “B” – €5");
    expect(drawable("Ōkubo 大久保 Lane")).toBe("kubo Lane");
    const { pages } = await readBack(sheet({ address: "7 Egret Court 🏡", agent: { ...agent, name: "Sam 😀 Agent" } }));
    expect(squash(pages[0])).toContain("7EgretCourt");
    expect(squash(pages[0])).toContain("SamAgent,BrokerAssociate");
    expect(pages[0]).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });
});

/** Words repeated to n characters. */
const long = (n: number, word: string) => Array.from({ length: Math.ceil(n / (word.length + 1)) }, () => word).join(" ").slice(0, n);
const longestAgent = {
  name: long(120, "Maximilian"),
  title: long(60, "Associate"),
  brokerageName: long(120, "Brokerage"),
  phone: "239-555-0100 ext 12345 mobile only",
  email: `${"w".repeat(180)}@example.com`,
  officePhone: "239-555-0199 ext 98765 front desk",
  website: `https://${"www".repeat(60)}.com`,
  officeAddress: long(200, "Boulevard"),
  licenseNumber: "L".repeat(60),
};

describe("open house sign-in sheet: always one page", () => {
  it("cuts long text at a word with a mark the fonts can draw", () => {
    expect(bounded("7 Egret Court", 20)).toBe("7 Egret Court");
    expect(bounded("Wellington Wellington Wellington", 26)).toBe("Wellington Wellington…");
    expect(bounded("W".repeat(30), 20)).toBe(`${"W".repeat(19)}…`);
    expect(drawable("…")).toBe("…");
  });

  it.each([
    ["the longest address, place and agent block", { address: long(300, "Wellington"), city: long(300, "Wellington"), state: "FL", zip: "33904", agent: longestAgent }],
    ["an address with no spaces", { address: "W".repeat(300), agent: longestAgent }],
  ])("%s: one page, and the agent's block stays below the 15th row", async (_label, extra) => {
    const { pages, lines } = await readBack(sheet(extra));
    expect(pages).toHaveLength(1);
    const text = openHouseSheetText(sheet(extra));
    expect(text.address.length).toBeLessThanOrEqual(SHEET_LIMITS.address);
    expect(text.agentLines.every((line) => line.length <= SHEET_LIMITS.agentLine)).toBe(true);
    expect(pages[0]).toContain("…");
    // The column headings sit in a 22-point band; under them, the 15 rows of 30 points. The agent's top line
    // (9-point letters) must start below the last row.
    const headings = lines.find((line) => squash(line.text) === "NAME")!.y;
    const lastRowEnds = headings - 22 - SIGN_IN_ROWS * 30;
    const agentTop = Math.max(...lines.filter((line) => line.y < lastRowEnds + 60).map((line) => line.y)) + 9;
    expect(agentTop).toBeLessThan(lastRowEnds);
    expect(lines.filter((line) => line.y < lastRowEnds).length).toBeGreaterThanOrEqual(5);
  });
});

describe("open house sign-in sheet: the file name", () => {
  it("is named for the open house day when one is picked, else for when it was made, to the second", () => {
    const made = new Date(2026, 11, 8, 16, 32, 7);
    expect(sheetFileName("48 Heron Lane", "2026-12-12", made)).toBe("open-house-sign-in-48-heron-lane-2026-12-12.pdf");
    expect(sheetFileName("48 Heron Lane", "", made)).toBe("open-house-sign-in-48-heron-lane-2026-12-08-163207.pdf");
    expect(sheetFileName("48 Heron Lane", null, made)).toBe("open-house-sign-in-48-heron-lane-2026-12-08-163207.pdf");
  });
});

vi.setConfig({ testTimeout: 60_000 });
