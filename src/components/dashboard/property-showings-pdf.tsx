"use client";

import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import { pdfFileName, preparedAt } from "@/components/dashboard/property-net-sheet-pdf";
import { sellerUpdate, sellerUpdateText, type ShowingTerms } from "../../../convex/lib/showings";

export type SellerUpdatePrint = {
  address: string;
  /** "YYYY-MM-DD", both ends included. */
  from: string;
  to: string;
  /** Only the showings the agent included. */
  showings: ShowingTerms[];
  /** How many saved showings fall in the dates, included or not: the count says this number. */
  logged: number;
  agent?: FlyerAgent | null;
  preparedOn: Date;
};

/**
 * Everything the seller's copy says: the number of showings and each one's date, the agent's own words for it and
 * the feedback as written; the not-advice line and the agent's contact block. Never the showing agent, brokerage,
 * follow-up ticks, a tally or the platform name.
 */
export function sellerUpdatePrintText({ address, from, to, showings, logged, agent, preparedOn }: SellerUpdatePrint) {
  const update = sellerUpdate(address, from, to, showings, logged);
  const prepared = `Prepared ${preparedAt(preparedOn)}`;
  const agentLines = agentLinesOf(agent);
  return { ...update, address, preparedOn: prepared, agentLines, plain: sellerUpdateText(update, prepared, agentLines) };
}

const FOREST = "#123f35";
const GOLD = "#a67c2e";
const INK = "#1b2a25";
const MUTED = "#5a655c";
const SAND = "#e6dfcf";

/** Words are never split with a hyphen: set on these Texts only, never for the whole app. */
const wholeWords = (word: string) => [word];

/**
 * A run of characters too wide for a line (a pasted link) is cut into pieces that fit, one under another, so none
 * runs off the page. This react-pdf draws a hyphen at every break a hyphenation callback allows, so the pieces are cut
 * here instead: nothing is added but the line ends. A cut comes just after a "-" or "/" when one is in reach, and in
 * the middle of the run only when there is none. Words that fit are left whole. `most` is a safe count of the widest
 * characters on one line at the Text's size.
 */
export function fitLongWords(text: string, most: number): string {
  return text.replace(/\S+/g, (word) => {
    let rest = Array.from(word);
    if (rest.length <= most) return word;
    const pieces: string[] = [];
    while (rest.length > most) {
      let cut = most;
      for (let at = most; at > most / 2; at--) {
        if (rest[at - 1] === "-" || rest[at - 1] === "/") {
          cut = at;
          break;
        }
      }
      pieces.push(rest.slice(0, cut).join(""));
      rest = rest.slice(cut);
    }
    pieces.push(rest.join(""));
    return pieces.join("\n");
  });
}
/** At 11 points the widest Helvetica character is under 11.2 points: 40 fit in the 500-point line. */
const FEEDBACK_MOST = 40;
/** At 20 points the widest Times character is under 20 points: 25 fit. */
const TITLE_MOST = 25;

/** The characters the PDF's built-in fonts can draw beyond Latin-1 (the rest of WinAnsi). */
const WIN_ANSI_EXTRA = new Set(Array.from("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"));

/** Whether the PDF's fonts can draw this one character (WinAnsi: accents, curly quotes, dashes, % and the like). */
export function pdfCanDraw(character: string): boolean {
  if (character === "\n" || character === "\t") return true;
  if (Array.from(character).length !== 1) return false;
  const code = character.codePointAt(0) ?? 0;
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(character);
}

/** Whether some of this text cannot be drawn on the PDF (emoji, Chinese and the like). */
export const hasUndrawable = (text: string) => Array.from(text.normalize("NFC")).some((character) => !pdfCanDraw(character));

/**
 * The text as the PDF can print it: characters its fonts cannot draw are left out, never printed as junk, and the
 * space left where one was is closed up: a doubled space, a space before , . ; : ! ? and one at the start or end of a
 * line. Spacing the agent typed elsewhere is kept. Accents written as two characters are joined first, so they print.
 */
