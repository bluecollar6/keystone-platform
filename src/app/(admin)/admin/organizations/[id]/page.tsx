"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { toast } from "sonner";
import { standingWords } from "@/lib/trial-words";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 border-b border-border py-3">
      <span className="w-32 shrink-0 text-sm text-muted-foreground sm:w-40">
        {label}
      </span>
      <span className="min-w-0 break-words text-sm">{value ?? "—"}</span>
    </div>
  );
}

function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const pct = limit > 0 ? Math.min((used / limit) * 100, 100) : 0;
  const color = pct >= 90 ? "bg-error" : pct >= 70 ? "bg-warning" : "bg-success";
  return (
    <div>
      <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>{label}</span>
        <span>
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-1.5 rounded-full ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function OrgDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const org = useQuery(api.adminApi.orgDetail, { orgId: id as Id<"organizations"> });

  if (org === undefined) {
    return (
      <div>
        <h1 className="text-2xl text-primary">Organization Detail</h1>
        <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (org === null) {
    return (
      <div>
        <h1 className="text-2xl text-primary">Organization Not Found</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          The requested organization does not exist.
        </p>
        <Link href="/admin/organizations" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">
          Back to Organizations
        </Link>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    active: "bg-success-container text-success",
    trialing: "bg-info-container text-info",
    past_due: "bg-warning-container text-warning",
    canceled: "bg-error-container text-error",
  };

  const handleImpersonate = () => {
    // Placeholder: store org context in sessionStorage for impersonation
    if (typeof window !== "undefined") {
      sessionStorage.setItem("admin_impersonation_orgId", id);
      sessionStorage.setItem("admin_impersonation_orgName", org.name);
      toast.info(
        `Impersonation mode set for "${org.name}". Full implementation pending — this stores the org ID in session for the dashboard to read.`
      );
    }
  };

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "—";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href="/admin/organizations"
          className="text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          Organizations
        </Link>
        <span className="text-muted-foreground">/</span>
        <h1 className="text-2xl text-primary">{org.name}</h1>
        <span
          className={`inline-flex h-5 items-center rounded-sm px-2 text-xs font-medium ${statusColors[org.status] ?? "bg-muted text-muted-foreground"}`}
        >
          {standingWords(org)}
        </span>
      </div>

      {/* Actions */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={handleImpersonate}>
          Impersonate
        </Button>
      </div>

      {/* Organization Info */}
      <div className="mt-12">
        <h2 className="text-lg">Details</h2>
        <div className="mt-2 max-w-xl">
          <DetailRow label="Name" value={org.name} />
          <DetailRow
            label="Tier"
            value={
              <span className="capitalize font-medium">{org.tier}</span>
            }
          />
          <DetailRow label="Status" value={standingWords(org)} />
          <DetailRow label="Subdomain" value={org.subdomain} />
          <DetailRow
            label="Custom Domain"
            value={
              org.customDomain ? (
                <span>
                  {org.customDomain}
                  {org.customDomainVerified ? (
                    <span className="ml-2 text-success text-xs">Verified</span>
                  ) : (
                    <span className="ml-2 text-xs text-warning">
                      Unverified
                    </span>
                  )}
                </span>
              ) : (
                "—"
              )
            }
          />
          <DetailRow label="Clerk Org ID" value={org.clerkOrgId} />
          <DetailRow label="Owner ID" value={org.ownerId} />
          <DetailRow
            label="Stripe Customer"
            value={org.stripeCustomerId ?? "—"}
          />
          <DetailRow
            label="Stripe Subscription"
            value={org.stripeSubscriptionId ?? "—"}
          />
          <DetailRow
            label="Last day of trial"
            value={formatDate(org.trialEndsAt)}
          />
          <DetailRow label="Created" value={formatDate(org.createdAt)} />
        </div>
      </div>

      {/* Stats */}
      <div className="mt-12">
        <h2 className="text-lg">Stats</h2>
        <div className="mt-4 grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl bg-card p-4 text-center shadow-soft ring-1 ring-foreground/[0.07]">
            <p className="font-display text-3xl tabular-nums text-primary">{org.contactCount}</p>
            <p className="mt-1 text-xs text-muted-foreground">Contacts</p>
          </div>
          <div className="rounded-xl bg-card p-4 text-center shadow-soft ring-1 ring-foreground/[0.07]">
            <p className="font-display text-3xl tabular-nums text-primary">{org.userCount}</p>
            <p className="mt-1 text-xs text-muted-foreground">Users</p>
          </div>
          <div className="rounded-xl bg-card p-4 text-center shadow-soft ring-1 ring-foreground/[0.07]">
            <p className="font-display text-3xl tabular-nums text-primary">{org.listingCount}</p>
            <p className="mt-1 text-xs text-muted-foreground">Listings</p>
          </div>
          <div className="rounded-xl bg-card p-4 text-center shadow-soft ring-1 ring-foreground/[0.07]">
            <p className="font-display text-3xl tabular-nums text-primary">{org.activeListingCount}</p>
            <p className="mt-1 text-xs text-muted-foreground">Active Listings</p>
          </div>
        </div>
      </div>

      {/* Usage */}
      <div className="mt-12 max-w-xl">
        <h2 className="text-lg">Current Period Usage</h2>
        {org.usage ? (
          <div className="mt-4 space-y-4">
            <UsageBar
              label="Emails"
              used={org.usage.emailsSent}
              limit={org.usage.emailsLimit}
            />
            <UsageBar
              label="SMS"
              used={org.usage.smsSent}
              limit={org.usage.smsLimit}
            />
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            No usage data for current billing period.
          </p>
        )}
      </div>

      {/* Team Members */}
      {org.users && org.users.length > 0 && (
        <div className="mt-12">
          <h2 className="text-lg">Team Members</h2>
          <Table className="mt-4 max-w-xl">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {org.users.map((user: any) => (
                <TableRow key={user._id}>
                  <TableCell>{user.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {user.email}
                  </TableCell>
                  <TableCell className="capitalize">{user.role}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* MLS Connections */}
      <div className="mt-12">
        <h2 className="text-lg">MLS Connections</h2>
        {org.mlsConnections && org.mlsConnections.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {org.mlsConnections.map((mls: string) => (
              <li key={mls} className="text-sm">
                {mls}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            No MLS connections configured.
          </p>
        )}
      </div>
    </div>
  );
}
