"use client";

import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import { pdfFileName, preparedAt } from "@/components/dashboard/property-net-sheet-pdf";
import { fitLongWords, pdfPrintable } from "@/components/dashboard/property-showings-pdf";
import { changeWords, formatChangedAt, formatPriceCents } from "../../../convex/lib/priceChange";

/** On every printed page of the price history. */
export const PRICE_HISTORY_NOT_ADVICE =
  "The asking prices your agent recorded for this house, newest first. It is not advice and does not value the house.";

export type PriceHistoryPrint = {
  address: string;
  /** The asking price now, when there is one. */
  priceCents: number | null;
  /** Newest first, as the history gives them. Never who made each change. */
  changes: { fromCents: number; toCents: number; at: number; recordedAfterwards: boolean }[];
  agent?: FlyerAgent | null;
  preparedOn: Date;
};

/**
 * Everything the seller's copy says: the address, the asking price now, each recorded change in the same words as
 * the screen, the not-advice line and the agent's contact block. Never who made a change, and no platform name.
 */
export function priceHistoryPrintText({ address, priceCents, changes, agent, preparedOn }: PriceHistoryPrint) {
  const prepared = `Prepared ${preparedAt(preparedOn)}`;
  // The newest row is not always the price now: never let it read as current.
  const now =
    priceCents !== null
      ? `Asking price now: ${formatPriceCents(priceCents)}`
      : changes.length > 0
        ? "No asking price is set now."
        : null;
  const latest = changes[0];
  const note =
    priceCents !== null && latest && latest.toCents !== priceCents
      ? "This price was set after the newest change below. The date it was set is not on record."
      : null;
  const rows = changes.map((change) => ({
    price: changeWords(change.fromCents, change.toCents),
    when: change.recordedAfterwards ? `Recorded afterwards on ${formatChangedAt(change.at)}` : formatChangedAt(change.at),
  }));
  const agentLines = agentLinesOf(agent);
  const plain = [
    "Price history",
    address,
    prepared,
    ...(now ? ["", now] : []),
    ...(note ? [note] : []),
    "",
    ...rows.map((row) => `${row.price} (${row.when})`),
    "",
    PRICE_HISTORY_NOT_ADVICE,
    ...agentLines,
  ].join("\n");
  return { address, preparedOn: prepared, now, note, rows, notAdvice: PRICE_HISTORY_NOT_ADVICE, agentLines, plain };
}

const FOREST = "#123f35";
const GOLD = "#a67c2e";
const INK = "#1b2a25";
const MUTED = "#5a655c";
const SAND = "#e6dfcf";

/** Words are never split with a hyphen: set on these Texts only. */
const wholeWords = (word: string) => [word];
/** At 20 points the widest Times character is under 20 points: 25 fit. */
const TITLE_MOST = 25;

/**
 * Make the seller's copy in the browser, as the other seller sheets are made, and download it. When the file is
 * ready, `stillCurrent` is asked whether the screen still shows what it was made from; if not, nothing is downloaded
 * and false comes back.
 */
export async function downloadPriceHistoryPdf(input: PriceHistoryPrint, stillCurrent?: () => boolean): Promise<boolean> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
  const written = priceHistoryPrintText(input);
  // Only what the fonts can draw is printed.
  const text = { ...written, address: pdfPrintable(written.address), agentLines: written.agentLines.map(pdfPrintable) };
  const styles = StyleSheet.create({
    // Room at the foot for the fixed footer; the header is fixed in the flow, so it takes its own room on every page.
    page: { paddingTop: 48, paddingHorizontal: 56, paddingBottom: 150, fontFamily: "Helvetica", fontSize: 11, color: INK, backgroundColor: "#FFFFFF" },
    eyebrow: { fontSize: 8, letterSpacing: 2, color: GOLD, marginBottom: 6 },
    title: { fontFamily: "Times-Roman", fontSize: 20, color: FOREST },
    rule: { width: 48, height: 1, backgroundColor: GOLD, marginTop: 10, marginBottom: 12 },
    meta: { fontSize: 10, color: MUTED, marginBottom: 2 },
    now: { fontFamily: "Times-Roman", fontSize: 15, color: FOREST, marginTop: 8, marginBottom: 6 },
    note: { fontSize: 10, color: INK, marginBottom: 6 },
    row: { paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: SAND },
    price: { fontSize: 11, color: FOREST, marginBottom: 3 },
    when: { fontSize: 10, color: MUTED },
    footer: { position: "absolute", left: 56, right: 56, bottom: 40, borderTopWidth: 0.5, borderTopColor: GOLD, paddingTop: 10 },
    notAdvice: { fontSize: 10, color: INK, marginBottom: 8 },
    agentLine: { fontSize: 9, color: MUTED, marginBottom: 2 },
  });
  const HistoryDocument = () => (
    <Document title={`Price history, ${text.address}`}>
      <Page size="LETTER" style={styles.page}>
        {/* Fixed: every page carries the address, the prepared line and the page line. */}
        <View fixed>
          <Text style={styles.eyebrow}>PRICE HISTORY</Text>
          <Text style={styles.title} hyphenationCallback={wholeWords}>
            {fitLongWords(text.address, TITLE_MOST)}
          </Text>
          <View style={styles.rule} />
          <Text
            style={styles.meta}
            render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${text.preparedOn} · Page ${pageNumber} of ${totalPages}` : text.preparedOn)}
          />
        </View>
        {text.now ? <Text style={styles.now}>{text.now}</Text> : null}
        {text.note ? <Text style={styles.note}>{text.note}</Text> : null}
        {text.rows.map((row, index) => (
          <View key={index} style={styles.row} wrap={false}>
            <Text style={styles.price}>{row.price}</Text>
            <Text style={styles.when}>{row.when}</Text>
          </View>
        ))}
        {/* Fixed, so every page carries the not-advice line and the contact block. */}
        <View style={styles.footer} fixed>
          <Text style={styles.notAdvice}>{text.notAdvice}</Text>
          {text.agentLines.map((line, at) => (
            <Text key={at} style={styles.agentLine}>
              {line}
            </Text>
          ))}
        </View>
      </Page>
    </Document>
  );
  const blob = await pdf(<HistoryDocument />).toBlob();
  if (stillCurrent && !stillCurrent()) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfFileName("price-history", text.address, input.preparedOn);
  link.click();
  // As the flyer does: the browser may still be reading the file just after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
