import { Document, Font, Image as PdfImage, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type { FlyerContent } from "@/lib/flyer-content";
import { LOOK_FONTS, type Face } from "@/lib/look-fonts";
import { inkOn } from "../../../convex/lib/look";

/**
 * The one-page property flyer, US Letter, in the agent's look (colours, font
 * style, logo, headshot) and in the layout they chose. Loaded only when the
 * agent opens the flyer, because the PDF library is large.
 */

const INK = "#1c2b28";
const MUTED = "#5d6b68";
const DARK = "#16211f";
/** The printable width between the side margins. */
const WIDTH = 540;
const GAP = 8;

const registered = new Set<string>();

/** The PDF's name for a font, registering its file the first time it is used. */
export function pdfFont(face: Face): { fontFamily: string; fontWeight?: number } {
  if (!face.file) return { fontFamily: face.pdfBuiltIn ?? "Helvetica" };
  const key = `${face.family}-${face.weight}`;
  if (!registered.has(key)) {
    Font.register({ family: face.family, fonts: [{ src: new URL(face.file, window.location.origin).href, fontWeight: face.weight }] });
    registered.add(key);
  }
  return { fontFamily: face.family, fontWeight: face.weight };
}

// Long addresses and web addresses must not be split with a hyphen.
Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
  page: { color: INK, fontSize: 10.5, backgroundColor: "#ffffff" },
  // A full Letter page whatever is on it: an unbroken page otherwise shrinks to fit a short flyer.
  sheet: { height: 792, paddingBottom: 104 },
  hero: { width: "100%", objectFit: "cover" },
  ribbon: { position: "absolute", top: 22, left: 0, paddingVertical: 7, paddingLeft: 36, paddingRight: 18, fontSize: 13, letterSpacing: 1.5 },
  band: { paddingVertical: 14, paddingHorizontal: 36, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  address: { fontSize: 19 },
  cityLine: { fontSize: 11, marginTop: 3 },
  price: { fontSize: 24 },
  openHouse: { paddingVertical: 7, paddingHorizontal: 36, fontSize: 11.5 },
  facts: { paddingHorizontal: 36, paddingTop: 12, fontSize: 11.5 },
  body: { paddingHorizontal: 36, paddingTop: 12, flexGrow: 1 },
  row: { flexDirection: "row" },
  headline: { fontSize: 14, marginBottom: 7 },
  // The size is stated here because line spacing is otherwise worked out from the wrong size, and lines spread apart.
  description: { fontSize: 10.5, lineHeight: 1.35 },
  points: { marginTop: 10 },
  point: { flexDirection: "row", marginBottom: 3 },
  bullet: { width: 10 },
  side: { width: 178, marginLeft: 18 },
  small: { width: 178, height: 98, objectFit: "cover", marginBottom: GAP },
  grid: { flexDirection: "row", flexWrap: "wrap", marginBottom: 4 },
  footer: { position: "absolute", left: 36, right: 36, bottom: 22, paddingTop: 10, borderTopWidth: 2 },
  footerRow: { flexDirection: "row", alignItems: "center" },
  headshot: { width: 50, height: 50, marginRight: 12 },
  logo: { width: 110, height: 46, objectFit: "contain", objectPosition: "right", marginLeft: 12 },
  qr: { width: 48, height: 48 },
  qrBox: { alignItems: "center", marginLeft: 12 },
  qrCaption: { fontSize: 5.5, color: MUTED, marginTop: 1 },
  agent: { fontSize: 11.5 },
  agentLine: { color: MUTED, marginTop: 2 },
  smallPrint: { color: MUTED, marginTop: 6, fontSize: 7 },
});

/** How tall the large photo is in each layout, in points. */
const HERO_HEIGHT = { classic: 262, gallery: 214, showcase: 392, story: 200 } as const;

export type FlyerPictures = {
  /** JPEG or PNG data addresses, the large photo first. */
  photos: string[];
  logo?: string | null;
  /** Already cut to a circle. */
  headshot?: string | null;
  /** A QR code for `content.qrLink`. */
  qr?: string | null;
};

