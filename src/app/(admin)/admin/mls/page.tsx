"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export default function MlsConnectionsPage() {
  const connections = useQuery(api.adminApi.mlsConnections);
  const [retriggeringAll, setRetriggeringAll] = useState(false);
  const [now] = useState(() => Date.now());

  const formatDate = (ts: number | null) =>
    ts ? new Date(ts).toLocaleString() : "Never";

  const timeSince = (ts: number | null) => {
    if (!ts) return "Never synced";
    const diffMs = now - ts;
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 24) {
      const days = Math.floor(hours / 24);
      return `${days}d ago`;
    }
    if (hours > 0) return `${hours}h ${minutes}m ago`;
    return `${minutes}m ago`;
  };

  const syncStatusBadge = (lastSyncedAt: number | null) => {
    if (!lastSyncedAt) {
      return (
        <span className="inline-block rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">
          No data
        </span>
      );
    }
    const hoursSince = (now - lastSyncedAt) / (1000 * 60 * 60);
    if (hoursSince < 4) {
      return (
        <span className="inline-block rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
          Healthy
        </span>
      );
    }
    if (hoursSince < 24) {
      return (
        <span className="inline-block rounded bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">
          Stale
        </span>
      );
    }
    return (
      <span className="inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
        Outdated
      </span>
    );
  };

  const handleRetryAll = () => {
    setRetriggeringAll(true);
    // TODO: Wire up to an internal action that re-triggers MLS sync for all orgs
    setTimeout(() => {
      setRetriggeringAll(false);
      toast.info("Bulk re-sync triggered. This is a placeholder — wire up to the MLS sync action.");
    }, 1000);
  };

  if (connections === undefined) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">MLS Connections</h1>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">MLS Connections</h1>
          <p className="mt-1 text-muted-foreground">
            All MLS connections across organizations
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRetryAll}
          disabled={retriggeringAll}
        >
          {retriggeringAll ? "Triggering..." : "Retry Failed Syncs"}
        </Button>
      </div>

      {/* Summary */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Total Connections</p>
          <p className="mt-1 text-2xl font-semibold">{connections.length}</p>
        </div>
        <div className="rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Total Listings</p>
          <p className="mt-1 text-2xl font-semibold">
            {connections
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .reduce((sum: number, c: any) => sum + c.listingCount, 0)
              .toLocaleString()}
          </p>
        </div>
        <div className="rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Stale/Outdated</p>
          <p className="mt-1 text-2xl font-semibold">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {connections.filter((c: any) => {
              if (!c.lastSyncedAt) return true;
              return (now - c.lastSyncedAt) / (1000 * 60 * 60) > 4;
            }).length}
          </p>
        </div>
      </div>

      {/* Connections Table */}
      <div className="mt-4 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader>
            <TableRow className="border-b text-left">
              <TableHead className="px-3 py-2">Organization</TableHead>
              <TableHead className="px-3 py-2">Tier</TableHead>
              <TableHead className="px-3 py-2">MLS Board(s)</TableHead>
              <TableHead className="px-3 py-2">Listings</TableHead>
              <TableHead className="px-3 py-2">Last Sync</TableHead>
              <TableHead className="px-3 py-2">Sync Status</TableHead>
              <TableHead className="px-3 py-2">Org Status</TableHead>
              <TableHead className="px-3 py-2">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {connections.map((conn: any) => (
              <TableRow key={conn.orgId} className="border-b hover:bg-muted/40">
                <TableCell className="px-3 py-2 font-medium">
                  <a
                    href={`/admin/organizations/${conn.orgId}`}
                    className="hover:underline"
                  >
                    {conn.orgName}
                  </a>
                </TableCell>
                <TableCell className="px-3 py-2 capitalize">{conn.tier}</TableCell>
                <TableCell className="px-3 py-2">
                  {conn.mlsConnections.join(", ")}
                </TableCell>
                <TableCell className="px-3 py-2">
                  {conn.listingCount.toLocaleString()}
                </TableCell>
                <TableCell className="px-3 py-2 text-muted-foreground">
                  <span title={formatDate(conn.lastSyncedAt)}>
                    {timeSince(conn.lastSyncedAt)}
                  </span>
                </TableCell>
                <TableCell className="px-3 py-2">
                  {syncStatusBadge(conn.lastSyncedAt)}
                </TableCell>
                <TableCell className="px-3 py-2 capitalize">{conn.status}</TableCell>
                <TableCell className="px-3 py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      // TODO: Wire up per-org re-sync action
                      toast.info(
                        `Re-sync triggered for ${conn.orgName}. Placeholder — wire up to MLS sync action.`
                      );
                    }}
                  >
                    Re-sync
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {connections.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            No MLS connections found across organizations.
          </p>
        )}
      </div>
    </div>
  );
}
