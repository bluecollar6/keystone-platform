"use client";

import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import {
  NET_SHEET_NOT_ADVICE_PRINT,
  formatCents,
  formatPercent,
  lineAmount,
  netSheetTotals,
  shortfallText,
  type NetSheetLine,
} from "../../../convex/lib/netSheet";
import { OFFER_NETS, type OfferNetWords } from "../../../convex/lib/offerNets";

export type NetSheetPrint = {
  address: string;
  /** The street line alone, for the file name; the address when absent. */
  street?: string;
  /** What this copy is for (an offer, the asking price, a price): under the title, and in the file name. */
  source?: { title: string; also?: string; file: string } | null;
  sellerName?: string | null;
  salePriceCents: number;
  lines: NetSheetLine[];
  agent?: FlyerAgent | null;
  preparedOn: Date;
  /** The lines naming the offers the figures came from (NET_SHEET_FROM_OFFER.pdfPrice / pdfConcessions); none when typed. */
  fromOffer?: string[] | null;
};

/** "December 8, 2026, 1:33:07 PM": the time to the second, so two copies made the same minute can be told apart. */
export function preparedAt(when: Date): string {
  const day = when.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const time = when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(/\s/g, " ");
  return `${day}, ${time}`;
}

/** Letters, digits and hyphens only, for a file name; accents are dropped, not the letters under them. */
const fileWords = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * "net-sheet-7-egret-court-2026-12-08-133307.pdf": the address and the second it was made (local time), so two
 * versions made in the same minute never share a name. `source` (who a net sheet is for) goes after the address.
 */
export function pdfFileName(kind: string, address: string, when: Date, source?: string): string {
  const place = [fileWords(address) || "property", source === undefined ? "" : fileWords(source).slice(0, 40).replace(/-$/, "") || "offer"]
    .filter(Boolean)
    .join("-");
  const two = (value: number) => String(value).padStart(2, "0");
  const stamp = `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}-${two(when.getHours())}${two(when.getMinutes())}${two(when.getSeconds())}`;
  return `${kind}-${place}-${stamp}.pdf`;
}

/**
 * Everything the seller's copy says, in order. Only what the agent typed, the arithmetic on it, the not-advice
 * line and the agent's own contact block: no tax rate, no county custom, no advice, no platform name. Lines with
 * no amount are left off (they are not counted), unless the agent asked for one to print as not yet known.
 */
export function netSheetPrintText({ address, sellerName, salePriceCents, lines, agent, preparedOn, fromOffer, source }: NetSheetPrint) {
  const totals = netSheetTotals(salePriceCents, lines);
  const net = totals.netCents ?? 0;
  return {
    title: "Seller net sheet",
    // Which offer it is for, so two copies for two offers can be told apart at a glance; the details are below.
    source: source?.title.trim() || null,
    sourceAlso: source?.also?.trim() || null,
    fromOffer: (fromOffer ?? []).map((line) => line.trim()).filter(Boolean),
    address,
    preparedFor: sellerName?.trim() ? `Prepared for ${sellerName.trim()}` : null,
    preparedOn: `Prepared ${preparedAt(preparedOn)}`,
    price: { label: "Sale price", amount: formatCents(salePriceCents) },
    // A blank line prints only when the agent asked for it to show as not yet known.
    rows: totals.lines.filter(({ line, cents }) => cents !== null || line.showUnknown).map(({ line, cents }) => ({
      label: line.label,
      detail: [
        line.percentHundredths !== undefined ? `${formatPercent(line.percentHundredths)}% of the price` : "",
        line.credit ? "credit" : "",
      ]
        .filter(Boolean)
        .join(", "),
      amount: cents === null ? "not yet known, not included" : lineAmount(cents, line.credit),
    })),
    net: { label: "Estimated net to the seller", amount: formatCents(net) },
    short: net < 0 ? shortfallText(net, totals.creditsCents) : null,
    notAdvice: NET_SHEET_NOT_ADVICE_PRINT,
    agentLines: agentLinesOf(agent),
  };
}

const FOREST = "#123f35";
const GOLD = "#a67c2e";
const INK = "#1b2a25";
const MUTED = "#5a655c";
const SAND = "#e6dfcf";

