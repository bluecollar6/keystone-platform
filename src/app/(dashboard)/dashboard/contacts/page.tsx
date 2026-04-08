"use client";

import { Suspense, useState, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { ContactForm } from "@/components/dashboard/contact-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import {
  Search,
  UserPlus,
  Upload,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type SortField = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 25;

const SOURCES = [
  { value: "all", label: "All Sources" },
  { value: "website", label: "Website" },
  { value: "openHouse", label: "Open House" },
  { value: "referral", label: "Referral" },
  { value: "socialMedia", label: "Social Media" },
  { value: "manual", label: "Manual" },
  { value: "other", label: "Other" },
];

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function getScoreStyle(score: number | undefined) {
  if (!score) return "bg-surface-container-highest text-on-surface-variant border-outline/20";
  if (score >= 80) return "bg-error-container text-error border-error/20";
  if (score >= 50) return "bg-primary-container/30 text-on-primary-container border-primary-container/20";
  return "bg-surface-container-highest text-on-surface-variant border-outline/20";
}

function formatRelativeTime(ts?: number): string {
  if (!ts) return "—";
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ContactsPage() {
  return (
    <Suspense>
      <ContactsPageInner />
    </Suspense>
  );
}

function ContactsPageInner() {
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(0);
  const searchParams = useSearchParams();
  const [showCreate, setShowCreate] = useState(searchParams.get("new") === "true");

  const contacts = useAuthedQuery(api.contacts.list, {
    search: search || undefined,
    source: sourceFilter !== "all" ? sourceFilter : undefined,
  });

  const processed = useMemo(() => {
    if (!contacts) return { items: [], total: 0 };

    const items = [...contacts];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items.sort((a: any, b: any) => {
      let cmp = 0;
      switch (sortField) {
        case "name":
          cmp = a.primaryName.localeCompare(b.primaryName);
          break;
        case "createdAt":
          cmp = a.createdAt - b.createdAt;
          break;
        case "lastContactedAt":
          cmp = (a.lastContactedAt ?? 0) - (b.lastContactedAt ?? 0);
          break;
        case "behavioralScore":
          cmp = (a.behavioralScore ?? 0) - (b.behavioralScore ?? 0);
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    const total = items.length;
    const paginated = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return { items: paginated, total };
  }, [contacts, sortField, sortDir, page]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
    setPage(0);
  };

  const sortIndicator = (field: SortField) =>
    sortField === field ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  const totalPages = Math.ceil(processed.total / PAGE_SIZE);

  if (showCreate) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="font-heading text-3xl font-bold italic text-primary-gold">
          New Contact
        </h1>
        <div className="mt-6">
          <ContactForm
            onSave={() => setShowCreate(false)}
            onCancel={() => setShowCreate(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* ─── Page Header ─── */}
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-heading text-5xl font-bold italic text-primary-gold">
            Contacts
          </h2>
          <p className="mt-1 text-on-surface-variant">
            Manage your network and lead pipeline.
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/dashboard/contacts/import"
            className="flex items-center gap-2 rounded-full bg-surface-container-high px-6 py-3 text-sm font-semibold text-primary-gold transition-colors hover:bg-surface-container-highest"
          >
            <Upload className="h-4 w-4" strokeWidth={1.5} />
            Import CSV
          </Link>
          <Button
            type="button"
            onClick={() => setShowCreate(true)}
            className="rounded-full gold-leaf-gradient px-6 py-3 text-on-primary shadow-lg transition-all hover:scale-105 active:scale-95"
          >
            <UserPlus className="h-4 w-4" strokeWidth={2} />
            Add Contact
          </Button>
        </div>
      </div>

      {/* ─── Filter Bar ─── */}
      <div className="grid grid-cols-12 gap-6">
        {/* Filters */}
        <div className="col-span-8 flex flex-col gap-4 rounded-xl bg-surface-container-low p-6">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" strokeWidth={1.5} />
            <Input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search contacts..."
              className="w-full rounded-full border-none bg-surface-container-lowest py-2.5 pl-10 pr-4 focus:ring-2 focus:ring-primary-gold"
            />
          </div>

          {/* Source filter pills */}
          <div>
            <p className="text-label mb-2 text-on-surface-variant">Source</p>
            <div className="flex flex-wrap gap-2">
              {SOURCES.map((s) => (
                <Button
                  key={s.value}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSourceFilter(s.value);
                    setPage(0);
                  }}
                  className={`rounded-full px-4 py-1.5 text-xs ${
                    sourceFilter === s.value
                      ? "bg-primary text-on-primary shadow-md"
                      : "bg-surface-container-highest text-primary-gold hover:bg-primary/10"
                  }`}
                >
                  {s.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {/* Active count stat */}
        <div className="col-span-4 flex flex-col justify-center rounded-xl bg-surface-container-highest p-6">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm font-semibold text-primary-gold">Active Contacts</span>
            <span className="font-metric text-2xl font-bold text-on-surface">
              {contacts?.length ?? "—"}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-low">
            <div className="h-full rounded-full bg-primary-gold" style={{ width: "72%" }} />
          </div>
        </div>
      </div>

      {/* ─── Table ─── */}
      <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-soft">
        <div className="overflow-x-auto">
          <Table className="w-full text-left">
            <TableHeader>
              <TableRow className="bg-surface-container-low/50">
                <TableHead className="px-8 py-5 text-label text-on-surface-variant font-medium">
                  Contact
                </TableHead>
                <TableHead className="px-6 py-5 text-label text-on-surface-variant font-medium">
                  Phone & Email
                </TableHead>
                <TableHead className="px-6 py-5 text-label text-on-surface-variant font-medium">
                  Tags
                </TableHead>
                <TableHead className="px-6 py-5 text-label text-on-surface-variant font-medium">
                  Source
                </TableHead>
                <TableHead
                  className="cursor-pointer px-6 py-5 text-label text-on-surface-variant font-medium text-center"
                  onClick={() => toggleSort("behavioralScore")}
                >
                  Score{sortIndicator("behavioralScore")}
                </TableHead>
                <TableHead
                  className="cursor-pointer px-6 py-5 text-label text-on-surface-variant font-medium"
                  onClick={() => toggleSort("lastContactedAt")}
                >
                  Last Contact{sortIndicator("lastContactedAt")}
                </TableHead>
                <TableHead className="px-8 py-5" />
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-surface-container-low">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {processed.items.map((contact: any) => (
                <TableRow
                  key={contact._id}
                  className="group transition-colors hover:bg-surface-container/30"
                >
                  <TableCell className="px-8 py-6">
                    <Link
                      href={`/dashboard/contacts/${contact._id}`}
                      className="flex items-center gap-4"
                    >
                      {/* Avatar */}
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-container-high text-xs font-bold text-on-surface-variant">
                        {getInitials(contact.primaryName)}
                      </div>
                      <div>
                        <p className="font-semibold text-on-surface">
                          {contact.primaryName}
                        </p>
                        {contact.spouseName && (
                          <p className="text-xs text-on-surface-variant">
                            & {contact.spouseName}
                          </p>
                        )}
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="px-6 py-6">
                    <p className="text-sm font-medium">{contact.primaryPhone ?? "—"}</p>
                    <p className="text-xs text-on-surface-variant">{contact.primaryEmail ?? "—"}</p>
                  </TableCell>
                  <TableCell className="px-6 py-6">
                    <div className="flex flex-wrap gap-1.5">
                      {contact.tags?.map((tag: string) => (
                        <span
                          key={tag}
                          className="rounded bg-secondary-container/30 px-2 py-0.5 text-[10px] font-bold uppercase text-on-secondary-container"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="px-6 py-6">
                    <span className="text-sm font-medium capitalize">
                      {contact.source ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell className="px-6 py-6 text-center">
                    <div
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold ${getScoreStyle(contact.behavioralScore)}`}
                    >
                      {contact.behavioralScore ?? "—"}
                    </div>
                  </TableCell>
                  <TableCell className="px-6 py-6 text-sm italic text-on-surface-variant">
                    {formatRelativeTime(contact.lastContactedAt)}
                  </TableCell>
                  <TableCell className="px-8 py-6 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-primary-gold opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <MoreVertical className="h-5 w-5" strokeWidth={1.5} />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Empty state */}
        {processed.items.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            {contacts === undefined ? (
              <p className="text-on-surface-variant">Loading...</p>
            ) : (
              <>
                <h3 className="font-heading text-2xl font-bold text-primary-gold">
                  Your Network Awaits
                </h3>
                <p className="mt-2 max-w-md text-on-surface-variant">
                  Start building your contact database to unlock insights and management tools.
                </p>
                <Button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="mt-6 rounded-full gold-leaf-gradient px-8 py-3 text-on-primary shadow-lg"
                >
                  Add Your First Contact
                </Button>
              </>
            )}
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between bg-surface-container-low/20 px-8 py-6">
          <p className="text-xs text-on-surface-variant">
            Showing <span className="font-bold text-on-surface">{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, processed.total)}</span>{" "}
            of {processed.total} contacts
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
              className="h-10 w-10 rounded-full border-outline-variant/30 hover:bg-surface-container-high"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </Button>
            {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => (
              <Button
                key={i}
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setPage(i)}
                className={`h-10 w-10 rounded-full text-xs font-bold ${
                  page === i
                    ? "bg-primary text-on-primary shadow-md"
                    : "bg-surface-container-high text-on-surface-variant hover:bg-primary hover:text-on-primary"
                }`}
              >
                {i + 1}
              </Button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={page >= totalPages - 1}
              onClick={() => setPage(page + 1)}
              className="h-10 w-10 rounded-full border-outline-variant/30 hover:bg-surface-container-high"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
