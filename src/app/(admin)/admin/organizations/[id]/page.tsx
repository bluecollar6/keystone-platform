"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "../../../../../../convex/_generated/api";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { standingWords } from "@/lib/trial-words";

const STATUS_COLORS: Record<string, string> = {
  active: "bg-success-container text-success",
  trialing: "bg-info-container text-info",
  past_due: "bg-warning-container text-warning",
  canceled: "bg-error-container text-error",
};

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 border-b border-border py-3">
      <dt className="w-32 shrink-0 text-sm text-muted-foreground sm:w-40">{label}</dt>
      <dd className="min-w-0 break-words text-sm">{children}</dd>
    </div>
  );
}

function CountCard({ label, count, more = false }: { label: string; count: number; more?: boolean }) {
  return (
    <div className="rounded-xl bg-card p-4 text-center shadow-soft ring-1 ring-foreground/[0.07]">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-display text-3xl tabular-nums text-primary">
        {more && <span className="block font-sans text-xs text-muted-foreground">More than</span>}
        {count.toLocaleString()}
      </dd>
    </div>
  );
}

export default function OrgDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [now] = useState(() => Date.now());
  const org = useQuery(api.adminApi.orgDetail, { orgId: id, now });

  if (!org) {
    return (
      <div>
        <h1 className="text-2xl text-primary">{org === null ? "Workspace not found" : "Workspace"}</h1>
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {org === null ? "There is no workspace at this address. It may have been deleted." : "Loading…"}
        </p>
        <Link href="/admin/organizations" className="mt-4 inline-block text-sm font-medium text-primary underline decoration-gold/60 underline-offset-4">
          Back to workspaces
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link href="/admin/organizations" className="text-sm text-muted-foreground transition-colors hover:text-primary">
          Workspaces
        </Link>
        <span aria-hidden="true" className="text-muted-foreground">/</span>
        <h1 className="text-2xl text-primary">{org.name}</h1>
        <span className={`inline-flex h-5 items-center rounded-sm px-2 text-xs font-medium ${STATUS_COLORS[org.status] ?? "bg-muted text-muted-foreground"}`}>
          {standingWords(org)}
        </span>
      </div>

      <section className="mt-12">
        <h2 className="text-lg">Details</h2>
        <dl className="mt-2 max-w-xl">
          <DetailRow label="Plan"><span className="capitalize">{org.tier}</span></DetailRow>
          <DetailRow label="Status">{standingWords(org)}</DetailRow>
          <DetailRow label="Last day of trial">{org.trialEndsAt ? new Date(org.trialEndsAt).toLocaleDateString() : "None"}</DetailRow>
          <DetailRow label="Created">{new Date(org.createdAt).toLocaleDateString()}</DetailRow>
          <DetailRow label="Subdomain">{org.subdomain}</DetailRow>
          <DetailRow label="Own web address">
            {org.customDomain ? `${org.customDomain} (${org.customDomainVerified ? "verified" : "not verified"})` : "None"}
          </DetailRow>
          <DetailRow label="Clerk organization">{org.clerkOrgId}</DetailRow>
          <DetailRow label="Owner in Clerk">{org.ownerId}</DetailRow>
          <DetailRow label="Stripe customer">{org.stripeCustomerId ?? "None"}</DetailRow>
          <DetailRow label="Stripe subscription">{org.stripeSubscriptionId ?? "None"}</DetailRow>
          <DetailRow label="MLS">{org.mlsConnections?.length ? org.mlsConnections.join(", ") : "None connected"}</DetailRow>
        </dl>
      </section>

      <section className="mt-12">
        <h2 className="text-lg">What is in it</h2>
        <dl className="mt-4 grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-3">
          <CountCard label="Contacts" {...org.contacts} />
          <CountCard label="Houses, archived ones too" {...org.houses} />
          <CountCard label="People" {...org.people} />
        </dl>
      </section>

      <section className="mt-12">
        <h2 className="text-lg">Sent this month</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Since the first of the month in UTC: in Florida, from 7 or 8 pm on the last evening of the month before.
        </p>
        <dl className="mt-4 grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-3">
          <CountCard label="Emails" count={org.sentThisMonth.emails} />
          <CountCard label="Text messages" count={org.sentThisMonth.texts} />
        </dl>
      </section>

      <section className="mt-12">
        <h2 className="text-lg">People</h2>
        {org.users.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No people are listed for this workspace.</p>
        ) : (
          <>
            {org.people.more && <p className="mt-1 text-sm text-muted-foreground">Only the first {org.users.length} are listed.</p>}
            <Table className="mt-4 max-w-xl">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {org.users.map((user) => (
                  <TableRow key={user._id}>
                    <TableCell>{user.name}</TableCell>
                    <TableCell className="text-muted-foreground">{user.email}</TableCell>
                    <TableCell className="capitalize">{user.role}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </section>
    </div>
  );
}
