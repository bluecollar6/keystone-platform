"use client";

import { useState, use } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Id } from "../../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_COLORS: Record<string, string> = {
  active: "bg-blue-100 text-blue-700",
  pending: "bg-yellow-100 text-yellow-700",
  closed: "bg-green-100 text-green-700",
  canceled: "bg-gray-100 text-gray-500",
};

const NEXT_STATUS: Record<string, string | null> = {
  active: "pending",
  pending: "closed",
  closed: null,
  canceled: null,
};

const CATEGORY_LABELS: Record<string, string> = {
  contract: "Contract",
  disclosure: "Disclosure",
  hoa: "HOA",
  financing: "Financing",
  title: "Title",
  insurance: "Insurance",
  inspection: "Inspection",
  other: "Other",
};

type TabId = "checklist" | "documents" | "timeline" | "notes";

export default function TransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const transactionId = id as Id<"transactions">;

  const txn = useAuthedQuery(api.transactions.get, { id: transactionId });
  const documents = useAuthedQuery(api.documents.listByTransaction, {
    transactionId,
  });

  const updateStatus = useMutation(api.transactions.updateStatus);
  const updateTransaction = useMutation(api.transactions.update);
  const removeTransaction = useMutation(api.transactions.remove);
  const toggleItem = useMutation(api.transactions.toggleChecklistItem);
  const addItem = useMutation(api.transactions.addChecklistItem);
  const removeItem = useMutation(api.transactions.removeChecklistItem);
  const updateItem = useMutation(api.transactions.updateChecklistItem);
  const shiftDeadlines = useMutation(api.transactions.shiftDeadlines);
  const createDocument = useMutation(api.documents.create);
  const removeDocument = useMutation(api.documents.remove);

  const [activeTab, setActiveTab] = useState<TabId>("checklist");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState("");

  // Document upload state
  const [docName, setDocName] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [docCategory, setDocCategory] = useState<string>("other");
  const [docSignUrl, setDocSignUrl] = useState("");
  const [showDocForm, setShowDocForm] = useState(false);

  if (txn === undefined) {
    return <p className="p-6 text-muted-foreground">Loading...</p>;
  }

  if (txn === null) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold">Transaction Not Found</h1>
        <p className="mt-2 text-muted-foreground">
          This transaction does not exist or belongs to a different
          organization.
        </p>
      </div>
    );
  }

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "--";

  const formatDateTime = (ts: number) =>
    new Date(ts).toLocaleString();

  const formatPrice = (price?: number) =>
    price ? `$${price.toLocaleString()}` : "--";

  const daysToClose = () => {
    if (!txn.closingDate) return null;
    const days = Math.ceil(
      (txn.closingDate - Date.now()) / (1000 * 60 * 60 * 24)
    );
    return days;
  };

  const closingDays = daysToClose();
  const checklist = txn.checklist ?? [];
  const now = Date.now();

  const handleStatusAdvance = async () => {
    const next = NEXT_STATUS[txn.status];
    if (!next) return;
    await updateStatus({ id: transactionId, status: next as any });
  };

  const handleCancel = async () => {
    if (txn.status === "closed" || txn.status === "canceled") return;
    await updateStatus({ id: transactionId, status: "canceled" });
  };

  const handleDelete = async () => {
    await removeTransaction({ id: transactionId });
    window.location.href = "/dashboard/transactions";
  };

  const handleAddItem = async () => {
    const title = newItemTitle.trim();
    if (!title) return;
    await addItem({ transactionId, title });
    setNewItemTitle("");
  };

  const handleSaveNotes = async () => {
    await updateTransaction({ id: transactionId, notes: notesValue });
    setEditingNotes(false);
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName || !docUrl) return;
    await createDocument({
      transactionId,
      name: docName,
      url: docUrl,
      category: docCategory as any,
      externalSignUrl: docSignUrl || undefined,
    });
    setDocName("");
    setDocUrl("");
    setDocCategory("other");
    setDocSignUrl("");
    setShowDocForm(false);
  };

  const getItemStyle = (item: any) => {
    if (item.completed) return "line-through text-muted-foreground";
    if (item.dueDate && item.dueDate < now) return "text-red-600 font-medium";
    if (
      item.dueDate &&
      item.dueDate < now + 3 * 24 * 60 * 60 * 1000
    )
      return "text-yellow-600";
    return "";
  };

  const tabs: { id: TabId; label: string }[] = [
    { id: "checklist", label: `Checklist (${checklist.length})` },
    { id: "documents", label: `Documents (${documents?.length ?? 0})` },
    { id: "timeline", label: "Timeline" },
    { id: "notes", label: "Notes" },
  ];

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">{txn.propertyAddress}</h1>
            <span
              className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[txn.status] ?? ""}`}
            >
              {txn.status}
            </span>
          </div>
          <p className="text-muted-foreground capitalize">
            {txn.type} transaction
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/dashboard/transactions">
            <Button variant="outline" size="sm">
              Back
            </Button>
          </a>
          {NEXT_STATUS[txn.status] && (
            <Button size="sm" onClick={handleStatusAdvance}>
              Move to {NEXT_STATUS[txn.status]}
            </Button>
          )}
          {txn.status !== "closed" && txn.status !== "canceled" && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleCancel}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Price" value={formatPrice(txn.price)} />
        <StatCard
          label="Closing Date"
          value={formatDate(txn.closingDate)}
          subtext={
            closingDays !== null
              ? closingDays < 0
                ? `${Math.abs(closingDays)} days overdue`
                : closingDays === 0
                  ? "Today"
                  : `${closingDays} days remaining`
              : undefined
          }
          subtextClass={
            closingDays !== null && closingDays < 0
              ? "text-red-600"
              : undefined
          }
        />
        <StatCard
          label="Progress"
          value={`${txn.progressPercent ?? 0}%`}
          subtext={`${checklist.filter((i: any) => i.completed).length}/${checklist.length} items`}
        />
        <StatCard
          label="Overdue"
          value={String(txn.overdueCount ?? 0)}
          subtextClass={
            (txn.overdueCount ?? 0) > 0 ? "text-red-600" : undefined
          }
        />
      </div>

      {/* Contact Card */}
      <div className="rounded-lg border p-4">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase">
          Contact
        </h3>
        <div className="mt-2 flex items-center justify-between">
          <div>
            <a
              href={`/dashboard/contacts/${txn.contactId}`}
              className="font-medium hover:underline"
            >
              {txn.contactName}
            </a>
            <div className="text-sm text-muted-foreground">
              {txn.contactEmail && <span>{txn.contactEmail}</span>}
              {txn.contactPhone && (
                <span className="ml-3">{txn.contactPhone}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div>
        <div className="flex items-center justify-between text-sm mb-1">
          <span className="text-muted-foreground">Completion</span>
          <span className="font-medium">{txn.progressPercent ?? 0}%</span>
        </div>
        <div className="h-3 w-full rounded-full bg-gray-200 overflow-hidden">
          <div
            className="h-full rounded-full bg-blue-500 transition-all"
            style={{ width: `${txn.progressPercent ?? 0}%` }}
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b flex gap-0">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              activeTab === tab.id
                ? "border-blue-500 text-blue-600"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "checklist" && (
        <div className="space-y-3">
          {/* Shift deadlines button */}
          {txn.closingDate && checklist.some((i: any) => i.dueDate) && (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const days = prompt(
                    "Shift all uncompleted deadlines by how many days? (negative to shift earlier)"
                  );
                  if (days !== null && !isNaN(parseInt(days))) {
                    shiftDeadlines({
                      transactionId,
                      shiftDays: parseInt(days),
                    });
                  }
                }}
              >
                Shift Deadlines
              </Button>
            </div>
          )}

          {/* Checklist items */}
          {checklist
            .sort((a: any, b: any) => a.order - b.order)
            .map((item: any) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded border px-3 py-2"
              >
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={() =>
                    toggleItem({ transactionId, itemId: item.id })
                  }
                  className="h-4 w-4 shrink-0"
                />
                <div className={`flex-1 text-sm ${getItemStyle(item)}`}>
                  {item.title}
                </div>
                {item.dueDate && (
                  <span
                    className={`text-xs ${
                      !item.completed && item.dueDate < now
                        ? "text-red-600 font-medium"
                        : !item.completed &&
                            item.dueDate < now + 3 * 24 * 60 * 60 * 1000
                          ? "text-yellow-600"
                          : "text-muted-foreground"
                    }`}
                  >
                    {formatDate(item.dueDate)}
                  </span>
                )}
                <input
                  type="date"
                  value={
                    item.dueDate
                      ? new Date(item.dueDate).toISOString().split("T")[0]
                      : ""
                  }
                  onChange={(e) => {
                    const date = e.target.value
                      ? new Date(e.target.value).getTime()
                      : undefined;
                    updateItem({
                      transactionId,
                      itemId: item.id,
                      dueDate: date,
                    });
                  }}
                  className="text-xs border rounded px-1 py-0.5 w-28"
                />
                <button
                  onClick={() =>
                    removeItem({ transactionId, itemId: item.id })
                  }
                  className="text-xs text-red-500 hover:text-red-700"
                  title="Remove item"
                >
                  Remove
                </button>
              </div>
            ))}

          {/* Add item */}
          <div className="flex gap-2">
            <input
              type="text"
              value={newItemTitle}
              onChange={(e) => setNewItemTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddItem();
                }
              }}
              className="flex-1 rounded-md border px-3 py-2 text-sm"
              placeholder="Add checklist item..."
            />
            <Button size="sm" variant="outline" onClick={handleAddItem}>
              Add
            </Button>
          </div>
        </div>
      )}

      {activeTab === "documents" && (
        <div className="space-y-4">
          {!showDocForm ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowDocForm(true)}
            >
              Add Document
            </Button>
          ) : (
            <form
              onSubmit={handleAddDocument}
              className="rounded-lg border p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold">Add Document</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Name *
                  </label>
                  <input
                    type="text"
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    className="w-full rounded-md border px-3 py-1.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Category
                  </label>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="w-full rounded-md border px-3 py-1.5 text-sm"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Document URL *
                </label>
                <input
                  type="url"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  className="w-full rounded-md border px-3 py-1.5 text-sm"
                  placeholder="https://..."
                  required
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Upload to Convex file storage integration coming soon.
                  For now, paste an external URL.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  External Signing URL (optional)
                </label>
                <input
                  type="url"
                  value={docSignUrl}
                  onChange={(e) => setDocSignUrl(e.target.value)}
                  className="w-full rounded-md border px-3 py-1.5 text-sm"
                  placeholder="DocuSign or Form Simplicity link..."
                />
              </div>
              <div className="flex gap-2">
                <Button size="sm" type="submit">
                  Save Document
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() => setShowDocForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {/* Document list */}
          {documents && documents.length > 0 ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Uploaded</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc: any) => (
                  <tr key={doc._id} className="border-b">
                    <td className="px-3 py-2">
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        {doc.name}
                      </a>
                    </td>
                    <td className="px-3 py-2 capitalize">
                      {CATEGORY_LABELS[doc.category] ?? doc.category}
                    </td>
                    <td className="px-3 py-2">
                      {formatDate(doc.uploadedAt)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-600 hover:underline"
                        >
                          Download
                        </a>
                        {doc.externalSignUrl && (
                          <a
                            href={doc.externalSignUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-green-600 hover:underline"
                          >
                            Sign
                          </a>
                        )}
                        <button
                          onClick={() => removeDocument({ id: doc._id })}
                          className="text-xs text-red-500 hover:text-red-700"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">
              No documents uploaded yet.
            </p>
          )}
        </div>
      )}

      {activeTab === "timeline" && (
        <div className="space-y-3">
          {(txn.timeline ?? [])
            .slice()
            .reverse()
            .map((entry: any, idx: number) => (
              <div key={idx} className="flex gap-3 text-sm">
                <span className="text-xs text-muted-foreground shrink-0 w-36">
                  {formatDateTime(entry.timestamp)}
                </span>
                <div>
                  <span className="font-medium capitalize">
                    {entry.action.replace(/_/g, " ")}
                  </span>
                  {entry.details && (
                    <span className="text-muted-foreground ml-1">
                      -- {entry.details}
                    </span>
                  )}
                </div>
              </div>
            ))}
          {(!txn.timeline || txn.timeline.length === 0) && (
            <p className="text-sm text-muted-foreground">
              No timeline events yet.
            </p>
          )}
        </div>
      )}

      {activeTab === "notes" && (
        <div>
          {editingNotes ? (
            <div className="space-y-3">
              <textarea
                value={notesValue}
                onChange={(e) => setNotesValue(e.target.value)}
                className="w-full rounded-md border px-3 py-2 text-sm"
                rows={6}
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveNotes}>
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditingNotes(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm whitespace-pre-wrap">
                {txn.notes || (
                  <span className="text-muted-foreground">No notes yet.</span>
                )}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => {
                  setNotesValue(txn.notes ?? "");
                  setEditingNotes(true);
                }}
              >
                Edit Notes
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Delete transaction */}
      <div className="border-t pt-4">
        {!showDeleteConfirm ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDeleteConfirm(true)}
          >
            Delete Transaction
          </Button>
        ) : (
          <div className="flex gap-2 items-center">
            <span className="text-sm text-red-600">
              Are you sure? This cannot be undone.
            </span>
            <Button variant="destructive" size="sm" onClick={handleDelete}>
              Confirm Delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDeleteConfirm(false)}
            >
              Cancel
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  subtext,
  subtextClass,
}: {
  label: string;
  value: string;
  subtext?: string;
  subtextClass?: string;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
      {subtext && (
        <div className={`text-xs ${subtextClass ?? "text-muted-foreground"}`}>
          {subtext}
        </div>
      )}
    </div>
  );
}
