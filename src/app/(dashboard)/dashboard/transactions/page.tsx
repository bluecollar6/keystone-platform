"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Plus,
  Building2,
  MapPin,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_FILTERS = [
  { value: "all", label: "All Status" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "closed", label: "Closed" },
  { value: "canceled", label: "Canceled" },
];

const STATUS_STYLES: Record<string, string> = {
  active: "bg-info-container text-info",
  pending: "bg-warning-container text-warning",
  closed: "bg-success-container text-success",
  canceled: "bg-surface-container-highest text-on-surface-variant",
};

function formatPrice(price?: number) {
  if (!price) return "—";
  if (price >= 1000000) return `$${(price / 1000000).toFixed(2)}M`;
  return `$${price.toLocaleString()}`;
}

function getDaysToClose(closingDate?: number): { text: string; color: string } {
  if (!closingDate) return { text: "—", color: "text-on-surface-variant" };
  const days = Math.ceil((closingDate - Date.now()) / 86400000);
  if (days < 0) return { text: `${Math.abs(days)}d Overdue`, color: "text-error" };
  if (days === 0) return { text: "Today", color: "text-error" };
  if (days <= 7) return { text: `${days} Days`, color: "text-error" };
  if (days <= 30) return { text: `${days} Days`, color: "text-warning" };
  return { text: `${days} Days`, color: "text-on-surface" };
}

function extractShortAddress(address: string): { street: string; location: string } {
  const parts = address.split(",");
  return {
    street: parts[0]?.trim() ?? address,
    location: parts.slice(1).join(",").trim(),
  };
}

const PAGE_SIZE = 25;

