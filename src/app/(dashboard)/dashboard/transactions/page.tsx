"use client";

import { useState, useMemo } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type StatusFilter = "all" | "active" | "pending" | "closed" | "canceled";
type TypeFilter = "all" | "buyer" | "seller" | "dual";

const STATUS_COLORS: Record<string, string> = {
  active: "bg-blue-100 text-blue-700",
  pending: "bg-yellow-100 text-yellow-700",
  closed: "bg-green-100 text-green-700",
  canceled: "bg-gray-100 text-gray-500",
};

const PAGE_SIZE = 50;

export default function TransactionsPage() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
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

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "--";

  const formatPrice = (price?: number) =>
    price ? `$${price.toLocaleString()}` : "--";

  const [now] = useState(() => Date.now());

  const daysToClose = (closingDate?: number) => {
    if (!closingDate) return null;
    const days = Math.ceil(
      (closingDate - now) / (1000 * 60 * 60 * 24)
    );
    if (days < 0) return `${Math.abs(days)}d overdue`;
    if (days === 0) return "Today";
    return `${days}d`;
  };

  if (showCreate) {
    return (
      <div className="max-w-2xl">
        <TransactionForm
          onSave={() => setShowCreate(false)}
          onCancel={() => setShowCreate(false)}
        />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Transactions</h1>
        <Button onClick={() => setShowCreate(true)}>New Transaction</Button>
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
          placeholder="Search by address..."
          className="flex-1 min-w-[200px]"
        />
        <Select value={statusFilter} onValueChange={(v) => { if (v === null) return; setStatusFilter(v as StatusFilter); setPage(0); }}>
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="canceled">Canceled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={(v) => { if (v === null) return; setTypeFilter(v as TypeFilter); setPage(0); }}>
          <SelectTrigger>
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="buyer">Buyer</SelectItem>
            <SelectItem value="seller">Seller</SelectItem>
            <SelectItem value="dual">Dual</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="mt-4 overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader>
            <TableRow className="border-b text-left">
              <TableHead className="px-3 py-2">Address</TableHead>
              <TableHead className="px-3 py-2">Contact</TableHead>
              <TableHead className="px-3 py-2">Type</TableHead>
              <TableHead className="px-3 py-2">Price</TableHead>
              <TableHead className="px-3 py-2">Closing</TableHead>
              <TableHead className="px-3 py-2">Status</TableHead>
              <TableHead className="px-3 py-2">Progress</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {paginated.items.map((txn: any) => (
              <TableRow
                key={txn._id}
                className="border-b hover:bg-muted/40 cursor-pointer"
              >
                <TableCell className="px-3 py-2">
                  <a
                    href={`/dashboard/transactions/${txn._id}`}
                    className="font-medium hover:underline"
                  >
                    {txn.propertyAddress}
                  </a>
                </TableCell>
                <TableCell className="px-3 py-2">{txn.contactName}</TableCell>
                <TableCell className="px-3 py-2 capitalize">{txn.type}</TableCell>
                <TableCell className="px-3 py-2">{formatPrice(txn.price)}</TableCell>
                <TableCell className="px-3 py-2">
                  <div>{formatDate(txn.closingDate)}</div>
                  {txn.closingDate && (
                    <div
                      className={`text-xs ${
                        txn.closingDate < now
                          ? "text-red-600 font-medium"
                          : "text-muted-foreground"
                      }`}
                    >
                      {daysToClose(txn.closingDate)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="px-3 py-2">
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[txn.status] ?? ""}`}
                  >
                    {txn.status}
                  </span>
                </TableCell>
                <TableCell className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-20 rounded-full bg-gray-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-500"
                        style={{
                          width: `${txn.progressPercent ?? 0}%`,
                        }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {txn.progressPercent ?? 0}%
                    </span>
                    {(txn.overdueCount ?? 0) > 0 && (
                      <span className="text-xs text-red-600 font-medium">
                        {txn.overdueCount} overdue
                      </span>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {paginated.items.length === 0 && (
          <p className="py-8 text-center text-muted-foreground">
            {transactions === undefined
              ? "Loading..."
              : "No transactions found."}
          </p>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            {paginated.total} transaction
            {paginated.total !== 1 ? "s" : ""}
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

// ─── Inline Transaction Creation Form ─────────────────────────────────────────

function TransactionForm({
  onSave,
  onCancel,
}: {
  onSave: () => void;
  onCancel: () => void;
}) {
  const contacts = useAuthedQuery(api.contacts.list, {});
  const createTransaction = useMutation(api.transactions.create);

  const [contactId, setContactId] = useState("none");
  const [propertyAddress, setPropertyAddress] = useState("");
  const [price, setPrice] = useState("");
  const [closingDate, setClosingDate] = useState("");
  const [type, setType] = useState<"buyer" | "seller" | "dual">("buyer");
  const [checklistTemplate, setChecklistTemplate] = useState<
    "buyer" | "seller" | "dual"
  >("buyer");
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
        contactId: contactId as any, // "none" guard above ensures this is a real ID
        propertyAddress,
        price: price ? parseFloat(price) : undefined,
        closingDate: closingDate
          ? new Date(closingDate).getTime()
          : undefined,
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <h1 className="text-2xl font-bold">New Transaction</h1>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div>
        <Label className="mb-1">Contact *</Label>
        <Select value={contactId} onValueChange={(v) => v !== null && setContactId(v)}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Select a contact..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Select a contact...</SelectItem>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {contacts?.map((c: any) => (
              <SelectItem key={c._id} value={c._id}>
                {c.primaryName}
                {c.primaryEmail ? ` (${c.primaryEmail})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1">
          Property Address *
        </Label>
        <Input
     type="text"
     value={propertyAddress}
     onChange={(e) => setPropertyAddress(e.target.value)}
     
          placeholder="123 Main St, City, State ZIP"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label className="mb-1">Price</Label>
          <Input
      type="number"
      value={price}
      onChange={(e) => setPrice(e.target.value)}
      
            placeholder="350000"
          />
        </div>
        <div>
          <Label className="mb-1">
            Closing Date
          </Label>
          <Input
      type="date"
      value={closingDate}
      onChange={(e) => setClosingDate(e.target.value)}
      
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label className="mb-1">
            Transaction Type
          </Label>
          <Select
            value={type}
            onValueChange={(v) => {
              const val = v as "buyer" | "seller" | "dual";
              setType(val);
              setChecklistTemplate(val);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="buyer">Buyer</SelectItem>
              <SelectItem value="seller">Seller</SelectItem>
              <SelectItem value="dual">Dual</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="mb-1">
            Checklist Template
          </Label>
          <Select
            value={checklistTemplate}
            onValueChange={(v) => v !== null && setChecklistTemplate(v as "buyer" | "seller" | "dual")}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="buyer">Buyer (20 items)</SelectItem>
              <SelectItem value="seller">Seller (16 items)</SelectItem>
              <SelectItem value="dual">Dual (combined)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label className="mb-1">Notes</Label>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={3}
          placeholder="Optional notes..."
        />
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Creating..." : "Create Transaction"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
