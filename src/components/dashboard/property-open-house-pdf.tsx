"use client";

import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import { pdfFileName } from "@/components/dashboard/property-net-sheet-pdf";
import { visitDateLabel } from "../../../convex/lib/openHouseVisits";

/** Ruled rows on the sheet: room to write by hand, and the agent's block still clear at the foot. */
export const SIGN_IN_ROWS = 15;
export const SIGN_IN_COLUMNS = ["Name", "Email", "Phone"] as const;

export type OpenHouseSheetPrint = {
  address: string;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  /** The open house date ("YYYY-MM-DD"), or empty for a line to write it on. */
  date?: string | null;
  agent?: FlyerAgent | null;
  /** When the file was made: only in its name, never on the sheet. */
  preparedOn: Date;
};

/** The extra characters the PDF's built-in fonts can draw beyond Latin-1 (Windows-1252). */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/**
 * Only what the sheet's fonts can draw: anything else (an emoji, a character from another alphabet) is left out
 * rather than printed as a wrong mark. Runs of spaces left behind become one.
 */
export function drawable(text: string): string {
  return Array.from(text)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.includes(char);
    })
    .join("")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** The most characters each part of the sheet prints: beyond it, cut at a word with "…" (a mark the fonts can draw). */
/**
 * The sheet's file name: named for the open house day when one is picked
 * (open-house-sign-in-48-heron-lane-2026-12-12.pdf), else for when it was made, to the second, as the other PDFs.
 */
export function sheetFileName(address: string, date: string | null | undefined, preparedOn: Date): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return pdfFileName("open-house-sign-in", address, preparedOn);
  const place = address.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "property";
  return `open-house-sign-in-${place}-${date}.pdf`;
}

export const SHEET_LIMITS = { address: 140, place: 90, agentLine: 120 } as const;

/** The text cut to `max` characters, at a space when there is one near, ending "…". */
export function bounded(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Everything the sign-in sheet says: the title, the address, the date (or a line to write it on), the three columns
 * and the agent's own contact block. Nothing about what happens to the details, no texting box or texting words (a
 * tick on paper is not consent: that comes only from the person, on a form), and no platform name.
 */
export function openHouseSheetText({ address, city, state, zip, date, agent }: OpenHouseSheetPrint) {
  const place = [city?.trim(), [state?.trim(), zip?.trim()].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    title: "Open house sign-in",
    address: bounded(drawable(address), SHEET_LIMITS.address),
    place: bounded(drawable(place), SHEET_LIMITS.place),
    date: date ? visitDateLabel(date) : "Date: ______________________________",
    columns: [...SIGN_IN_COLUMNS],
    rows: SIGN_IN_ROWS,
    agentLines: agentLinesOf(agent)
      .map((line) => bounded(drawable(line), SHEET_LIMITS.agentLine))
      .filter(Boolean),
  };
}

const FOREST = "#123f35";
const GOLD = "#a67c2e";
const INK = "#1b2a25";
const MUTED = "#5a655c";
const SAND = "#e6dfcf";
const LINEN = "#f3eee2";

/*
 * Always one page: the address takes at most two lines and the place, the date and each agent line one, each cut
 * with "…" when longer (as well as the character limits above, so the cut also holds for wide letters). The
 * 15 rows end above the tallest agent block (five lines) at the foot.
 */

/** Make the sheet in the browser (like the offers and the net sheet) and download it. */
export async function downloadOpenHouseSheetPdf(input: OpenHouseSheetPrint): Promise<void> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
  const text = openHouseSheetText(input);
  const styles = StyleSheet.create({
    page: { paddingTop: 40, paddingHorizontal: 40, paddingBottom: 112, fontFamily: "Helvetica", fontSize: 10, color: INK, backgroundColor: "#FFFFFF" },
    title: { fontFamily: "Times-Roman", fontSize: 26, color: FOREST },
    rule: { width: 48, height: 1, backgroundColor: GOLD, marginTop: 8, marginBottom: 10 },
    address: { fontFamily: "Times-Roman", fontSize: 15, color: FOREST, marginBottom: 2, maxLines: 2, textOverflow: "ellipsis" },
    meta: { fontSize: 10, color: MUTED, marginBottom: 2, maxLines: 1, textOverflow: "ellipsis" },
    table: { marginTop: 18, borderTopWidth: 0.5, borderTopColor: SAND },
    row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: SAND, height: 30 },
    head: { backgroundColor: LINEN, height: 22, alignItems: "center" },
    name: { width: "32%", paddingHorizontal: 6, borderRightWidth: 0.5, borderRightColor: SAND },
    email: { width: "40%", paddingHorizontal: 6, borderRightWidth: 0.5, borderRightColor: SAND },
    phone: { width: "28%", paddingHorizontal: 6 },
    heading: { fontSize: 9, letterSpacing: 1, color: MUTED },
    footer: { position: "absolute", left: 40, right: 40, bottom: 32, borderTopWidth: 0.5, borderTopColor: GOLD, paddingTop: 8 },
    agentLine: { fontSize: 9, color: MUTED, marginBottom: 2, maxLines: 1, textOverflow: "ellipsis" },
  });
  const cells = [styles.name, styles.email, styles.phone];
  const SheetDocument = () => (
    <Document title={`Open house sign-in, ${text.address}`}>
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.title}>{text.title}</Text>
        <View style={styles.rule} />
        <Text style={styles.address}>{text.address}</Text>
        {text.place ? <Text style={styles.meta}>{text.place}</Text> : null}
        <Text style={styles.meta}>{text.date}</Text>
        <View style={styles.table}>
          <View style={[styles.row, styles.head]}>
            {text.columns.map((column, at) => (
              <View key={column} style={cells[at]}>
                <Text style={styles.heading}>{column.toUpperCase()}</Text>
              </View>
            ))}
          </View>
          {Array.from({ length: text.rows }, (_, row) => (
            <View key={row} style={styles.row}>
              {cells.map((cell, at) => (
                <View key={at} style={cell} />
              ))}
            </View>
          ))}
        </View>
        {text.agentLines.length > 0 ? (
          <View style={styles.footer} fixed>
            {text.agentLines.map((line, at) => (
              <Text key={at} style={styles.agentLine}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
      </Page>
    </Document>
  );
  const blob = await pdf(<SheetDocument />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = sheetFileName(text.address, input.date, input.preparedOn);
  link.click();
  // As the flyer does: the browser may still be reading the file just after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