export default function TransactionsPage() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [showCreate, setShowCreate] = useState(false);

  const transactions = useAuthedQuery(api.transactions.list, {
    status: statusFilter !== "all" ? statusFilter : undefined,
    type: typeFilter !== "all" ? typeFilter : undefined,
    search: search || undefined,
  });

  const paginated = useMemo(() => {
    if (!transactions) return { items: [], total: 0 };
    const total = transactions.length;
    const items = transactions.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return { items, total };
  }, [transactions, page]);

  const totalPages = Math.ceil(paginated.total / PAGE_SIZE);

  // Calculate total volume
  const totalVolume = useMemo(() => {
    if (!transactions) return 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return transactions.reduce((sum: number, t: any) => sum + (t.price ?? 0), 0);
  }, [transactions]);

  if (showCreate) {
    return (
      <div className="mx-auto max-w-2xl">
        <button type="button" onClick={() => setShowCreate(false)} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Transactions
        </button>
        <TransactionForm
          onSave={() => setShowCreate(false)}
          onCancel={() => setShowCreate(false)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold  text-primary">
            Transactions
          </h1>
          <p className="mt-1 text-on-surface-variant">
            {transactions ? `Overseeing ${transactions.length} transaction${transactions.length !== 1 ? "s" : ""} across your portfolio.` : "Loading..."}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" strokeWidth={1.5} />
            <Input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              placeholder="Search address..."
              className="w-64 rounded-md bg-surface-container-high border-none pl-10 pr-4 py-2.5 text-sm focus:ring-2 focus:ring-primary"
            />
          </div>
          <Button
            onClick={() => setShowCreate(true)}
            className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm gap-2"
          >
            <Plus className="h-4 w-4" strokeWidth={2} /> Create Transaction
          </Button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => { setStatusFilter(f.value); setPage(0); }}
              className={`rounded-md px-6 py-2 text-xs font-semibold  tracking-normal transition-colors ${
                statusFilter === f.value
                  ? "bg-primary text-on-primary shadow-md"
                  : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Transaction Cards */}
      {paginated.items.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {paginated.items.map((txn: any, i: number) => {
            const { street, location } = extractShortAddress(txn.propertyAddress);
            const closing = getDaysToClose(txn.closingDate);
            const isFirst = i === 0;

            if (isFirst) {
              // Featured card — spans 8 columns
              return (
                <Link
                  key={txn._id}
                  href={`/dashboard/transactions/${txn._id}`}
                  className="min-w-0 lg:col-span-12 lg:col-span-8 group relative flex overflow-hidden rounded-xl bg-surface-container-lowest shadow-none"
                >
                  {/* Left content */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between p-5 sm:p-8">
                    <div>
                      <div className="flex items-center gap-2 text-primary mb-3">
                        <MapPin className="h-4 w-4" strokeWidth={1.5} />
                        <span className="text-xs font-medium">{location || "—"}</span>
                      </div>
                      <h3 className="font-sans text-3xl font-semibold leading-tight text-on-surface">
                        {street}
                      </h3>
                      <p className="mt-1 font-sans text-lg  text-primary/60 capitalize">{txn.type} — {txn.contactName}</p>
                      <div className="mt-6 font-sans tabular-nums text-3xl font-semibold text-primary">
                        {formatPrice(txn.price)}
                      </div>
                    </div>
                    <div className="mt-8 space-y-4">
                      <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                          <p className="text-xs font-medium text-outline mb-1">Closing Countdown</p>
                          <p className={`font-sans tabular-nums text-3xl font-semibold ${closing.color}`}>{closing.text}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-medium text-outline mb-1">Checklist</p>
                          <p className="font-semibold text-primary">{txn.progressPercent ?? 0}%</p>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-md bg-surface-container-high">
                        <div className="h-full rounded-md bg-primary" style={{ width: `${txn.progressPercent ?? 0}%` }} />
                      </div>
                    </div>
                  </div>
                  {/* Right side — visual */}
                  <div className="hidden w-1/3 items-center justify-center bg-surface-container-high lg:flex">
                    <Building2 className="h-20 w-20 text-on-surface-variant/10" strokeWidth={0.5} />
                  </div>
                </Link>
              );
            }

            // Standard cards
            return (
              <Link
                key={txn._id}
                href={`/dashboard/transactions/${txn._id}`}
                className="min-w-0 lg:col-span-12 sm:col-span-6 lg:col-span-4 flex flex-col rounded-xl bg-surface-container-lowest p-8 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <Building2 className="h-5 w-5 text-primary-container" strokeWidth={1.5} />
                  <span className={`rounded-md px-3 py-1 text-[10px] font-semibold  tracking-normal ${STATUS_STYLES[txn.status] ?? ""}`}>
                    {txn.status}
                  </span>
                </div>
                <h3 className="font-sans text-xl font-semibold text-on-surface mb-1">{street}</h3>
                <p className="text-sm text-on-surface-variant mb-1">{location}</p>
                <p className="text-sm text-on-surface-variant mb-4 capitalize">{txn.contactName}</p>
                <div className="font-sans tabular-nums text-2xl font-semibold text-primary mb-6">
                  {formatPrice(txn.price)}
                </div>
                {(txn.overdueCount ?? 0) > 0 && (
                  <div className="flex items-center gap-2 text-sm text-error font-medium  mb-4">
                    <AlertCircle className="h-4 w-4" strokeWidth={1.5} />
                    {txn.overdueCount} item{txn.overdueCount > 1 ? "s" : ""} overdue
                  </div>
                )}
                <div className="mt-auto pt-4 border-t border-border">
                  <div className="mb-2 flex justify-between text-xs font-medium text-muted-foreground">
                    <span>Checklist</span>
                    <span>{txn.progressPercent ?? 0}%</span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-md bg-surface-container-highest">
                    <div className="h-full rounded-md bg-primary" style={{ width: `${txn.progressPercent ?? 0}%` }} />
                  </div>
                </div>
              </Link>
            );
          })}

          {/* Volume metric card */}
          <div className="min-w-0 lg:col-span-12 sm:col-span-6 lg:col-span-4 relative flex flex-col items-center justify-center overflow-hidden rounded-xl bg-primary p-10 text-center text-on-primary shadow-sm">
            <p className="text-xs font-medium tracking-normal opacity-80 mb-4">Total Volume</p>
            <div className="font-sans tabular-nums text-3xl font-semibold">{formatPrice(totalVolume)}</div>
            <p className="mt-4 text-xs font-medium  opacity-90">Active Portfolio Value</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center py-20 text-center">
          {transactions === undefined ? (
            <p className="text-on-surface-variant">Loading...</p>
          ) : (
            <>
              <Building2 className="h-12 w-12 text-on-surface-variant/30 mb-4" strokeWidth={1} />
              <h3 className="font-sans text-2xl font-semibold text-primary">No Transactions</h3>
              <p className="mt-2 text-on-surface-variant">Create your first transaction to start tracking deals.</p>
              <Button onClick={() => setShowCreate(true)} className="mt-6 rounded-md bg-primary px-8 py-3 text-on-primary shadow-sm">
                Create Transaction
              </Button>
            </>
          )}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-8">
          <p className="text-xs text-on-surface-variant">
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, paginated.total)} of {paginated.total} transactions
          </p>
          <div className="flex gap-2">
            <button type="button" aria-label="Previous transactions" disabled={page === 0} onClick={() => setPage(page - 1)} className="flex h-10 w-10 items-center justify-center rounded-md bg-surface-container-high transition-all hover:bg-primary hover:text-on-primary disabled:opacity-30">
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => (
              <button key={i} type="button" onClick={() => setPage(i)} className={`flex h-10 w-10 items-center justify-center rounded-md text-xs font-semibold transition-all ${page === i ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-primary hover:text-on-primary"}`}>
                {i + 1}
              </button>
            ))}
            <button type="button" aria-label="Next transactions" disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)} className="flex h-10 w-10 items-center justify-center rounded-md bg-surface-container-high transition-all hover:bg-primary hover:text-on-primary disabled:opacity-30">
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Inline Transaction Creation Form ─────────────────────────

