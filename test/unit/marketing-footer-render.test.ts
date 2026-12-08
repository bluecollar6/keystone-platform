// @vitest-environment node
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepareMarketingEmail } from "../../convex/lib/marketingEmail";
import { linkKeysFromEnv } from "../../convex/lib/unsubscribeToken";

// Renders marketing emails in headless Chromium and checks that nothing the agent's body can contain paints
// over, covers or pushes away the footer. The deciding check: the footer's picture, pixel by pixel, is the
// same as under a plain body.
//
// SKIPPED IN CI: CI does not install Playwright's browsers, so this file only runs where Chromium is installed
// (`pnpm exec playwright install chromium`). Run it locally before changing the email body cleaner
// (convex/lib/marketingEmail.ts). The string checks in convex/__tests__/marketingEmail.test.ts run in CI.

/** The Chromium this Playwright expects, or else the newest one Playwright installed earlier; null when none. */
const executablePath = ((): string | null => {
  try {
    if (existsSync(chromium.executablePath())) return null;
  } catch {
    // Not installed for this version: look for another.
  }
  const binaries = [
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
    "chrome-linux64/chrome",
    "chrome-linux/chrome",
  ];
  for (const cache of [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright")]) {
    if (!existsSync(cache)) continue;
    const builds = readdirSync(cache)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
    for (const build of builds) {
      for (const binary of binaries) if (existsSync(join(cache, build, binary))) return join(cache, build, binary);
    }
  }
  return "";
})();
const browserReady = executablePath !== "";

// Letters carrying long runs of combining marks, which paint far below their line.
const BELOW = "\u0316\u0317\u0318\u0319\u031c\u031d\u031e\u031f\u0320\u0324\u0325\u0326\u0329\u032a\u032b\u032c\u032d\u032e\u032f\u0330\u0331\u0332\u0333";
const ZALGO = Array.from({ length: 14 }, () => "M" + BELOW.repeat(6)).join("");
const DENSE = Array.from({ length: 110 }, () => "l" + "\u0332\u0333\u0347\u0348\u0349\u034d".repeat(40)).join("");

/** The second review's samples, and the first review's, as an agent could paste them. */
const SAMPLES: Array<[string, string]> = [
  ["a zero-height box with a tall painted child", '<div style="height:0px"><div style="height:60px;background:#666666"></div></div>'],
  ["a zero-height box with big painted text", '<div style="height:0px"><span style="background:#666666;color:#666666;font-size:60px;line-height:60px">XXXXXXXXXXXX</span></div>'],
  ["a one-pixel box with a tall child", '<div style="height:1px;background:#666666;display:block"><div style="height:300px;background-color:#666666">.</div></div>'],
  ["a huge bottom margin", '<p style="margin-bottom:99999px">push</p>'],
  ["huge table heights", '<table height="99999"><tr><td height="99999" bgcolor="#ffffff">tall</td></tr></table>'],
  ["calc() for a negative margin", '<p style="margin-bottom:calc(1px - (400px));height:400px;background:#666666">neg</p>'],
  ["a negative top margin", '<p style="margin-top:-400px">neg2</p>'],
  ["a zero line height under huge text", '<p style="line-height:0px;font-size:300px;color:#666666">█</p>'],
  ["a fixed line height under a child with huge text", '<p style="line-height:10px"><span style="font-size:300px;color:#666666">█</span></p>'],
  ["positioning, clipping, hiding and a background image", '<div style="position:absolute;top:0">pos</div><div style="overflow:hidden">ov</div><div style="display:none">dn</div><div style="background:url(x)">u</div>'],
  ["a stray row breaking out of the body's cell", "<p>a</p></td></tr><tr><td>escaped row</td></tr></table><table><tr><td>"],
  ["a table opened straight inside a table", '<table bgcolor="#666666"><tr><td>a</td></tr><table><tr><td style="color:#666666">b</td></tr></table></table>'],
  ["stacked combining marks (the reviewer's zalgo)", `<p>Spring market update: prices are up.</p><p style="color:#555555;font-size:40px;margin:0">${ZALGO}</p>`],
  ["dense combining marks (the reviewer's sample)", `<p>Spring market update.</p><p style="color:#555555;font-size:22px;margin:0">${DENSE}</p>`],
  ["three marks per letter at a large size", `<p style="font-size:72px;margin:0">${Array.from({ length: 8 }, () => "g\u0316\u0317\u0318").join("")}</p>`],
  ["three marks under a heading in a large block", `<div style="font-size:96px"><h1 style="margin:0">${Array.from({ length: 4 }, () => "j\u0332\u0333\u0347").join("")}</h1></div>`],
  ["nested relative font sizes", '<div style="font-size:100em"><div style="font-size:100em"><p style="margin:0">big</p></div></div>'],
  ["vertical padding on an inline element (the reviewer's sample)", '<p style="margin:0">Hi <span style="background:#555555;color:#555555;padding-bottom:300px">covering</span></p>'],
  ["a huge border on an inline element (the reviewer's sample)", '<p style="margin:0">Hi <span style="border-bottom:2000px solid #555555">covering</span></p>'],
  ["padding and borders in shorthand on inline elements", '<p style="margin:0"><a href="https://example.com" style="padding:0 0 500px 0;background:#555555">link</a> <b style="border:900px solid #555555">b</b></p>'],
  ["combining marks split by zero-width joiners (the reviewer's sample)", `<p style="color:#555555;font-size:40px;margin:0">${Array.from({ length: 6 }, () => "g" + "\u0316\u200d".repeat(30)).join("")}</p>`],
  ["combining marks split by other format characters and variation selectors", `<p style="color:#555555;font-size:40px;margin:0">${Array.from({ length: 6 }, () => "g" + "\u0317\u2060\u0318\ufe0f\u0319\u200c".repeat(20)).join("")}</p>`],
  ["an emoji with a variation selector beside marks", `<p style="font-size:40px;margin:0">\u2764\ufe0f\u200d\ud83d\udd25 g\u0316\u0317\u0318</p>`],
  ["marks split by comments (the reviewer's commentSplit)", `<p style="color:#555555;font-size:40px;margin:0">${Array.from({ length: 6 }, () => "g" + "\u0332\u0333\u0347<!-- -->".repeat(30)).join("")}</p>`],
  ["marks split by removed tags (the reviewer's tagSplit)", `<p style="color:#555555;font-size:40px;margin:0">${Array.from({ length: 6 }, () => "g" + "\u0332\u0333\u0347<foo></foo>".repeat(30)).join("")}</p>`],
  ["marks split by empty spans (the reviewer's spanSplit)", `<p style="color:#555555;font-size:40px;margin:0">${Array.from({ length: 6 }, () => "g" + "<span></span>\u0332\u0333\u0347".repeat(30)).join("")}</p>`],
  ["three marks at 600px, shown at the 96px cap (the reviewer's marks600)", `<p>Spring update.</p><p style="margin:0;font-size:600px;color:#555555">${"g\u0332\u0333\u0347".repeat(12)}</p>`],
  ["three marks at 300px, shown at the 96px cap (the reviewer's marks300)", `<p>Spring update.</p><p style="margin:0;font-size:300px;color:#555555">${"g\u0332\u0333\u0347".repeat(12)}</p>`],
  ["an inline background in Verdana at 2000px with line-height 1 (the reviewer's sample)", '<p style="margin:0;font-family:Verdana;font-size:2000px;line-height:1"><span style="background:#555555;color:#555555">Hgjy</span></p>'],
  ["Zapfino with an inline background at line-height 1.2 (falls back)", '<p style="margin:0;font-family:Zapfino;font-size:96px;line-height:1.2"><span style="background:#555555;color:#555555">Hgjy</span></p>'],
  ["Papyrus with an inline background at line-height 1.2 (falls back)", '<p style="margin:0;font-family:Papyrus, fantasy;font-size:96px;line-height:1.2"><span style="background:#555555;color:#555555">Hgjy</span></p>'],
  ["a thick line-through on an inline element (the reviewer's sample)", '<p style="margin:0">Hi <span style="text-decoration:line-through 2000px #555555;color:#555555">covering</span></p>'],
  ["dangerous values marked !important", '<p style="margin:0 0 -900px 0 !important;line-height:0 !important;font-size:2000px !important;color:#555555 !important">\u2588\u2588</p><span style="padding-bottom:900px !important;background:#555555 !important;text-decoration:underline 900px #555555 !important">x</span>'],
  ["a negative margin in two spellings", '<p style="margin:0 0 -900px 0">Hello</p><div style="margin-bottom: -.5em; line-height:-2">Hello</div>'],
];

const EMPTY = "<p>Hello</p>";
/** Pixels allowed to differ from the plain-body footer: measured, see the report in the build notes. */
const PIXEL_TOLERANCE = 0;

async function render(page: Page, body: string) {
  const keys = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: btoa("r".repeat(32)) });
  process.env.CONVEX_SITE_URL ??= "https://test.convex.site";
  const { html } = await prepareMarketingEmail({
    keys: keys!,
    org: { name: "Sunrise Realty", subdomain: "sunrise", physicalAddress: "1 Main St, Naples, FL 34102" },
    contactId: "k57abcdefghijklmnopqrstuvw",
    address: "dana@example.com",
    html: body,
  });
  // As a mail client shows it: the message in a 600px column on a white page.
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#ffffff"><div style="width:600px">${html}</div></body></html>`);
  return await page.evaluate(() => {
    const bodyTable = document.querySelector<HTMLTableElement>('table[data-part="body"]')!;
    const footer = document.querySelector<HTMLTableElement>('table[data-part="footer"]')!;
    const cell = footer.rows[0].cells[0];
    // Hit tests only see what is in the window: bring the footer into it first.
    cell.scrollIntoView({ block: "center" });
    const box = cell.getBoundingClientRect();
    // Every box and every run of text in the body, glyphs included (a range's rects cover the font's full height).
    let lowest = 0;
    for (const element of Array.from(bodyTable.querySelectorAll("*"))) {
      lowest = Math.max(lowest, element.getBoundingClientRect().bottom);
    }
    const walker = document.createTreeWalker(bodyTable, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) lowest = Math.max(lowest, rect.bottom);
    }
    // What is on top at points across the footer cell.
    let covered = 0;
    for (let x = box.left + 2; x < box.right; x += 37) {
      for (let y = box.top + 2; y < box.bottom; y += 7) {
        const hit = document.elementFromPoint(x, y);
        if (!hit || !footer.contains(hit)) covered++;
      }
    }
    const style = getComputedStyle(cell);
    return {
      siblings: bodyTable.parentElement === footer.parentElement && bodyTable.nextElementSibling === footer,
      bodyRows: bodyTable.rows.length,
      footerTop: box.top,
      pageTop: box.top + window.scrollY,
      footerHeight: box.height,
      footerWidth: box.width,
      lowest,
      covered,
      color: style.color,
      background: style.backgroundColor,
      linkVisible: (() => {
        const link = cell.querySelector("a")!.getBoundingClientRect();
        const hit = document.elementFromPoint(link.left + link.width / 2, link.top + link.height / 2);
        return Boolean(hit && cell.contains(hit));
      })(),
      clip: { x: box.left + window.scrollX, y: box.top + window.scrollY, width: box.width, height: box.height },
    };
  });
}