/** Make the seller's copy in the browser (like the QR sheet) and download it. The flyer's code is not used. */
export async function downloadNetSheetPdf(input: NetSheetPrint): Promise<void> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
  const text = netSheetPrintText(input);
  // Fonts every PDF reader already has: a serif for headings, a sans for the figures.
  const styles = StyleSheet.create({
    page: { paddingTop: 56, paddingHorizontal: 56, paddingBottom: 150, fontFamily: "Helvetica", fontSize: 11, color: INK, backgroundColor: "#FFFFFF" },
    eyebrow: { fontSize: 8, letterSpacing: 2, color: GOLD, marginBottom: 6 },
    title: { fontFamily: "Times-Roman", fontSize: 26, color: FOREST },
    source: { fontSize: 14, color: INK, marginTop: 6 },
    sourceAlso: { fontSize: 11, color: INK, marginTop: 3 },
    rule: { width: 48, height: 1, backgroundColor: GOLD, marginTop: 10, marginBottom: 14 },
    meta: { fontSize: 10, color: MUTED, marginBottom: 2 },
    table: { marginTop: 22 },
    row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, borderBottomWidth: 0.5, borderBottomColor: SAND },
    label: { flexGrow: 1, flexShrink: 1, paddingRight: 16 },
    detail: { fontSize: 9, color: MUTED, marginTop: 2 },
    amount: { width: 130, textAlign: "right" },
    total: { flexDirection: "row", justifyContent: "space-between", marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: FOREST },
    totalLabel: { fontFamily: "Times-Roman", fontSize: 15, color: FOREST },
    totalAmount: { fontFamily: "Times-Roman", fontSize: 18, color: FOREST },
    note: { fontSize: 9, color: MUTED, marginTop: 6 },
    notAdvice: { fontSize: 10, color: INK, marginBottom: 8 },
    agent: { position: "absolute", left: 56, right: 56, bottom: 40, borderTopWidth: 0.5, borderTopColor: GOLD, paddingTop: 10 },
    agentLine: { fontSize: 9, color: MUTED, marginBottom: 2 },
  });
  const SheetDocument = () => (
    <Document title={[text.title, text.source, text.address].filter(Boolean).join(", ")}>
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.eyebrow}>ESTIMATE</Text>
        <Text style={styles.title}>{text.title}</Text>
        {text.source ? <Text style={styles.source}>{text.source}</Text> : null}
        {text.sourceAlso ? <Text style={styles.sourceAlso}>{text.sourceAlso}</Text> : null}
        <View style={styles.rule} />
        {text.fromOffer.map((line) => (
          <Text key={line} style={styles.meta}>
            {line}
          </Text>
        ))}
        <Text style={styles.meta}>{text.address}</Text>
        {text.preparedFor ? <Text style={styles.meta}>{text.preparedFor}</Text> : null}
        <Text style={styles.meta}>{text.preparedOn}</Text>
        <View style={styles.table}>
          <View style={styles.row}>
            <Text style={styles.label}>{text.price.label}</Text>
            <Text style={styles.amount}>{text.price.amount}</Text>
          </View>
          {text.rows.map((row, index) => (
            <View key={index} style={styles.row} wrap={false}>
              <View style={styles.label}>
                {/* Words are never split with a hyphen: set on this Text only, never for the whole app. */}
                <Text hyphenationCallback={(word) => [word]}>{row.label}</Text>
                {row.detail ? <Text style={styles.detail}>{row.detail}</Text> : null}
              </View>
              <Text style={styles.amount}>{row.amount}</Text>
            </View>
          ))}
          <View style={styles.total} wrap={false}>
            <Text style={styles.totalLabel}>{text.net.label}</Text>
            <Text style={styles.totalAmount}>{text.net.amount}</Text>
          </View>
          {text.short ? <Text style={styles.note}>{text.short}</Text> : null}
        </View>
        {/* Fixed, so every page carries the not-advice line and the contact block. */}
        <View style={styles.agent} fixed>
          <Text style={styles.notAdvice}>{text.notAdvice}</Text>
          {text.agentLines.map((line, index) => (
            <Text key={index} style={styles.agentLine}>{line}</Text>
          ))}
        </View>
      </Page>
    </Document>
  );
  const blob = await pdf(<SheetDocument />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfFileName("net-sheet", input.street?.trim() || text.address, input.preparedOn, input.source?.file);
  link.click();
  // As the flyer does: the browser may still be reading the file just after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export type OfferNetsPrint = {
  address: string;
  sellerName?: string | null;
  agent?: FlyerAgent | null;
  preparedOn: Date;
  /** The block's own words (lib/offerNets offerNetsWords), so the PDF says what the screen says. */
  words: { notes: string[]; columns: OfferNetWords[] };
};

/** Offers per page of the nets PDF: four side by side fit a landscape page; more go on the next. */
export const OFFER_NETS_PER_PAGE = 4;

/**
 * Where a word of an offer's name may break in its column (four to a landscape page: about 120 points of 10-point
 * Helvetica). A word that fits is never split; one that cannot fit breaks every 12 letters, so it wraps under itself
 * instead of running over the next offer's name.
 */
export function offerNamePieces(word: string): string[] {
  const letters = [...word];
  const width = letters.reduce((sum, letter) => sum + (/[A-Zmw@%&]/.test(letter) ? 7.8 : 5.6), 0);
  if (width <= 120) return [word];
  return Array.from({ length: Math.ceil(letters.length / 12) }, (_, at) => letters.slice(at * 12, (at + 1) * 12).join(""));
}

