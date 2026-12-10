"use client";

import { PLATFORM_DOMAIN, PLATFORM_NAME } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pictureForPdf } from "@/lib/design-image";
import { LOOK_FONTS } from "@/lib/look-fonts";
import { type Look, lookOf, readableOnWhite } from "../../../convex/lib/look";

interface QRPrintableProps {
  code: string;
  qrType: "contact" | "openHouse" | "newConstruction";
  destinationUrl: string;
  orgName: string;
  orgLogo?: string;
  orgSubdomain: string;
  orgCustomDomain?: string;
  orgCustomDomainVerified?: boolean;
  /** The signed-in agent's look from Personalize. The sheet is plain green when it is not given. */
  look?: Partial<Look> & { logoUrl?: string | null };
}

/**
 * Generate and download a branded QR printable PDF.
 * Uses @react-pdf/renderer loaded dynamically to avoid SSR issues.
 */
export function QRPrintableButton({
  code,
  qrType,
  orgName,
  orgSubdomain,
  orgCustomDomain,
  orgCustomDomainVerified,
  look,
}: QRPrintableProps) {
  const [generating, setGenerating] = useState(false);

  const handleDownload = async () => {
    setGenerating(true);
    try {
      const base =
        orgCustomDomain && orgCustomDomainVerified
          ? `https://${orgCustomDomain}`
          : `https://${orgSubdomain}.${PLATFORM_DOMAIN}`;
      const scanUrl =
        qrType === "openHouse"
          ? `${base}/qr/oh/${code}`
          : qrType === "newConstruction"
            ? `${base}/qr/nc/${code}`
            : `${base}/qr/${code}`;

      const [{ default: QRCode }, { Document, Page, View, Text, Image: PdfImage, StyleSheet, pdf }, { pdfFont }, logo] = await Promise.all([
        import("qrcode"),
        import("@react-pdf/renderer"),
        import("@/components/dashboard/property-flyer-pdf"),
        pictureForPdf(look?.logoUrl),
      ]);
      // The same colours and fonts as the agent's flyers and picture posts.
      const chosen = look ? lookOf(look) : null;
      const ink = chosen ? readableOnWhite(chosen.accentColor) : "#243b35";
      const fonts = LOOK_FONTS[chosen?.fontStyle ?? "clean"];
      const heading = pdfFont(fonts.heading);
      const body = pdfFont(fonts.body);
      const qrDataUrl = await QRCode.toDataURL(scanUrl, {
        width: 400,
        margin: 2,
        errorCorrectionLevel: "H",
      });

      const typeLabel =
        qrType === "openHouse"
          ? "Open House"
          : qrType === "newConstruction"
            ? "New Construction"
            : "Contact";

      const styles = StyleSheet.create({
        page: {
          flexDirection: "column",
          backgroundColor: "#FFFFFF",
          padding: 48,
          alignItems: "center",
          justifyContent: "center",
          ...body,
        },
        logo: { width: 200, height: 80, objectFit: "contain", marginBottom: 20 },
        header: {
          fontSize: 28,
          ...heading,
          color: ink,
          marginBottom: 8,
          textAlign: "center",
        },
        subheader: {
          fontSize: 14,
          color: "#5b6b61",
          marginBottom: 32,
          textAlign: "center",
        },
        qrContainer: {
          padding: 16,
          borderWidth: 2,
          borderColor: chosen ? chosen.secondColor : "#dfe5df",
          borderRadius: 12,
          marginBottom: 24,
        },
        qrImage: {
          width: 280,
          height: 280,
        },
        scanText: {
          fontSize: 22,
          ...heading,
          color: ink,
          marginBottom: 8,
          textAlign: "center",
        },
        typeTag: {
          fontSize: 11,
          color: "#5b6b61",
          backgroundColor: "#edf2ec",
          paddingHorizontal: 12,
          paddingVertical: 4,
          borderRadius: 12,
          marginBottom: 24,
          textTransform: "none",
        },
        orgName: {
          fontSize: 16,
          color: ink,
          ...heading,
          marginTop: 16,
          textAlign: "center",
        },
        url: {
          fontSize: 10,
          color: "#5b6b61",
          marginTop: 4,
          textAlign: "center",
        },
        footer: {
          position: "absolute",
          bottom: 24,
          fontSize: 9,
          color: "#cccccc",
          textAlign: "center",
        },
      });

      const PrintableDoc = () => (
        <Document>
          <Page size="LETTER" style={styles.page}>
            {logo ? <PdfImage src={logo} style={styles.logo} /> : null}
            <Text style={styles.header}>{orgName}</Text>
            <Text style={styles.subheader}>Scan to connect with us</Text>

            <View style={styles.qrContainer}>
              <PdfImage src={qrDataUrl} style={styles.qrImage} />
            </View>

            <Text style={styles.scanText}>Scan This QR Code</Text>
            <Text style={styles.typeTag}>{typeLabel}</Text>

            <Text style={styles.orgName}>{orgName}</Text>
            <Text style={styles.url}>{scanUrl}</Text>

            <Text style={styles.footer}>
              Powered by {PLATFORM_NAME}
            </Text>
          </Page>
        </Document>
      );

      const blob = await pdf(<PrintableDoc />).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `qr-printable-${code}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      logger.error("Failed to generate printable PDF", { error: String(error) });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={handleDownload}
      disabled={generating}
      className="rounded-md gap-1 text-xs text-primary"
    >
      {generating ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
      ) : (
        <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
      )}
      Printable
    </Button>
  );
}