function TransactionForm({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
  const contacts = useAuthedQuery(api.contacts.list, {});
  const createTransaction = useMutation(api.transactions.create);

  const [contactId, setContactId] = useState("none");
  const [propertyAddress, setPropertyAddress] = useState("");
  const [price, setPrice] = useState("");
  const [closingDate, setClosingDate] = useState("");
  const [type, setType] = useState<"buyer" | "seller" | "dual">("buyer");
  const [checklistTemplate, setChecklistTemplate] = useState<"buyer" | "seller" | "dual">("buyer");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactId === "none" || !propertyAddress) {
      setError("Contact and property address are required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await createTransaction({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        contactId: contactId as any,
        propertyAddress,
        price: price ? parseFloat(price) : undefined,
        closingDate: closingDate ? new Date(closingDate).getTime() : undefined,
        type,
        checklistTemplate,
        notes: notes || undefined,
      });
      onSave();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      setError(err.message ?? "Failed to create transaction");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <h1 className="font-sans text-3xl font-semibold  text-primary">New Transaction</h1>

      {error && (
        <div className="rounded-xl border border-error bg-error-container p-4 text-sm text-on-error-container">
          {error}
        </div>
      )}

      <div>
        <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Contact *</Label>
        <Select value={contactId} onValueChange={(v) => v !== null && setContactId(v)}>
          <SelectTrigger className="w-full rounded-xl border-outline-variant/30">
            <SelectValue placeholder="Select a contact..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Select a contact...</SelectItem>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {contacts?.map((c: any) => (
              <SelectItem key={c._id} value={c._id}>
                {c.primaryName}{c.primaryEmail ? ` (${c.primaryEmail})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Property Address *</Label>
        <Input type="text" value={propertyAddress} onChange={(e) => setPropertyAddress(e.target.value)} placeholder="123 Main St, City, State ZIP" required className="rounded-xl border-outline-variant/30" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Price</Label>
          <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="350000" className="rounded-xl border-outline-variant/30" />
        </div>
        <div>
          <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Closing Date</Label>
          <Input type="date" value={closingDate} onChange={(e) => setClosingDate(e.target.value)} className="rounded-xl border-outline-variant/30" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Type</Label>
          <Select value={type} onValueChange={(v) => { const val = v as "buyer" | "seller" | "dual"; setType(val); setChecklistTemplate(val); }}>
            <SelectTrigger className="w-full rounded-xl border-outline-variant/30"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="buyer">Buyer</SelectItem>
              <SelectItem value="seller">Seller</SelectItem>
              <SelectItem value="dual">Dual</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Checklist</Label>
          <Select value={checklistTemplate} onValueChange={(v) => v !== null && setChecklistTemplate(v as "buyer" | "seller" | "dual")}>
            <SelectTrigger className="w-full rounded-xl border-outline-variant/30"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="buyer">Buyer (20 items)</SelectItem>
              <SelectItem value="seller">Seller (16 items)</SelectItem>
              <SelectItem value="dual">Dual (combined)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label className="text-xs font-medium text-on-surface-variant mb-2 block">Notes</Label>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Optional notes..." className="rounded-xl border-outline-variant/30" />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving} className="rounded-md bg-primary px-8 py-3 text-on-primary shadow-sm">
          {saving ? "Creating..." : "Create Transaction"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} className="rounded-md px-6 py-3">
          Cancel
        </Button>
      </div>
    </form>
  );
}