function Flyer({ content, pictures }: { content: FlyerContent; pictures: FlyerPictures }) {
  const [hero, ...rest] = pictures.photos.slice(0, content.photoCount);
  const { layout } = content;
  const fonts = LOOK_FONTS[content.fontStyle];
  const heading = pdfFont(fonts.heading);
  const body = pdfFont(fonts.body);
  const bold = pdfFont(fonts.bodyBold);
  const accent = content.accentColor;
  const onAccent = inkOn(accent);
  const address = fonts.upperHeadings ? content.address.toUpperCase() : content.address;
  const logo = content.showLogo ? pictures.logo : null;
  const headshot = content.showHeadshot ? pictures.headshot : null;
  const qr = content.qrLink ? pictures.qr : null;
  // The open house banner uses the second colour where there is one, so it stands apart from the address band.
  const bannerColor = content.secondColor !== accent ? content.secondColor : DARK;
  const big = layout === "showcase";
  const scale = content.textScale;
  const size = (points: number) => ({ fontSize: Math.round(points * scale * 10) / 10 });
  // The label over the photo uses the second colour where there is one, so it stands out from the address band.
  const ribbonColor = content.secondColor !== accent ? content.secondColor : accent;
  const twoColumns = layout !== "classic";

  const words = (
    <View style={{ flex: 1 }}>
      {content.headline ? <Text style={[styles.headline, heading, size(big ? 17 : 14)]}>{content.headline}</Text> : null}
      {content.description ? <Text style={[styles.description, size(big ? 11.5 : 10.5)]}>{content.description}</Text> : null}
      {content.points.length > 0 ? (
        <View style={[styles.points, twoColumns ? { flexDirection: "row", flexWrap: "wrap" } : {}]}>
          {content.points.map((point) => (
            <View key={point} style={[styles.point, twoColumns ? { width: "50%", paddingRight: 10 } : {}]}>
              <Text style={[styles.bullet, bold, { color: content.textColor }]}>•</Text>
              <Text style={[{ flex: 1 }, size(10.5)]}>{point}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <Document title={`${content.address} flyer`}>
      <Page size="LETTER" style={[styles.page, body]} wrap={false}>
        <View style={styles.sheet}>
          {hero ? (
            <View>
              <PdfImage src={hero} style={[styles.hero, { height: Math.round(HERO_HEIGHT[layout] * content.photoScale) }]} />
              {content.ribbon ? (
                <Text style={[styles.ribbon, bold, { backgroundColor: ribbonColor, color: inkOn(ribbonColor) }]}>{content.ribbon}</Text>
              ) : null}
            </View>
          ) : (
            <View style={{ width: "100%", height: 90, backgroundColor: accent }} />
          )}
          <View style={[styles.band, { backgroundColor: accent, color: onAccent }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.address, heading]}>{address}</Text>
              {content.cityLine ? <Text style={styles.cityLine}>{content.cityLine}</Text> : null}
            </View>
            {content.price ? <Text style={[styles.price, heading]}>{content.price}</Text> : null}
          </View>
          {content.openHouseLine ? (
            <Text style={[styles.openHouse, bold, { backgroundColor: bannerColor, color: inkOn(bannerColor) }]}>
              OPEN HOUSE   ·   {content.openHouseLine}
            </Text>
          ) : null}
          {content.facts.length > 0 ? (
            <Text style={[styles.facts, bold, size(11.5), { color: content.textColor }]}>{content.facts.join("   |   ")}</Text>
          ) : null}
          <View style={styles.body}>
            {layout === "gallery" && rest.length > 0 ? (
              <View style={styles.grid}>
                {rest.map((photo, index) => (
                  <PdfImage
                    key={`${index}-${photo.slice(-24)}`}
                    src={photo}
                    style={{
                      width: (WIDTH - GAP * 2) / 3,
                      height: 100,
                      objectFit: "cover",
                      marginBottom: GAP,
                      marginRight: index % 3 === 2 ? 0 : GAP,
                    }}
                  />
                ))}
              </View>
            ) : null}
            <View style={styles.row}>
              {words}
              {layout === "classic" && rest.length > 0 ? (
                <View style={styles.side}>
                  {rest.map((photo, index) => (
                    <PdfImage key={`${index}-${photo.slice(-24)}`} src={photo} style={styles.small} />
                  ))}
                </View>
              ) : null}
            </View>
          </View>
          {content.agentLines.length > 0 || content.smallPrint || logo || headshot || qr ? (
            <View style={[styles.footer, { borderTopColor: content.secondColor }]}>
              <View style={styles.footerRow}>
                {headshot ? <PdfImage src={headshot} style={styles.headshot} /> : null}
                <View style={{ flex: 1 }}>
                  {content.agentLines[0] ? <Text style={[styles.agent, bold]}>{content.agentLines[0]}</Text> : null}
                  {content.agentLines.slice(1).map((line) => (
                    <Text key={line} style={styles.agentLine}>{line}</Text>
                  ))}
                </View>
                {qr ? (
                  <View style={styles.qrBox}>
                    <PdfImage src={qr} style={styles.qr} />
                    <Text style={styles.qrCaption}>Scan for the listing</Text>
                  </View>
                ) : null}
                {logo ? <PdfImage src={logo} style={styles.logo} /> : null}
              </View>
              {content.smallPrint ? <Text style={styles.smallPrint}>{content.smallPrint}</Text> : null}
            </View>
          ) : null}
        </View>
      </Page>
    </Document>
  );
}

/** Draw the flyer as a PDF. */
export async function renderFlyer(content: FlyerContent, pictures: FlyerPictures): Promise<Blob> {
  return await pdf(<Flyer content={content} pictures={pictures} />).toBlob();
}
