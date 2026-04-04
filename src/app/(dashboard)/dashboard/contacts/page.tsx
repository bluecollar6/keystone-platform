"use client";

import { useState, useMemo } from "react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";
import { ContactForm } from "@/components/dashboard/contact-form";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type SortField = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 50;

export default function ContactsPage() {
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [showUnsubscribedOnly, setShowUnsubscribedOnly] = useState(false);
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const contacts = useAuthedQuery(api.contacts.list, {
    search: search || undefined,
    tag: tagFilter || undefined,
    source: sourceFilter !== "all" ? sourceFilter : undefined,
  });

  // Client-side sort, unsubscribed filter, and pagination
  const processed = useMemo(() => {
    if (!contacts) return { items: [], total: 0 };

    let items = [...contacts];

    // Unsubscribed filter
    if (showUnsubscribedOnly) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      items = items.filter((c: any) => c.unsubscribed);
    }

    // Sort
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
  }, [contacts, showUnsubscribedOnly, sortField, sortDir, page]);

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

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "—";

  const totalPages = Math.ceil(processed.total / PAGE_SIZE);

  if (showCreate) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-2xl font-bold">New Contact</h1>
        <div className="mt-4">
          <ContactForm
            onSave={() => setShowCreate(false)}
            onCancel={() => setShowCreate(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Contacts</h1>
        <Button onClick={() => setShowCreate(true)}>Add Contact</Button>
      </div>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search name, email, phone..."
          className="flex-1 min-w-[200px]"
        />
        <Input
     type="text"
     value={tagFilter}
     onChange={(e) => {
      setTagFilter(e.target.value);
      setPage(0);
     }}
     placeholder="Filter by tag..."
     
        />
        <Select
          value={sourceFilter}
          onValueChange={(v) => {
            if (v === null) return;
            setSourceFilter(v);
            setPage(0);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="All sources" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All sources</SelectItem>
            <SelectItem value="website">Website</SelectItem>
            <SelectItem value="openHouse">Open House</SelectItem>
            <SelectItem value="referral">Referral</SelectItem>
            <SelectItem value="socialMedia">Social Media</SelectItem>
            <SelectItem value="manual">Manual</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={showUnsubscribedOnly}
            onChange={(e) => {
              setShowUnsubscribedOnly(e.target.checked);
              setPage(0);
            }}
          />
          Unsubscribed
        </label>
      </div>

      {/* Table */}
      <div className="mt-4 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader>
            <TableRow className="border-b text-left">
              <TableHead
                className="cursor-pointer px-3 py-2"
                onClick={() => toggleSort("name")}
              >
                Name{sortIndicator("name")}
              </TableHead>
              <TableHead className="px-3 py-2">Phone</TableHead>
              <TableHead className="px-3 py-2">Email</TableHead>
              <TableHead className="px-3 py-2">Tags</TableHead>
              <TableHead className="px-3 py-2">Source</TableHead>
              <TableHead
                className="cursor-pointer px-3 py-2"
                onClick={() => toggleSort("behavioralScore")}
              >
                Score{sortIndicator("behavioralScore")}
              </TableHead>
              <TableHead
                className="cursor-pointer px-3 py-2"
                onClick={() => toggleSort("lastContactedAt")}
              >
                Last Contact{sortIndicator("lastContactedAt")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {processed.items.map((contact: any) => (
              <TableRow
                key={contact._id}
                className="border-b hover:bg-muted/40 cursor-pointer"
              >
                <TableCell className="px-3 py-2">
                  <a
                    href={`/dashboard/contacts/${contact._id}`}
                    className="font-medium hover:underline"
                  >
                    {contact.primaryName}
                  </a>
                  {contact.spouseName && (
                    <span className="text-muted-foreground">
                      {" "}
                      &amp; {contact.spouseName}
                    </span>
                  )}
                  {contact.unsubscribed && (
                    <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700">
                      Unsubscribed
                    </span>
                  )}
                </TableCell>
                <TableCell className="px-3 py-2">{contact.primaryPhone ?? "—"}</TableCell>
                <TableCell className="px-3 py-2">{contact.primaryEmail ?? "—"}</TableCell>
                <TableCell className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {contact.tags?.map((tag: string) => (
                      <TagBadge key={tag} name={tag} />
                    ))}
                  </div>
                </TableCell>
                <TableCell className="px-3 py-2 capitalize">
                  {contact.source ?? "—"}
                </TableCell>
                <TableCell className="px-3 py-2">
                  {contact.behavioralScore ?? "—"}
                </TableCell>
                <TableCell className="px-3 py-2">
                  {formatDate(contact.lastContactedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {processed.items.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            {contacts === undefined ? "Loading..." : "No contacts found."}
          </p>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            {processed.total} contact{processed.total !== 1 ? "s" : ""}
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