/** Everything the nets PDF says, in order, with the offers in groups of four (one group a page). */
export function offerNetsPrintText({ address, sellerName, agent, preparedOn, words }: OfferNetsPrint) {
  const groups: OfferNetWords[][] = [];
  for (let at = 0; at < words.columns.length; at += OFFER_NETS_PER_PAGE) groups.push(words.columns.slice(at, at + OFFER_NETS_PER_PAGE));
  return {
    title: OFFER_NETS.pdfTitle,
    heading: OFFER_NETS.title,
    address,
    preparedFor: sellerName?.trim() ? `Prepared for ${sellerName.trim()}` : null,
    preparedOn: `Prepared ${preparedAt(preparedOn)}`,
    notes: words.notes,
    rows: [...OFFER_NETS.rows],
    groups,
    notAdvice: NET_SHEET_NOT_ADVICE_PRINT,
    agentLines: agentLinesOf(agent),
  };
}

/** Make the nets PDF in the browser and download it: a landscape page per four offers, the notes on the first. */
export async function downloadOfferNetsPdf(input: OfferNetsPrint): Promise<void> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
  const text = offerNetsPrintText(input);
  const styles = StyleSheet.create({
    page: { paddingTop: 48, paddingHorizontal: 48, paddingBottom: 130, fontFamily: "Helvetica", fontSize: 10, color: INK, backgroundColor: "#FFFFFF" },
    eyebrow: { fontSize: 8, letterSpacing: 2, color: GOLD, marginBottom: 6 },
    title: { fontFamily: "Times-Roman", fontSize: 24, color: FOREST },
    rule: { width: 48, height: 1, backgroundColor: GOLD, marginTop: 10, marginBottom: 12 },
    meta: { fontSize: 10, color: MUTED, marginBottom: 2 },
    note: { fontSize: 9.5, color: INK, marginTop: 6 },
    table: { marginTop: 18 },
    row: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: SAND },
    head: { flexDirection: "row", paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: FOREST },
    rowLabel: { width: 170, paddingRight: 12, color: MUTED },
    cell: { flexGrow: 1, flexBasis: 0, paddingRight: 8, textAlign: "right" },
    headCell: { flexGrow: 1, flexBasis: 0, paddingRight: 8, textAlign: "right", color: FOREST },
    asOf: { fontSize: 8, color: MUTED, marginTop: 2 },
    netRow: { flexDirection: "row", paddingVertical: 8, borderTopWidth: 1, borderTopColor: FOREST },
    netCell: { flexGrow: 1, flexBasis: 0, paddingRight: 8, textAlign: "right", fontFamily: "Times-Roman", fontSize: 13, color: FOREST },
    columnNote: { flexGrow: 1, flexBasis: 0, paddingRight: 8, fontSize: 8, color: MUTED, textAlign: "right" },
    notAdvice: { fontSize: 10, color: INK, marginBottom: 8 },
    agent: { position: "absolute", left: 48, right: 48, bottom: 36, borderTopWidth: 0.5, borderTopColor: GOLD, paddingTop: 10 },
    agentLine: { fontSize: 9, color: MUTED, marginBottom: 2 },
  });
  const last = text.rows.length - 1;
  const NetsDocument = () => (
    <Document title={`${text.title}, ${text.address}`}>
      {text.groups.map((group, page) => (
        <Page key={page} size="LETTER" orientation="landscape" style={styles.page}>
          <Text style={styles.eyebrow}>ESTIMATE</Text>
          <Text style={styles.title}>{text.heading}</Text>
          <View style={styles.rule} />
          <Text style={styles.meta}>{text.address}</Text>
          {text.preparedFor ? <Text style={styles.meta}>{text.preparedFor}</Text> : null}
          <Text style={styles.meta}>{text.preparedOn}</Text>
          {/* Said once, on the first page: the same costs for every column, and what is not counted. */}
          {page === 0
            ? text.notes.map((note) => (
                <Text key={note} style={styles.note}>
                  {note}
                </Text>
              ))
            : null}
          <View style={styles.table}>
            <View style={styles.head}>
              <Text style={styles.rowLabel}> </Text>
              {group.map((column) => (
                <View key={column.offerId} style={styles.headCell}>
                  <Text hyphenationCallback={offerNamePieces}>{column.label}</Text>
                  <Text style={styles.asOf}>{column.asOf}</Text>
                </View>
              ))}
            </View>
            {text.rows.map((heading, row) => (
              <View key={heading} style={row === last ? styles.netRow : styles.row} wrap={false}>
                <Text style={styles.rowLabel}>{heading}</Text>
                {group.map((column) => (
                  <Text key={column.offerId} style={row === last ? styles.netCell : styles.cell}>
                    {column.cells[row]}
                  </Text>
                ))}
              </View>
            ))}
            {group.some((column) => column.note) ? (
              <View style={styles.row} wrap={false}>
                <Text style={styles.rowLabel}> </Text>
                {group.map((column) => (
                  <Text key={column.offerId} style={styles.columnNote}>
                    {column.note ?? ""}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
          <View style={styles.agent} fixed>
            <Text style={styles.notAdvice}>{text.notAdvice}</Text>
            {text.agentLines.map((line, index) => (
              <Text key={index} style={styles.agentLine}>{line}</Text>
            ))}
          </View>
        </Page>
      ))}
    </Document>
  );
  const blob = await pdf(<NetsDocument />).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfFileName(OFFER_NETS.pdfFileKind, text.address, input.preparedOn);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
