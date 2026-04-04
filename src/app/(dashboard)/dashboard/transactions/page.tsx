"use client";

import { useState, useMemo } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type StatusFilter = "" | "active" | "pending" | "closed" | "canceled";
type TypeFilter = "" | "buyer" | "seller" | "dual";

const STATUS_COLORS: Record<string, string> = {
  active: "bg-blue-100 text-blue-700",
  pending: "bg-yellow-100 text-yellow-700",
  closed: "bg-green-100 text-green-700",
  canceled: "bg-gray-100 text-gray-500",
};

const PAGE_SIZE = 50;

export default function TransactionsPage() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [showCreate, setShowCreate] = useState(false);

  const transactions = useAuthedQuery(api.transactions.list, {
    status: statusFilter || undefined,
    type: typeFilter || undefined,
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

  const daysToClose = (closingDate?: number) => {
    if (!closingDate) return null;
    const days = Math.ceil(
      (closingDate - Date.now()) / (1000 * 60 * 60 * 24)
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
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search by address..."
          className="flex-1 min-w-[200px] rounded-md border px-3 py-2 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as StatusFilter);
            setPage(0);
          }}
          className="rounded-md border px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending</option>
          <option value="closed">Closed</option>
          <option value="canceled">Canceled</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as TypeFilter);
            setPage(0);
          }}
          className="rounded-md border px-3 py-2 text-sm"
        >
          <option value="">All types</option>
          <option value="buyer">Buyer</option>
          <option value="seller">Seller</option>
          <option value="dual">Dual</option>
        </select>
      </div>

      {/* Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="px-3 py-2">Address</th>
              <th className="px-3 py-2">Contact</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Price</th>
              <th className="px-3 py-2">Closing</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Progress</th>
            </tr>
          </thead>
          <tbody>
            {paginated.items.map((txn: any) => (
              <tr
                key={txn._id}
                className="border-b hover:bg-muted/40 cursor-pointer"
              >
                <td className="px-3 py-2">
                  <a
                    href={`/dashboard/transactions/${txn._id}`}
                    className="font-medium hover:underline"
                  >
                    {txn.propertyAddress}
                  </a>
                </td>
                <td className="px-3 py-2">{txn.contactName}</td>
                <td className="px-3 py-2 capitalize">{txn.type}</td>
                <td className="px-3 py-2">{formatPrice(txn.price)}</td>
                <td className="px-3 py-2">
                  <div>{formatDate(txn.closingDate)}</div>
                  {txn.closingDate && (
                    <div
                      className={`text-xs ${
                        txn.closingDate < Date.now()
                          ? "text-red-600 font-medium"
                          : "text-muted-foreground"
                      }`}
                    >
                      {daysToClose(txn.closingDate)}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[txn.status] ?? ""}`}
                  >
                    {txn.status}
                  </span>
                </td>
                <td className="px-3 py-2">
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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

  const [contactId, setContactId] = useState("");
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
    if (!contactId || !propertyAddress) {
      setError("Contact and property address are required.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await createTransaction({
        contactId: contactId as any,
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
        <label className="block text-sm font-medium mb-1">Contact *</label>
        <select
          value={contactId}
          onChange={(e) => setContactId(e.target.value)}
          className="w-full rounded-md border px-3 py-2 text-sm"
          required
        >
          <option value="">Select a contact...</option>
          {contacts?.map((c: any) => (
            <option key={c._id} value={c._id}>
              {c.primaryName}
              {c.primaryEmail ? ` (${c.primaryEmail})` : ""}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">
          Property Address *
        </label>
        <input
          type="text"
          value={propertyAddress}
          onChange={(e) => setPropertyAddress(e.target.value)}
          className="w-full rounded-md border px-3 py-2 text-sm"
          placeholder="123 Main St, City, State ZIP"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">Price</label>
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder="350000"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">
            Closing Date
          </label>
          <input
            type="date"
            value={closingDate}
            onChange={(e) => setClosingDate(e.target.value)}
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">
            Transaction Type
          </label>
          <select
            value={type}
            onChange={(e) => {
              const val = e.target.value as "buyer" | "seller" | "dual";
              setType(val);
              setChecklistTemplate(val);
            }}
            className="w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="buyer">Buyer</option>
            <option value="seller">Seller</option>
            <option value="dual">Dual</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">
            Checklist Template
          </label>
          <select
            value={checklistTemplate}
            onChange={(e) =>
              setChecklistTemplate(
                e.target.value as "buyer" | "seller" | "dual"
              )
            }
            className="w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="buyer">Buyer (20 items)</option>
            <option value="seller">Seller (16 items)</option>
            <option value="dual">Dual (combined)</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Notes</label>
        <textarea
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
