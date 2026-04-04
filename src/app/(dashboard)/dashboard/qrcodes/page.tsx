"use client";

import { useState, useCallback } from "react";
import Image from "next/image";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type QRType = "contact" | "openHouse" | "newConstruction";

const QR_TYPE_LABELS: Record<QRType, string> = {
  contact: "Contact",
  openHouse: "Open House",
  newConstruction: "New Construction",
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
  const createQR = useMutation(api.qrcodes.create);
  const removeQR = useMutation(api.qrcodes.remove);

  const handleCreate = async () => {
    if (!newDestination.trim()) return;
    await createQR({
      type: newType,
      destinationUrl: newDestination.trim(),
    });
    setNewDestination("");
    setShowCreate(false);
  };

  const generatePreview = useCallback(
    async (code: string, qrType: QRType) => {
      if (qrPreview[code]) return;
      if (!org) return;

      // Build scan URL using org's branded domain
      const base =
        org.customDomain && org.customDomainVerified
          ? `https://${org.customDomain}`
          : `https://${org.subdomain}.realplatform.com`;

      let scanUrl: string;
      switch (qrType) {
        case "openHouse":
          scanUrl = `${base}/qr/oh/${code}`;
          break;
        case "newConstruction":
          scanUrl = `${base}/qr/nc/${code}`;
          break;
        default:
          scanUrl = `${base}/qr/${code}`;
      }

      try {
        // Dynamic import to avoid SSR issues
        const QRCode = (await import("qrcode")).default;
        const dataUrl = await QRCode.toDataURL(scanUrl, {
          width: 200,
          margin: 2,
          errorCorrectionLevel: "M",
        });
        setQrPreview((prev) => ({ ...prev, [code]: dataUrl }));
      } catch {
        // QR generation failed silently
      }
    },
    [org, qrPreview]
  );

  const downloadQR = async (code: string, qrType: QRType, format: "png" | "svg") => {
    if (!org) return;

    const base =
      org.customDomain && org.customDomainVerified
        ? `https://${org.customDomain}`
        : `https://${org.subdomain}.realplatform.com`;

    let scanUrl: string;
    switch (qrType) {
      case "openHouse":
        scanUrl = `${base}/qr/oh/${code}`;
        break;
      case "newConstruction":
        scanUrl = `${base}/qr/nc/${code}`;
        break;
      default:
        scanUrl = `${base}/qr/${code}`;
    }

    try {
      const QRCode = (await import("qrcode")).default;

      if (format === "svg") {
        const svg = await QRCode.toString(scanUrl, {
          type: "svg",
          width: 300,
          margin: 2,
        });
        const blob = new Blob([svg], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `qr-${code}.svg`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const dataUrl = await QRCode.toDataURL(scanUrl, {
          width: 600,
          margin: 2,
        });
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `qr-${code}.png`;
        a.click();
      }
    } catch {
      // QR generation failed
    }
  };

  const formatDate = (ts: number) => new Date(ts).toLocaleDateString();

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">QR Codes</h1>
        <Button onClick={() => setShowCreate(true)}>Generate QR Code</Button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="mt-6 rounded-lg border p-4 space-y-4">
          <h2 className="text-lg font-semibold">New QR Code</h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Type</Label>
              <Select value={newType} onValueChange={(v) => v !== null && setNewType(v as QRType)}>
                <SelectTrigger className="mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="contact">Contact</SelectItem>
                  <SelectItem value="openHouse">Open House</SelectItem>
                  <SelectItem value="newConstruction">New Construction</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Destination URL</Label>
              <Input
                type="url"
                value={newDestination}
                onChange={(e) => setNewDestination(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              onClick={handleCreate}
              disabled={!newDestination.trim()}
            >
              Create
            </Button>
            <Button variant="ghost" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Filter */}
      <div className="mt-4">
        <Select value={typeFilter} onValueChange={(v) => v !== null && setTypeFilter(v as QRType | "all")}>
          <SelectTrigger>
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="contact">Contact</SelectItem>
            <SelectItem value="openHouse">Open House</SelectItem>
            <SelectItem value="newConstruction">New Construction</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* QR Code List */}
      <div className="mt-4 space-y-3">
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        {qrCodes?.map((qr: any) => (
          <div
            key={qr._id}
            className="flex items-center gap-4 rounded-lg border p-4"
          >
            {/* QR Preview */}
            <div className="flex-shrink-0">
              {qrPreview[qr.code] ? (
                <Image
                  src={qrPreview[qr.code]}
                  alt={`QR code ${qr.code}`}
                  width={96}
                  height={96}
                  className="h-24 w-24"
                />
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => generatePreview(qr.code, qr.type)}
                  className="flex h-24 w-24 items-center justify-center border-2 border-dashed text-xs text-muted-foreground hover:border-primary hover:text-primary"
                >
                  Show QR
                </Button>
              )}
            </div>

            {/* Details */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Badge
                  className={
                    qr.type === "openHouse"
                      ? "bg-blue-100 text-blue-700"
                      : qr.type === "newConstruction"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-green-100 text-green-700"
                  }
                >
                  {QR_TYPE_LABELS[qr.type as QRType]}
                </Badge>
                <span className="text-sm font-mono text-muted-foreground">
                  {qr.code}
                </span>
              </div>
              <p className="mt-1 truncate text-sm">{qr.destinationUrl}</p>
              <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                <span>{qr.scanCount} scan{qr.scanCount !== 1 ? "s" : ""}</span>
                <span>Created {formatDate(qr.createdAt)}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-1">
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadQR(qr.code, qr.type, "png")}
              >
                PNG
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadQR(qr.code, qr.type, "svg")}
              >
                SVG
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => removeQR({ id: qr._id })}
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
        {qrCodes?.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No QR codes yet. Generate your first one above.
          </p>
        )}
        {qrCodes === undefined && (
          <p className="py-8 text-center text-muted-foreground">Loading...</p>
        )}
      </div>
    </div>
  );
}
