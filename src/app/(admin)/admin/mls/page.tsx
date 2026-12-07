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
        <span className="inline-flex h-5 items-center rounded-sm px-2 text-xs font-medium bg-muted text-muted-foreground">
          No data
        </span>
      );
    }
    const hoursSince = (now - lastSyncedAt) / (1000 * 60 * 60);
    if (hoursSince < 4) {
      return (
        <span className="inline-flex h-5 items-center rounded-sm px-2 text-xs font-medium bg-success-container text-success">
          Healthy
        </span>
      );
    }
    if (hoursSince < 24) {
      return (
        <span className="inline-flex h-5 items-center rounded-sm px-2 text-xs font-medium bg-warning-container text-warning">
          Stale
        </span>
      );
    }
    return (
      <span className="inline-flex h-5 items-center rounded-sm px-2 text-xs font-medium bg-error-container text-error">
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
        <h1 className="text-2xl text-primary">MLS Connections</h1>
        <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">MLS Connections</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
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
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
          <p className="text-sm text-muted-foreground">Total Connections</p>
          <p className="mt-2 font-display text-3xl tabular-nums text-primary">{connections.length}</p>
        </div>
        <div className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
          <p className="text-sm text-muted-foreground">Total Listings</p>
          <p className="mt-2 font-display text-3xl tabular-nums text-primary">
            {connections
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .reduce((sum: number, c: any) => sum + c.listingCount, 0)
              .toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
          <p className="text-sm text-muted-foreground">Stale/Outdated</p>
          <p className="mt-2 font-display text-3xl tabular-nums text-primary">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {connections.filter((c: any) => {
              if (!c.lastSyncedAt) return true;
              return (now - c.lastSyncedAt) / (1000 * 60 * 60) > 4;
            }).length}
          </p>
        </div>
      </div>

      {/* Connections Table */}
      <div className="mt-8 overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Organization</TableHead>
              <TableHead>Tier</TableHead>
              <TableHead>MLS Board(s)</TableHead>
              <TableHead>Listings</TableHead>
              <TableHead>Last Sync</TableHead>
              <TableHead>Sync Status</TableHead>
              <TableHead>Org Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {connections.map((conn: any) => (
              <TableRow key={conn.orgId}>
                <TableCell className="font-medium">
                  <a
                    href={`/admin/organizations/${conn.orgId}`}
                    className="hover:underline"
                  >
                    {conn.orgName}
                  </a>
                </TableCell>
                <TableCell className="capitalize">{conn.tier}</TableCell>
                <TableCell>
                  {conn.mlsConnections.join(", ")}
                </TableCell>
                <TableCell>
                  {conn.listingCount.toLocaleString()}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <span title={formatDate(conn.lastSyncedAt)}>
                    {timeSince(conn.lastSyncedAt)}
                  </span>
                </TableCell>
                <TableCell>
                  {syncStatusBadge(conn.lastSyncedAt)}
                </TableCell>
                <TableCell className="capitalize">{conn.status}</TableCell>
                <TableCell>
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
          <p className="py-12 text-center text-sm text-muted-foreground">
            No MLS connections found across organizations.
          </p>
        )}
      </div>
    </div>
  );
}
