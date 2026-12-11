"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { standingWords } from "@/lib/trial-words";

const PAGE_SIZE = 25;

const STATUSES = {
  all: "Any status",
  active: "Active",
  trialing: "On trial, or trial ended",
  past_due: "Past due",
  canceled: "Canceled",
} as const;
const PLANS = { all: "Any plan", solo: "Solo", team: "Team", brokerage: "Brokerage" } as const;

const STATUS_COLORS: Record<string, string> = {
  active: "bg-success-container text-success",
  trialing: "bg-info-container text-info",
  past_due: "bg-warning-container text-warning",
  canceled: "bg-error-container text-error",
};

/** One of the two choices beside the search, with its name above it. */
function Choice<T extends string>({ name, id, value, words, onChange }: { name: string; id: string; value: T; words: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <div className="space-y-1.5">
      <Label id={id}>{name}</Label>
      <Select value={value} onValueChange={(next) => next !== null && onChange(next as T)}>
        <SelectTrigger aria-labelledby={id}>
          <SelectValue>{words[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {(Object.entries(words) as [T, string][]).map(([key, label]) => (
            <SelectItem key={key} value={key}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function OrganizationsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<keyof typeof STATUSES>("all");
  const [plan, setPlan] = useState<keyof typeof PLANS>("all");
  const [page, setPage] = useState(0);

  const found = useQuery(api.adminApi.orgList, {
    search: search || undefined,
    status: status === "all" ? undefined : status,
    tier: plan === "all" ? undefined : plan,
  });
  const rows = found?.rows ?? [];
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  // The list can get shorter while a later page of it is open.
  const shown = Math.min(page, Math.max(pages - 1, 0));
  const narrowed = search.trim() !== "" || status !== "all" || plan !== "all";

  return (
    <div>
      <h1 className="text-2xl text-primary">Workspaces</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Every workspace on the platform, newest first</p>

      <div className="mt-8 flex flex-wrap items-start gap-4">
        <div className="min-w-[200px] flex-1 space-y-1.5">
          <Label htmlFor="workspace-search">Search</Label>
          <Input
            id="workspace-search"
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            aria-describedby="workspace-search-help"
          />
          <p id="workspace-search-help" className="text-xs text-muted-foreground">By the workspace&apos;s name, subdomain or own web address.</p>
        </div>
        <Choice name="Status" id="workspace-status" value={status} words={STATUSES} onChange={(next) => { setStatus(next); setPage(0); }} />
        <Choice name="Plan" id="workspace-plan" value={plan} words={PLANS} onChange={(next) => { setPlan(next); setPage(0); }} />
      </div>

      {found && !found.complete && (
        <p className="mt-6 max-w-2xl text-sm leading-6 text-muted-foreground">Only the newest 1,000 workspaces are looked through. There are more.</p>
      )}

      <div className="mt-8 overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Name</TableHead>
              <TableHead>Subdomain</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Own web address</TableHead>
              <TableHead>MLS</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(shown * PAGE_SIZE, (shown + 1) * PAGE_SIZE).map((org) => (
              <TableRow key={org._id}>
                <TableCell className="font-medium">
                  <Link href={`/admin/organizations/${org._id}`} className="text-primary underline decoration-gold/60 underline-offset-4">
                    {org.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{org.subdomain}</TableCell>
                <TableCell className="capitalize">{org.tier}</TableCell>
                <TableCell>
                  <Badge className={`rounded-sm ${STATUS_COLORS[org.status] ?? "bg-muted text-muted-foreground"}`}>{standingWords(org)}</Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {org.customDomain ? `${org.customDomain} (${org.customDomainVerified ? "verified" : "not verified"})` : "None"}
                </TableCell>
                <TableCell>{org.mlsConnections?.length ?? 0}</TableCell>
                <TableCell>{new Date(org.createdAt).toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {rows.length === 0 && (
          <p role="status" className="py-12 text-center text-sm text-muted-foreground">
            {found === undefined ? "Loading…" : narrowed ? "No workspace matches." : "There are no workspaces yet."}
          </p>
        )}
      </div>

      {pages > 1 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">{rows.length.toLocaleString()} workspaces</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={shown === 0} aria-describedby="workspace-page" onClick={() => setPage(shown - 1)}>
              Previous
            </Button>
            <span id="workspace-page" className="flex items-center text-sm tabular-nums text-muted-foreground">
              Page {shown + 1} of {pages}
            </span>
            <Button size="sm" variant="outline" disabled={shown >= pages - 1} aria-describedby="workspace-page" onClick={() => setPage(shown + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
