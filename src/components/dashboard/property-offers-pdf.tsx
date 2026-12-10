"use client";

import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import { offerNamePieces, pdfFileName, preparedAt } from "@/components/dashboard/property-net-sheet-pdf";
import {
  OFFERS_NOT_ADVICE_PRINT,
  OFFER_ROW_HEADINGS,
  offerRows,
  rowsLeftOff,
  type OfferTerms,
} from "../../../convex/lib/offers";

export const OFFERS_PER_PAGE = 4;

export type OffersPrint = {
  address: string;
  sellerName?: string | null;
  /** In the agent's own order: printed in exactly that order. */
  offers: OfferTerms[];
  agent?: FlyerAgent | null;
  preparedOn: Date;
};

/**
 * Everything the seller's copy says. Every term as entered, in the agent's order, the same type and weight in every
 * cell: no ranking, no sorting by price, no emphasis, no figure worked out, no platform name.
 */
export function offersPrintText({ address, sellerName, offers, agent, preparedOn }: OffersPrint) {
  // A term no offer has an entry for is left off (the same rows on every page). In a row some offers filled in, an
  // empty cell says "not entered", as the screen does: a dash could read as "none" or "$0" and flatter a blank offer.
  const leftOff = new Set<string>(rowsLeftOff(offers));
  const pages: { labels: string[]; rows: { heading: string; cells: string[] }[] }[] = [];
  for (let start = 0; start < offers.length; start += OFFERS_PER_PAGE) {
    const group = offers.slice(start, start + OFFERS_PER_PAGE);
    const columns = group.map((offer) => offerRows(offer));
    pages.push({
      labels: group.map((offer) => offer.label),
      rows: OFFER_ROW_HEADINGS.flatMap((heading, row) =>
        leftOff.has(heading)
          ? []
          : [{ heading, cells: columns.map((column) => column[row].value) }],
      ),
    });
  }
  return {
    title: "Offers side by side",
    order: "In the order your agent listed them.",
    address,
    preparedFor: sellerName?.trim() ? `Prepared for ${sellerName.trim()}` : null,
    preparedOn: `Prepared ${preparedAt(preparedOn)}`,
    pages,
    notAdvice: OFFERS_NOT_ADVICE_PRINT,
    agentLines: agentLinesOf(agent),
  };
}

/** Words are never split with a hyphen ("dry-er"): set on these Texts only, never for the whole app. */
export const wholeWords = (word: string) => [word];

const FOREST = "#123f35";
const GOLD = "#a67c2e";
const INK = "#1b2a25";
const MUTED = "#5a655c";
const SAND = "#e6dfcf";
const LINEN = "#f3eee2";

/** Make the seller's copy in the browser (like the net sheet and the QR sheet) and download it. */
export async function downloadOffersPdf(input: OffersPrint): Promise<void> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
  const text = offersPrintText(input);
  const styles = StyleSheet.create({
    // Room at the foot for the fixed footer; the header is fixed in the flow, so it takes its own room on every page.
    page: { paddingTop: 40, paddingHorizontal: 40, paddingBottom: 140, fontFamily: "Helvetica", fontSize: 9, color: INK, backgroundColor: "#FFFFFF" },
    eyebrow: { fontSize: 8, letterSpacing: 2, color: GOLD, marginBottom: 4 },
    title: { fontFamily: "Times-Roman", fontSize: 22, color: FOREST },
    rule: { width: 48, height: 1, backgroundColor: GOLD, marginTop: 8, marginBottom: 10 },
    meta: { fontSize: 9, color: MUTED, marginBottom: 2 },
    names: { marginTop: 14, borderTopWidth: 0.5, borderTopColor: SAND },
    row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: SAND },
    head: { backgroundColor: LINEN },
    heading: { width: 130, paddingVertical: 5, paddingRight: 8, color: MUTED },
    cell: { flexGrow: 1, flexBasis: 0, paddingVertical: 5, paddingRight: 8 },
    footer: { position: "absolute", left: 40, right: 40, bottom: 32, borderTopWidth: 0.5, borderTopColor: GOLD, paddingTop: 8 },
    notAdvice: { fontSize: 9, color: INK, marginBottom: 6 },
    agentLine: { fontSize: 8, color: MUTED, marginBottom: 2 },
  });
  const pad = (count: number) =>
    Array.from({ length: OFFERS_PER_PAGE - count }, (_, at) => (
      <Text key={`pad-${at}`} style={styles.cell}>
        {" "}
      </Text>
    ));
  const OffersDocument = () => (
    <Document title={`Offers, ${text.address}`}>
      {text.pages.map((group, index) => (
        <Page key={index} size="LETTER" orientation="landscape" style={styles.page}>
          {/* Fixed: every page of this group carries the title, the page line and the names of its offers, so a
              row that runs onto another page is never without the offers it belongs to. */}
          <View fixed>
            <Text style={styles.eyebrow}>OFFERS RECEIVED</Text>
            <Text style={styles.title}>{text.title}</Text>
            {/* A chosen order is not a ranking. */}
            <Text style={styles.meta}>{text.order}</Text>
            <View style={styles.rule} />
            <Text style={styles.meta}>{text.address}</Text>
            {text.preparedFor ? <Text style={styles.meta}>{text.preparedFor}</Text> : null}
            <Text
              style={styles.meta}
              render={({ pageNumber, totalPages }) =>
                totalPages > 1 ? `${text.preparedOn} · Page ${pageNumber} of ${totalPages}` : text.preparedOn
              }
            />
            <View style={[styles.names, styles.row, styles.head]}>
              <Text style={styles.heading}> </Text>
              {group.labels.map((label, column) => (
                // A name too wide for its column breaks inside it, never over the next offer's name.
                <Text key={column} style={styles.cell} hyphenationCallback={offerNamePieces}>
                  {label}
                </Text>
              ))}
              {pad(group.labels.length)}
            </View>
          </View>
          {/* Rows may break across pages, so no line of a long note is ever lost or printed over the footer. */}
          {group.rows.map((row) => (
            <View key={row.heading} style={styles.row} minPresenceAhead={24}>
              {/* Fixed inside the row: a row that runs onto the next page keeps its heading there too. */}
              <Text style={styles.heading} fixed hyphenationCallback={wholeWords}>
                {row.heading}
              </Text>
              {row.cells.map((cell, column) => (
                <Text key={column} style={styles.cell} hyphenationCallback={wholeWords}>
                  {cell}
                </Text>
              ))}
              {pad(row.cells.length)}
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
      ))}
    </Document>
  );
  const blob = await pdf(<OffersDocument />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfFileName("offers", text.address, input.preparedOn);
  link.click();
  // As the flyer does: the browser may still be reading the file just after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