export function pdfPrintable(text: string): string {
  let printed = "";
  let dropped = false;
  const closeUp = () => {
    printed = printed.replace(/ +$/, "");
  };
  for (const character of Array.from(text.normalize("NFC"))) {
    if (!pdfCanDraw(character)) {
      dropped = true;
      continue;
    }
    if (dropped) {
      if (character === " " && (printed === "" || printed.endsWith(" ") || printed.endsWith("\n"))) continue;
      if (/[,.;:!?\n]/.test(character)) closeUp();
    }
    printed += character;
    dropped = false;
  }
  if (dropped) closeUp();
  return printed;
}

/**
 * Make the seller's copy in the browser, as the net sheet and the offers sheet are made, and download it. When the
 * file is ready, `stillCurrent` is asked whether the screen still shows what it was made from; if not, nothing is
 * downloaded and false comes back.
 */
export async function downloadSellerUpdatePdf(input: SellerUpdatePrint, stillCurrent?: () => boolean): Promise<boolean> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
  const written = sellerUpdatePrintText(input);
  // Only what the fonts can draw is printed (the copied text keeps everything).
  const text = {
    ...written,
    title: pdfPrintable(written.title),
    count: pdfPrintable(written.count),
    showings: written.showings.map((showing) => ({
      ...showing,
      words: pdfPrintable(showing.words),
      // Feedback that is all emoji would leave a date with nothing under it.
      feedback: pdfPrintable(showing.feedback).trim() || "No feedback that can be printed.",
    })),
    agentLines: written.agentLines.map(pdfPrintable),
  };
  const styles = StyleSheet.create({
    // Room at the foot for the fixed footer; the header is fixed in the flow, so it takes its own room on every page.
    page: { paddingTop: 48, paddingHorizontal: 56, paddingBottom: 150, fontFamily: "Helvetica", fontSize: 11, color: INK, backgroundColor: "#FFFFFF" },
    eyebrow: { fontSize: 8, letterSpacing: 2, color: GOLD, marginBottom: 6 },
    title: { fontFamily: "Times-Roman", fontSize: 20, color: FOREST },
    rule: { width: 48, height: 1, backgroundColor: GOLD, marginTop: 10, marginBottom: 12 },
    meta: { fontSize: 10, color: MUTED, marginBottom: 2 },
    count: { fontFamily: "Times-Roman", fontSize: 15, color: FOREST, marginTop: 8, marginBottom: 6 },
    showing: { paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: SAND },
    when: { fontSize: 11, color: FOREST, marginBottom: 3 },
    words: { fontSize: 10, color: MUTED, marginBottom: 4 },
    feedback: { fontSize: 11 },
    footer: { position: "absolute", left: 56, right: 56, bottom: 40, borderTopWidth: 0.5, borderTopColor: GOLD, paddingTop: 10 },
    notAdvice: { fontSize: 10, color: INK, marginBottom: 8 },
    agentLine: { fontSize: 9, color: MUTED, marginBottom: 2 },
  });
  const UpdateDocument = () => (
    <Document title={`Showings, ${text.address}`}>
      <Page size="LETTER" style={styles.page}>
        {/* Fixed: every page carries the title, the prepared line and the page line. */}
        <View fixed>
          <Text style={styles.eyebrow}>SELLER UPDATE</Text>
          <Text style={styles.title} hyphenationCallback={wholeWords}>
            {fitLongWords(text.title, TITLE_MOST)}
          </Text>
          <View style={styles.rule} />
          <Text
            style={styles.meta}
            render={({ pageNumber, totalPages }) => (totalPages > 1 ? `${text.preparedOn} · Page ${pageNumber} of ${totalPages}` : text.preparedOn)}
          />
        </View>
        <Text style={styles.count}>{text.count}</Text>
        {/* A long note may break across pages, keeping its date above the rest; nothing is lost or printed over the footer. */}
        {text.showings.map((showing, index) => (
          <View key={index} style={styles.showing} minPresenceAhead={40}>
            <Text style={styles.when} fixed>
              {showing.when}
            </Text>
            {showing.words ? <Text style={styles.words}>{showing.words}</Text> : null}
            <Text style={styles.feedback} hyphenationCallback={wholeWords}>
              {fitLongWords(showing.feedback, FEEDBACK_MOST)}
            </Text>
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
  const blob = await pdf(<UpdateDocument />).toBlob();
  if (stillCurrent && !stillCurrent()) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfFileName("seller-update", text.address, input.preparedOn);
  link.click();
  // As the flyer does: the browser may still be reading the file just after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
