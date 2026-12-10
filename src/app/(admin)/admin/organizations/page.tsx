"use client";

import { useState, useMemo } from "react";
import { useQuery } from "convex/react";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { standingWords } from "@/lib/trial-words";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const PAGE_SIZE = 25;

export default function OrganizationsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const [page, setPage] = useState(0);

  const orgs = useQuery(api.adminApi.orgList, {
    search: search || undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
    tier: tierFilter !== "all" ? tierFilter : undefined,
  });

  const paginated = useMemo(() => {
    if (!orgs) return { items: [], total: 0 };
    const total = orgs.length;
    const items = orgs.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return { items, total };
  }, [orgs, page]);

  const totalPages = Math.ceil(paginated.total / PAGE_SIZE);

  const formatDate = (ts: number) => new Date(ts).toLocaleDateString();

  const statusBadge = (org: { status: string; trialEndsAt?: number }) => {
    const colors: Record<string, string> = {
      active: "bg-success-container text-success",
      trialing: "bg-info-container text-info",
      past_due: "bg-warning-container text-warning",
      canceled: "bg-error-container text-error",
    };
    return (
      <Badge className={`rounded-sm ${colors[org.status] ?? "bg-muted text-muted-foreground"}`}>
        {standingWords(org)}
      </Badge>
    );
  };

  const tierBadge = (tier: string) => {
    const colors: Record<string, string> = {
      solo: "bg-accent text-accent-foreground",
      team: "bg-accent text-accent-foreground",
      brokerage: "bg-accent text-accent-foreground",
    };
    return (
      <Badge className={`rounded-sm capitalize ${colors[tier] ?? "bg-muted text-muted-foreground"}`}>
        {tier}
      </Badge>
    );
  };

  return (
    <div>
      <h1 className="text-2xl text-primary">Organizations</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        All tenant organizations on the platform
      </p>

      {/* Filters */}
      <div className="mt-8 flex flex-wrap gap-3">
        <Input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search by name, subdomain, domain..."
          className="flex-1 min-w-[200px]"
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            if (v === null) return;
            setStatusFilter(v);
            setPage(0);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="trialing">On trial, or trial ended</SelectItem>
            <SelectItem value="past_due">Past Due</SelectItem>
            <SelectItem value="canceled">Canceled</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={tierFilter}
          onValueChange={(v) => {
            if (v === null) return;
            setTierFilter(v);
            setPage(0);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="All tiers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All tiers</SelectItem>
            <SelectItem value="solo">Solo</SelectItem>
            <SelectItem value="team">Team</SelectItem>
            <SelectItem value="brokerage">Brokerage</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="mt-8 overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Name</TableHead>
              <TableHead>Subdomain</TableHead>
              <TableHead>Tier</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Custom Domain</TableHead>
              <TableHead>MLS</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {paginated.items.map((org: any) => (
              <TableRow key={org._id}>
                <TableCell className="font-medium">
                  <a
                    href={`/admin/organizations/${org._id}`}
                    className="hover:underline"
                  >
                    {org.name}
                  </a>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {org.subdomain}
                </TableCell>
                <TableCell>{tierBadge(org.tier)}</TableCell>
                <TableCell>{statusBadge(org)}</TableCell>
                <TableCell className="text-muted-foreground">
                  {org.customDomain ?? "—"}
                  {org.customDomain && org.customDomainVerified && (
                    <Tooltip>
                      <TooltipTrigger>
                        <span className="ml-1.5 text-xs text-success">
                          verified
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Verified</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
                <TableCell>
                  {org.mlsConnections?.length ?? 0}
                </TableCell>
                <TableCell>{formatDate(org.createdAt)}</TableCell>
                <TableCell>
                  <a
                    href={`/admin/organizations/${org._id}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    View
                  </a>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {paginated.items.length === 0 && (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {orgs === undefined ? "Loading..." : "No organizations found."}
          </p>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            {paginated.total} organization{paginated.total !== 1 ? "s" : ""}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span className="flex items-center text-sm tabular-nums text-muted-foreground">
              Page {page + 1} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages - 1}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
