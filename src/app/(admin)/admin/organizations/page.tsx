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

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = {
      active: "bg-green-100 text-green-800",
      trialing: "bg-blue-100 text-blue-800",
      past_due: "bg-yellow-100 text-yellow-800",
      canceled: "bg-red-100 text-red-800",
    };
    return (
      <Badge className={`rounded ${colors[status] ?? "bg-gray-100 text-gray-800"}`}>
        {status}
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
      <Badge className={`rounded capitalize ${colors[tier] ?? "bg-gray-100 text-gray-800"}`}>
        {tier}
      </Badge>
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold">Organizations</h1>
      <p className="mt-1 text-muted-foreground">
        All tenant organizations on the platform
      </p>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap gap-2">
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
            <SelectItem value="trialing">Trialing</SelectItem>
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
      <div className="mt-4 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader>
            <TableRow className="border-b text-left">
              <TableHead className="px-3 py-2">Name</TableHead>
              <TableHead className="px-3 py-2">Subdomain</TableHead>
              <TableHead className="px-3 py-2">Tier</TableHead>
              <TableHead className="px-3 py-2">Status</TableHead>
              <TableHead className="px-3 py-2">Custom Domain</TableHead>
              <TableHead className="px-3 py-2">MLS</TableHead>
              <TableHead className="px-3 py-2">Created</TableHead>
              <TableHead className="px-3 py-2">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {paginated.items.map((org: any) => (
              <TableRow key={org._id} className="border-b hover:bg-muted/40">
                <TableCell className="px-3 py-2 font-medium">
                  <a
                    href={`/admin/organizations/${org._id}`}
                    className="hover:underline"
                  >
                    {org.name}
                  </a>
                </TableCell>
                <TableCell className="px-3 py-2 text-muted-foreground">
                  {org.subdomain}
                </TableCell>
                <TableCell className="px-3 py-2">{tierBadge(org.tier)}</TableCell>
                <TableCell className="px-3 py-2">{statusBadge(org.status)}</TableCell>
                <TableCell className="px-3 py-2 text-muted-foreground">
                  {org.customDomain ?? "—"}
                  {org.customDomain && org.customDomainVerified && (
                    <Tooltip>
                      <TooltipTrigger>
                        <span className="ml-1 text-success">
                          verified
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Verified</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
                <TableCell className="px-3 py-2">
                  {org.mlsConnections?.length ?? 0}
                </TableCell>
                <TableCell className="px-3 py-2">{formatDate(org.createdAt)}</TableCell>
                <TableCell className="px-3 py-2">
                  <a
                    href={`/admin/organizations/${org._id}`}
                    className="text-sm text-info hover:underline"
                  >
                    View
                  </a>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {paginated.items.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            {orgs === undefined ? "Loading..." : "No organizations found."}
          </p>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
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
            <span className="flex items-center text-sm">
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
