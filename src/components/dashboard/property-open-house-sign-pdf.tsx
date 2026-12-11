"use client";

import { agentLinesOf, type FlyerAgent } from "@/lib/flyer-content";
import { LOOK_FONTS } from "@/lib/look-fonts";
import { SHEET_LIMITS, bounded, drawable } from "@/components/dashboard/property-open-house-pdf";
import { lookOf, readableOnWhite } from "../../../convex/lib/look";
import { visitDateLabel } from "../../../convex/lib/openHouseVisits";

export type OpenHouseSignPrint = {
  address: string;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  /** The open house's day ("YYYY-MM-DD"): the page the code opens takes sign-ins on that day only. */
  date: string;
  /** The sign-in page's own address: in the code, and printed for a phone that cannot scan. */
  url: string;
  agent?: FlyerAgent | null;
};

/** Everything the sign says. Nothing about what signing in agrees to: that is on the page, beside its own boxes. */
export function openHouseSignText({ address, city, state, zip, date, url, agent }: OpenHouseSignPrint) {
  const place = [city?.trim(), [state?.trim(), zip?.trim()].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    title: "Open house",
    address: bounded(drawable(address), SHEET_LIMITS.address),
    place: bounded(drawable(place), SHEET_LIMITS.place),
    date: visitDateLabel(date),
    scan: "Scan to sign in",
    how: "Point your phone's camera at the code, or type this address:",
    url: url.replace(/^https?:\/\//, ""),
    agentLines: agentLinesOf(agent)
      .map((line) => bounded(drawable(line), SHEET_LIMITS.agentLine))
      .filter(Boolean),
  };
}

export function signFileName(address: string, date: string): string {
  const place = address.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "property";
  return `open-house-sign-${place}-${date}.pdf`;
}

/** Make the sign in the browser, one Letter page in the agent's look, and download it. */
export async function downloadOpenHouseSignPdf(input: OpenHouseSignPrint): Promise<void> {
  const [{ default: QRCode }, { Document, Page, Text, View, Image: PdfImage, StyleSheet, pdf }, { pdfFont }, { pictureForPdf }] = await Promise.all([
    import("qrcode"),
    import("@react-pdf/renderer"),
    import("@/components/dashboard/property-flyer-pdf"),
    import("@/lib/design-image"),
  ]);
  const text = openHouseSignText(input);
  const look = lookOf(input.agent);
  const ink = readableOnWhite(look.accentColor);
  const fonts = LOOK_FONTS[look.fontStyle];
  const heading = pdfFont(fonts.heading);
  const body = pdfFont(fonts.body);
  const [logo, code] = await Promise.all([
    pictureForPdf(input.agent?.logoUrl),
    QRCode.toDataURL(input.url, { width: 900, margin: 2, errorCorrectionLevel: "Q" }),
  ]);
  const styles = StyleSheet.create({
    page: { paddingTop: 44, paddingHorizontal: 48, paddingBottom: 112, alignItems: "center", backgroundColor: "#FFFFFF", color: "#1b2a25", fontSize: 12, ...body },
    logo: { width: 180, height: 48, objectFit: "contain", marginBottom: 12 },
    title: { ...heading, fontSize: 44, color: ink, textAlign: "center" },
    rule: { width: 64, height: 2, backgroundColor: look.secondColor, marginTop: 10, marginBottom: 12 },
    address: { ...heading, fontSize: 20, textAlign: "center", maxLines: 2, textOverflow: "ellipsis" },
    line: { fontSize: 13, textAlign: "center", marginTop: 4, maxLines: 1, textOverflow: "ellipsis" },
    // Smaller under a logo, so the longest address and agent block still fit the one page.
    code: { width: logo ? 230 : 290, height: logo ? 230 : 290, marginTop: 16, marginBottom: 8 },
    scan: { ...heading, fontSize: 28, color: ink, textAlign: "center" },
    how: { fontSize: 11, textAlign: "center", marginTop: 8 },
    url: { fontSize: 13, textAlign: "center", marginTop: 3 },
    footer: { position: "absolute", left: 48, right: 48, bottom: 32 },
    agentLine: { fontSize: 10, textAlign: "center", marginBottom: 2, maxLines: 1, textOverflow: "ellipsis" },
  });
  const blob = await pdf(
    <Document title={`Open house sign, ${text.address}`}>
      <Page size="LETTER" style={styles.page} wrap={false}>
        {logo ? <PdfImage src={logo} style={styles.logo} /> : null}
        <Text style={styles.title}>{text.title}</Text>
        <View style={styles.rule} />
        <Text style={styles.address}>{text.address}</Text>
        {text.place ? <Text style={styles.line}>{text.place}</Text> : null}
        <Text style={styles.line}>{text.date}</Text>
        <PdfImage src={code} style={styles.code} />
        <Text style={styles.scan}>{text.scan}</Text>
        <Text style={styles.how}>{text.how}</Text>
        <Text style={styles.url}>{text.url}</Text>
        {text.agentLines.length > 0 ? (
          <View style={styles.footer}>
            {text.agentLines.map((line, at) => (
              <Text key={at} style={styles.agentLine}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
      </Page>
    </Document>,
  ).toBlob();
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = signFileName(text.address, input.date);
  link.click();
  // As the sheet does: the browser may still be reading the file just after the click.
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