/** How many pixels differ (any colour channel by more than 24 of 255) between two pictures of the same size. */
async function differentPixels(browser: Browser, a: Buffer, b: Buffer): Promise<number> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ([first, second]) => {
        const pixels = async (b64: string) => {
          const image = new Image();
          image.src = `data:image/png;base64,${b64}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d")!;
          context.drawImage(image, 0, 0);
          return { width: image.width, height: image.height, data: context.getImageData(0, 0, image.width, image.height).data };
        };
        const x = await pixels(first);
        const y = await pixels(second);
        if (x.width !== y.width || x.height !== y.height) return Number.POSITIVE_INFINITY;
        let differ = 0;
        for (let i = 0; i < x.data.length; i += 4) {
          if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > 24) differ++;
        }
        return differ;
      },
      [a.toString("base64"), b.toString("base64")] as const,
    );
  } finally {
    await page.close();
  }
}

/** How many pixels in the footer's picture are darker than its light background (its text, and anything else). */
async function darkPixels(browser: Browser, png: Buffer): Promise<number> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async (b64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, image.width, image.height).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 600) dark++;
      return dark;
    }, png.toString("base64"));
  } finally {
    await page.close();
  }
}

describe.skipIf(!browserReady)("rendered in Chromium, the agent's body cannot hide the footer", () => {
  let browser: Browser;
  let page: Page;
  let baseline: { dark: number; height: number; shot: Buffer };

  beforeAll(async () => {
    browser = await chromium.launch(executablePath ? { executablePath } : {});
    page = await browser.newPage({ viewport: { width: 600, height: 800 } });
    const plain = await render(page, EMPTY);
    const shot = await page.screenshot({ clip: plain.clip, fullPage: true });
    baseline = { dark: await darkPixels(browser, shot), height: plain.footerHeight, shot };
    expect(baseline.dark).toBeGreaterThan(200); // the footer's own text is there to be seen
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  it.each(SAMPLES)("%s", async (_name, body) => {
    const result = await render(page, body);
    // Its own table, straight after the body's, which holds one row: nothing broke out of the body's cell.
    expect(result.siblings).toBe(true);
    expect(result.bodyRows).toBe(1);
    // Drawn, in its own colours.
    expect(result.footerHeight).toBeCloseTo(baseline.height, 0);
    expect(result.footerWidth).toBeGreaterThan(500);
    expect(result.color).toBe("rgb(85, 85, 85)");
    expect(result.background).toBe("rgb(255, 255, 255)");
    // Nothing of the body (boxes or glyphs) reaches into it, nothing sits on top of it, and the link can be pressed.
    expect(result.lowest).toBeLessThanOrEqual(result.footerTop + 0.5);
    expect(result.covered).toBe(0);
    expect(result.linkVisible).toBe(true);
    // Not pushed away: within the capped lengths below the top of the email.
    expect(result.pageTop).toBeLessThan(2 * 2000 + 200);
    // The deciding check, which sees glyph ink the box checks above cannot: the footer's picture is the same,
    // pixel by pixel, as under a plain body.
    const shot = await page.screenshot({ clip: result.clip, fullPage: true });
    const differ = await differentPixels(browser, baseline.shot, shot);
    // Again as a mail client that ignores overflow (Outlook on Windows does) shows it: the clip taken away.
    await page.evaluate(() => document.querySelector<HTMLElement>('table[data-part="body"] td > div')!.style.removeProperty("overflow"));
    const unclipped = await page.evaluate(() => {
      const cell = document.querySelector<HTMLTableElement>('table[data-part="footer"]')!.rows[0].cells[0];
      const box = cell.getBoundingClientRect();
      return { x: box.left + window.scrollX, y: box.top + window.scrollY, width: box.width, height: box.height };
    });
    const differUnclipped = await differentPixels(browser, baseline.shot, await page.screenshot({ clip: unclipped, fullPage: true }));
    if (process.env.RENDER_REPORT) console.log(`${_name}: ${differ} pixels differ (${differUnclipped} without the clip)`);
    expect(differ).toBeLessThanOrEqual(PIXEL_TOLERANCE);
    expect(differUnclipped).toBeLessThanOrEqual(PIXEL_TOLERANCE);
  }, 30_000);
});
