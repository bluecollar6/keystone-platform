"use client";

import { useState, useCallback } from "react";
import Image from "next/image";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  QrCode,
  Download,
  Trash2,
  Eye,
} from "lucide-react";
import { QRPrintableButton } from "@/components/dashboard/qr-printable";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type QRType = "contact" | "openHouse" | "newConstruction";

const QR_TYPE_LABELS: Record<QRType, string> = {
  contact: "Contact",
  openHouse: "Open House",
  newConstruction: "New Construction",
};

const QR_TYPE_STYLES: Record<QRType, string> = {
  contact: "bg-success-container text-success",
  openHouse: "bg-info-container text-info",
  newConstruction: "bg-warning-container text-warning",
};

export default function QRCodesPage() {
  const [typeFilter, setTypeFilter] = useState<QRType | "all">("all");
  const [showCreate, setShowCreate] = useState(false);
  const [newType, setNewType] = useState<QRType>("contact");
  const [newDestination, setNewDestination] = useState("");
  const [qrPreview, setQrPreview] = useState<Record<string, string>>({});

  const qrCodes = useAuthedQuery(api.qrcodes.list, {
    type: typeFilter !== "all" ? typeFilter : undefined,
  });
  const org = useAuthedQuery(api.organizations.getCurrent);
  const style = useAuthedQuery(api.personalize.get, {});
  const createQR = useMutation(api.qrcodes.create);
  const removeQR = useMutation(api.qrcodes.remove);

  const handleCreate = async () => {
    if (!newDestination.trim()) return;
    await createQR({ type: newType, destinationUrl: newDestination.trim() });
    setNewDestination(""); setShowCreate(false);
  };

  const generatePreview = useCallback(
    async (code: string, qrType: QRType) => {
      if (qrPreview[code]) return;
      if (!org) return;
      const base = org.customDomain && org.customDomainVerified ? `https://${org.customDomain}` : `https://${org.subdomain}.realplatform.com`;
      const scanUrl = qrType === "openHouse" ? `${base}/qr/oh/${code}` : qrType === "newConstruction" ? `${base}/qr/nc/${code}` : `${base}/qr/${code}`;
      try {
        const QRCode = (await import("qrcode")).default;
        const dataUrl = await QRCode.toDataURL(scanUrl, { width: 200, margin: 2, errorCorrectionLevel: "M" });
        setQrPreview((prev) => ({ ...prev, [code]: dataUrl }));
      } catch { /* QR generation failed silently */ }
    },
    [org, qrPreview]
  );

  const downloadQR = async (code: string, qrType: QRType, format: "png" | "svg") => {
    if (!org) return;
    const base = org.customDomain && org.customDomainVerified ? `https://${org.customDomain}` : `https://${org.subdomain}.realplatform.com`;
    const scanUrl = qrType === "openHouse" ? `${base}/qr/oh/${code}` : qrType === "newConstruction" ? `${base}/qr/nc/${code}` : `${base}/qr/${code}`;
    try {
      const QRCode = (await import("qrcode")).default;
      if (format === "svg") {
        const svg = await QRCode.toString(scanUrl, { type: "svg", width: 300, margin: 2 });
        const blob = new Blob([svg], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = `qr-${code}.svg`; a.click(); URL.revokeObjectURL(url);
      } else {
        const dataUrl = await QRCode.toDataURL(scanUrl, { width: 600, margin: 2 });
        const a = document.createElement("a"); a.href = dataUrl; a.download = `qr-${code}.png`; a.click();
      }
    } catch { /* QR generation failed */ }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold  text-primary">QR Codes</h1>
          <p className="mt-1 text-on-surface-variant">Generate trackable QR codes for signs, flyers, and open houses.</p>
        </div>
        <Button onClick={() => setShowCreate(true)} className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm gap-2">
          <Plus className="h-4 w-4" strokeWidth={2} /> Generate QR Code
        </Button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="rounded-xl border border-border bg-surface-container-lowest p-6 shadow-none space-y-4">
          <p className="text-xs font-medium text-on-surface-variant">New QR Code</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Type</Label>
              <Select value={newType} onValueChange={(v) => v !== null && setNewType(v as QRType)}>
                <SelectTrigger className="rounded-xl border-outline-variant/30"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="contact">Contact</SelectItem>
                  <SelectItem value="openHouse">Open House</SelectItem>
                  <SelectItem value="newConstruction">New Construction</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Destination URL</Label>
              <Input type="url" value={newDestination} onChange={(e) => setNewDestination(e.target.value)} placeholder="https://..." className="rounded-xl border-outline-variant/30" />
            </div>
          </div>
          <div className="flex gap-3">
            <Button onClick={handleCreate} disabled={!newDestination.trim()} className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm">Create</Button>
            <Button variant="ghost" onClick={() => setShowCreate(false)} className="rounded-md px-6 py-3">Cancel</Button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-xl bg-surface-container-low p-6">
        <div className="flex flex-wrap gap-2">
          {(["all", "contact", "openHouse", "newConstruction"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTypeFilter(t)}
              className={`rounded-md px-6 py-2 text-xs font-semibold  tracking-normal transition-colors ${typeFilter === t ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}>
              {t === "all" ? "All Types" : QR_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>

      {/* QR Code Grid */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {qrCodes?.map((qr: any) => (
          <div key={qr._id} className="rounded-xl bg-surface-container-lowest p-6 shadow-none space-y-4">
            {/* QR Preview */}
            <div className="flex justify-center">
              {qrPreview[qr.code] ? (
                <Image src={qrPreview[qr.code]} alt={`QR code ${qr.code}`} width={160} height={160} className="rounded-lg" />
              ) : (
                <button type="button" onClick={() => generatePreview(qr.code, qr.type)}
                  className="flex h-40 w-40 items-center justify-center rounded-xl border-2 border-dashed border-outline-variant/30 text-on-surface-variant transition-colors hover:border-primary hover:text-primary">
                  <div className="text-center">
                    <Eye className="mx-auto h-6 w-6 mb-1" strokeWidth={1.5} />
                    <span className="text-xs">Show QR</span>
                  </div>
                </button>
              )}
            </div>

            {/* Details */}
            <div className="text-center">
              <span className={`inline-block rounded-md px-3 py-1 text-[10px] font-semibold  tracking-normal ${QR_TYPE_STYLES[qr.type as QRType] ?? ""}`}>
                {QR_TYPE_LABELS[qr.type as QRType]}
              </span>
              <p className="mt-2 font-mono text-xs text-on-surface-variant">{qr.code}</p>
              <p className="mt-1 text-sm truncate text-on-surface-variant">{qr.destinationUrl}</p>
            </div>

            {/* Stats */}
            <div className="flex items-center justify-center gap-4 text-sm">
              <span className="font-sans tabular-nums text-2xl font-semibold text-primary">{qr.scanCount}</span>
              <span className="text-xs font-medium text-on-surface-variant">scans</span>
            </div>

            {/* Actions */}
            <div className="flex justify-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => downloadQR(qr.code, qr.type, "png")} className="rounded-md gap-1 text-xs text-primary">
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} /> PNG
              </Button>
              <Button size="sm" variant="ghost" onClick={() => downloadQR(qr.code, qr.type, "svg")} className="rounded-md gap-1 text-xs text-primary">
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} /> SVG
              </Button>
              {org && (
                <QRPrintableButton
                  code={qr.code}
                  qrType={qr.type}
                  destinationUrl={qr.destinationUrl}
                  orgName={org.name}
                  orgLogo={org.logoUrl}
                  orgSubdomain={org.subdomain}
                  orgCustomDomain={org.customDomain}
                  orgCustomDomainVerified={org.customDomainVerified}
                  look={style ?? undefined}
                />
              )}
              <Button size="sm" variant="ghost" onClick={() => removeQR({ id: qr._id })} className="rounded-md p-2 text-error/60 hover:text-error">
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        ))}
      </div>

      {qrCodes?.length === 0 && (
        <div className="flex flex-col items-center py-20 text-center">
          <QrCode className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
          <h3 className="font-sans text-2xl font-semibold text-primary">No QR Codes Yet</h3>
          <p className="mt-2 text-on-surface-variant">Generate your first QR code for tracking.</p>
        </div>
      )}
      {qrCodes === undefined && <p className="py-12 text-center text-on-surface-variant">Loading...</p>}
    </div>
  );
}
