"use client";

import { useState, useMemo } from "react";
import { useQuery } from "convex/react";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const PAGE_SIZE = 25;

export default function OrganizationsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [page, setPage] = useState(0);

  const orgs = useQuery(api.admin.orgList, {
    search: search || undefined,
    status: statusFilter || undefined,
    tier: tierFilter || undefined,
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
      <span
        className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${colors[status] ?? "bg-gray-100 text-gray-800"}`}
      >
        {status}
      </span>
    );
  };

  const tierBadge = (tier: string) => {
    const colors: Record<string, string> = {
      solo: "bg-purple-100 text-purple-800",
      team: "bg-indigo-100 text-indigo-800",
      brokerage: "bg-pink-100 text-pink-800",
    };
    return (
      <span
        className={`inline-block rounded px-2 py-0.5 text-xs font-medium capitalize ${colors[tier] ?? "bg-gray-100 text-gray-800"}`}
      >
        {tier}
      </span>
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold">Organizations</h1>
      <p className="mt-1 text-muted-foreground">
        All tenant organizations on the platform
      </p>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search by name, subdomain, domain..."
          className="flex-1 min-w-[200px] rounded-md border px-3 py-2 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(0);
          }}
          className="rounded-md border px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="trialing">Trialing</option>
          <option value="past_due">Past Due</option>
          <option value="canceled">Canceled</option>
        </select>
        <select
          value={tierFilter}
          onChange={(e) => {
            setTierFilter(e.target.value);
            setPage(0);
          }}
          className="rounded-md border px-3 py-2 text-sm"
        >
          <option value="">All tiers</option>
          <option value="solo">Solo</option>
          <option value="team">Team</option>
          <option value="brokerage">Brokerage</option>
        </select>
      </div>

      {/* Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Subdomain</th>
              <th className="px-3 py-2">Tier</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Custom Domain</th>
              <th className="px-3 py-2">MLS</th>
              <th className="px-3 py-2">Created</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paginated.items.map((org: any) => (
              <tr key={org._id} className="border-b hover:bg-muted/40">
                <td className="px-3 py-2 font-medium">
                  <a
                    href={`/admin/organizations/${org._id}`}
                    className="hover:underline"
                  >
                    {org.name}
                  </a>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {org.subdomain}
                </td>
                <td className="px-3 py-2">{tierBadge(org.tier)}</td>
                <td className="px-3 py-2">{statusBadge(org.status)}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {org.customDomain ?? "—"}
                  {org.customDomain && org.customDomainVerified && (
                    <span className="ml-1 text-green-600" title="Verified">
                      verified
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {org.mlsConnections?.length ?? 0}
                </td>
                <td className="px-3 py-2">{formatDate(org.createdAt)}</td>
                <td className="px-3 py-2">
                  <a
                    href={`/admin/organizations/${org._id}`}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    View
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
