import { Document, Image as PdfImage, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type { FlyerContent } from "@/lib/flyer-content";

/**
 * The one-page property flyer, US Letter. Loaded only when the agent asks for
 * a flyer, because the PDF library is large.
 */

const INK = "#1c2b28";
const ACCENT = "#17403a";
const MUTED = "#5d6b68";

const styles = StyleSheet.create({
  page: { fontFamily: "Helvetica", color: INK, fontSize: 10.5, backgroundColor: "#ffffff", paddingBottom: 86 },
  hero: { width: "100%", height: 262, objectFit: "cover" },
  heroEmpty: { width: "100%", height: 90, backgroundColor: ACCENT },
  band: { backgroundColor: ACCENT, color: "#ffffff", paddingVertical: 14, paddingHorizontal: 36, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  address: { fontFamily: "Helvetica-Bold", fontSize: 19 },
  cityLine: { fontSize: 11, marginTop: 3 },
  price: { fontFamily: "Helvetica-Bold", fontSize: 24 },
  facts: { paddingHorizontal: 36, paddingTop: 12, fontFamily: "Helvetica-Bold", fontSize: 11.5, color: ACCENT },
  body: { flexDirection: "row", paddingHorizontal: 36, paddingTop: 12, flexGrow: 1 },
  words: { flex: 1, paddingRight: 18 },
  headline: { fontFamily: "Helvetica-Bold", fontSize: 14, marginBottom: 7 },
  description: { lineHeight: 1.15 },
  points: { marginTop: 10 },
  point: { flexDirection: "row", marginBottom: 3 },
  bullet: { width: 10, color: ACCENT, fontFamily: "Helvetica-Bold" },
  side: { width: 178 },
  small: { width: 178, height: 98, objectFit: "cover", marginBottom: 8 },
  footer: { position: "absolute", left: 36, right: 36, bottom: 26, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#c9d3d0" },
  agent: { fontFamily: "Helvetica-Bold", fontSize: 11.5 },
  agentLine: { color: MUTED, marginTop: 2 },
});

function Flyer({ content, photos }: { content: FlyerContent; photos: string[] }) {
  const [hero, ...rest] = photos;
  return (
    <Document title={`${content.address} flyer`}>
      <Page size="LETTER" style={styles.page} wrap={false}>
        {hero ? <PdfImage src={hero} style={styles.hero} /> : <View style={styles.heroEmpty} />}
        <View style={styles.band}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.address}>{content.address}</Text>
            {content.cityLine ? <Text style={styles.cityLine}>{content.cityLine}</Text> : null}
          </View>
          {content.price ? <Text style={styles.price}>{content.price}</Text> : null}
        </View>
        {content.facts.length > 0 ? <Text style={styles.facts}>{content.facts.join("   |   ")}</Text> : null}
        <View style={styles.body}>
          <View style={styles.words}>
            {content.headline ? <Text style={styles.headline}>{content.headline}</Text> : null}
            {content.description ? <Text style={styles.description}>{content.description}</Text> : null}
            {content.points.length > 0 ? (
              <View style={styles.points}>
                {content.points.map((point) => (
                  <View key={point} style={styles.point}>
                    <Text style={styles.bullet}>•</Text>
                    <Text style={{ flex: 1 }}>{point}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
          {rest.length > 0 ? (
            <View style={styles.side}>
              {rest.map((photo) => (
                <PdfImage key={photo.slice(-40)} src={photo} style={styles.small} />
              ))}
            </View>
          ) : null}
        </View>
        {content.agentLines.length > 0 ? (
          <View style={styles.footer}>
            <Text style={styles.agent}>{content.agentLines[0]}</Text>
            {content.agentLines.slice(1).map((line) => (
              <Text key={line} style={styles.agentLine}>{line}</Text>
            ))}
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

/** Draw the flyer. `photos` are JPEG or PNG data addresses, the large one first. */
export async function renderFlyer(content: FlyerContent, photos: string[]): Promise<Blob> {
  return await pdf(<Flyer content={content} photos={photos} />).toBlob();
}
