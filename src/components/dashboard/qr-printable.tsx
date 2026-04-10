"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface QRPrintableProps {
  code: string;
  qrType: "contact" | "openHouse" | "newConstruction";
  destinationUrl: string;
  orgName: string;
  orgLogo?: string;
  orgSubdomain: string;
  orgCustomDomain?: string;
  orgCustomDomainVerified?: boolean;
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
}: QRPrintableProps) {
  const [generating, setGenerating] = useState(false);

  const handleDownload = async () => {
    setGenerating(true);
    try {
      const base =
        orgCustomDomain && orgCustomDomainVerified
          ? `https://${orgCustomDomain}`
          : `https://${orgSubdomain}.realplatform.com`;
      const scanUrl =
        qrType === "openHouse"
          ? `${base}/qr/oh/${code}`
          : qrType === "newConstruction"
            ? `${base}/qr/nc/${code}`
            : `${base}/qr/${code}`;

      // Generate QR as data URL
      const QRCode = (await import("qrcode")).default;
      const qrDataUrl = await QRCode.toDataURL(scanUrl, {
        width: 400,
        margin: 2,
        errorCorrectionLevel: "H",
      });

      // Dynamic import to avoid SSR
      const {
        Document,
        Page,
        View,
        Text,
        Image,
        StyleSheet,
        pdf,
      } = await import("@react-pdf/renderer");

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
        },
        header: {
          fontSize: 28,
          fontWeight: 700,
          color: "#1a1a2e",
          marginBottom: 8,
          textAlign: "center",
        },
        subheader: {
          fontSize: 14,
          color: "#666666",
          marginBottom: 32,
          textAlign: "center",
        },
        qrContainer: {
          padding: 16,
          borderWidth: 2,
          borderColor: "#e5e7eb",
          borderRadius: 12,
          marginBottom: 24,
        },
        qrImage: {
          width: 280,
          height: 280,
        },
        scanText: {
          fontSize: 22,
          fontWeight: 700,
          color: "#1a1a2e",
          marginBottom: 8,
          textAlign: "center",
        },
        typeTag: {
          fontSize: 11,
          color: "#888888",
          backgroundColor: "#f3f4f6",
          paddingHorizontal: 12,
          paddingVertical: 4,
          borderRadius: 12,
          marginBottom: 24,
          textTransform: "uppercase",
        },
        orgName: {
          fontSize: 16,
          color: "#1a1a2e",
          fontWeight: 700,
          marginTop: 16,
          textAlign: "center",
        },
        url: {
          fontSize: 10,
          color: "#999999",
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
            <Text style={styles.header}>{orgName}</Text>
            <Text style={styles.subheader}>Scan to connect with us</Text>

            <View style={styles.qrContainer}>
              <Image src={qrDataUrl} style={styles.qrImage} />
            </View>

            <Text style={styles.scanText}>Scan This QR Code</Text>
            <Text style={styles.typeTag}>{typeLabel}</Text>

            <Text style={styles.orgName}>{orgName}</Text>
            <Text style={styles.url}>{scanUrl}</Text>

            <Text style={styles.footer}>
              Powered by RealPlatform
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
      console.error("Failed to generate printable PDF:", error);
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
      className="rounded-full gap-1 text-xs text-secondary-purple"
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
