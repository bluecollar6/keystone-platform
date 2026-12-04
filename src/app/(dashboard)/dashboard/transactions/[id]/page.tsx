"use client";

import { useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { type Id } from "../../../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Phone,
  Calendar,
  FileText,
  Clock,
  Edit3,
  Trash2,
  Plus,
  Download,
  ExternalLink,
  ArrowRight,
  AlertCircle,
  ArrowUp,
  ArrowDown,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

const STATUS_STYLES: Record<string, string> = {
  active: "bg-info-container text-info",
  pending: "bg-warning-container text-warning",
  closed: "bg-success-container text-success",
  canceled: "bg-surface-container-highest text-on-surface-variant",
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

type Tab = "checklist" | "documents" | "timeline" | "notes";

function formatDate(ts?: number) {
  return ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "—";
}

function formatPrice(price?: number) {
  if (!price) return "—";
  if (price >= 1000000) return `$${(price / 1000000).toFixed(2)}M`;
  return `$${price.toLocaleString()}`;
}

export default function TransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const transactionId = id as Id<"transactions">;

  const txn = useAuthedQuery(api.transactions.get, { id: transactionId });
  const documents = useAuthedQuery(api.documents.listByTransaction, { transactionId });

  const router = useRouter();
  const updateStatus = useMutation(api.transactions.updateStatus);
  const updateTransaction = useMutation(api.transactions.update);
  const removeTransaction = useMutation(api.transactions.remove);
  const toggleItem = useMutation(api.transactions.toggleChecklistItem);
  const addItem = useMutation(api.transactions.addChecklistItem);
  const removeItem = useMutation(api.transactions.removeChecklistItem);
  const updateItem = useMutation(api.transactions.updateChecklistItem);
  const shiftDeadlines = useMutation(api.transactions.shiftDeadlines);
  const reorderChecklist = useMutation(api.transactions.reorderChecklist);
  const createDocument = useMutation(api.documents.create);
  const removeDocument = useMutation(api.documents.remove);

  const [activeTab, setActiveTab] = useState<Tab>("checklist");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState("");
  const [docName, setDocName] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [docCategory, setDocCategory] = useState("other");
  const [docSignUrl, setDocSignUrl] = useState("");
  const [showDocForm, setShowDocForm] = useState(false);
  const [showShiftDialog, setShowShiftDialog] = useState(false);
  const [shiftDaysValue, setShiftDaysValue] = useState("");
  const [now] = useState(() => Date.now());
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemTitleValue, setItemTitleValue] = useState("");
  const [editingClosing, setEditingClosing] = useState(false);
  const [closingValue, setClosingValue] = useState("");
  const [closingMoved, setClosingMoved] = useState(false);

  if (txn === undefined) return <p className="py-20 text-center text-on-surface-variant">Loading...</p>;

  if (txn === null) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <h1 className="font-sans text-3xl font-semibold text-on-surface">Transaction Not Found</h1>
        <Link href="/dashboard/transactions" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary">
          <ArrowLeft className="h-4 w-4" /> Back to Transactions
        </Link>
      </div>
    );
  }

  const closingDays = txn.closingDate ? Math.ceil((txn.closingDate - now) / 86400000) : null;
  const checklist = txn.checklist ?? [];

  const handleStatusAdvance = async () => {
    const next = NEXT_STATUS[txn.status];
    if (!next) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await updateStatus({ id: transactionId, status: next as any });
  };

  const handleCancel = async () => {
    if (txn.status === "closed" || txn.status === "canceled") return;
    await updateStatus({ id: transactionId, status: "canceled" });
  };

  const handleDelete = async () => {
    await removeTransaction({ id: transactionId });
    router.push("/dashboard/transactions");
  };

  const handleAddItem = async () => {
    const title = newItemTitle.trim();
    if (!title) return;
    await addItem({ transactionId, title });
    setNewItemTitle("");
  };

  const orderedChecklist = [...checklist].sort(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (a: any, b: any) => a.order - b.order,
  );

  const handleRenameItem = async (itemId: string) => {
    const title = itemTitleValue.trim();
    setEditingItemId(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const current = checklist.find((i: any) => i.id === itemId);
    if (!title || !current || current.title === title) return;
    await updateItem({ transactionId, itemId, title });
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= orderedChecklist.length) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ids = orderedChecklist.map((i: any) => i.id as string);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await reorderChecklist({ transactionId, itemIds: ids });
  };

  // Dates are entered and stored as the calendar day at UTC midnight, the
  // same way the checklist due dates on this page are.
  const handleSaveClosing = async () => {
    if (!closingValue) return;
    const next = new Date(closingValue).getTime();
    if (Number.isNaN(next)) return;
    setEditingClosing(false);
    if (next === txn.closingDate) return;
    const movedDays = txn.closingDate
      ? Math.round((next - txn.closingDate) / 86400000)
      : 0;
    await updateTransaction({ id: transactionId, closingDate: next });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hasOpenDeadlines = checklist.some((i: any) => i.dueDate && !i.completed);
    if (movedDays !== 0 && hasOpenDeadlines) {
      setShiftDaysValue(String(movedDays));
      setClosingMoved(true);
      setActiveTab("checklist");
      setShowShiftDialog(true);
    }
  };

  const handleSaveNotes = async () => {
    await updateTransaction({ id: transactionId, notes: notesValue });
    setEditingNotes(false);
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName || !docUrl) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await createDocument({ transactionId, name: docName, url: docUrl, category: docCategory as any, externalSignUrl: docSignUrl || undefined });
    setDocName(""); setDocUrl(""); setDocCategory("other"); setDocSignUrl(""); setShowDocForm(false);
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getItemStyle = (item: any) => {
    if (item.completed) return "line-through text-on-surface-variant";
    if (item.dueDate && item.dueDate < now) return "text-error font-medium";
    if (item.dueDate && item.dueDate < now + 3 * 86400000) return "text-warning";
    return "text-on-surface";
  };

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "checklist", label: "Checklist", count: checklist.length },
    { key: "documents", label: "Documents", count: documents?.length ?? 0 },
    { key: "timeline", label: "Timeline" },
    { key: "notes", label: "Notes" },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      {/* Back nav */}
      <Link href="/dashboard/transactions" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Transactions
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* ─── Left Column ─── */}
        <div className="min-w-0 lg:col-span-8 space-y-8">
          {/* Header */}
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className={`rounded-md px-3 py-1 text-[10px] font-semibold  tracking-normal ${STATUS_STYLES[txn.status] ?? ""}`}>
                {txn.status}
              </span>
              <span className="text-xs font-medium text-on-surface-variant capitalize">{txn.type} Transaction</span>
            </div>
            <h1 className="font-sans text-2xl font-semibold text-on-surface">{txn.propertyAddress}</h1>
            <div className="mt-2 font-sans tabular-nums text-3xl font-semibold text-primary">{formatPrice(txn.price)}</div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-xl bg-surface-container-low p-6">
              <p className="text-xs font-medium text-on-surface-variant">Closing</p>
              <p className={`mt-2 font-sans tabular-nums text-3xl font-semibold ${closingDays !== null && closingDays < 7 ? "text-error" : closingDays !== null && closingDays < 30 ? "text-warning" : "text-on-surface"}`}>
                {closingDays !== null ? (closingDays < 0 ? `${Math.abs(closingDays)}d Overdue` : closingDays === 0 ? "Today" : `${closingDays} Days`) : "—"}
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">{formatDate(txn.closingDate)}</p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-6">
              <p className="text-xs font-medium text-on-surface-variant">Progress</p>
              <p className="mt-2 font-sans tabular-nums text-3xl font-semibold text-primary">{txn.progressPercent ?? 0}%</p>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <p className="mt-1 text-xs text-on-surface-variant">{checklist.filter((i: any) => i.completed).length}/{checklist.length} items</p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-6">
              <p className="text-xs font-medium text-on-surface-variant">Overdue Items</p>
              <p className={`mt-2 font-sans tabular-nums text-3xl font-semibold ${(txn.overdueCount ?? 0) > 0 ? "text-error" : "text-on-surface"}`}>{txn.overdueCount ?? 0}</p>
            </div>
          </div>

          {/* Progress bar */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm mb-2">
              <span className="text-xs font-medium text-on-surface-variant">Completion</span>
              <span className="font-semibold text-primary">{txn.progressPercent ?? 0}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-md bg-surface-container-high">
              <div className="h-full rounded-md bg-primary transition-all" style={{ width: `${txn.progressPercent ?? 0}%` }} />
            </div>
          </div>

          {/* Tab nav */}
          <div className="flex gap-8 border-b border-border">
            {tabs.map((tab) => (
              <button key={tab.key} type="button" onClick={() => setActiveTab(tab.key)}
                className={`pb-4 text-sm font-medium tracking-wide transition-colors ${activeTab === tab.key ? "border-b-2 border-primary font-semibold text-primary" : "text-on-surface-variant hover:text-primary"}`}>
                {tab.label}{tab.count !== undefined ? ` (${tab.count})` : ""}
              </button>
            ))}
          </div>

          {/* ─── Checklist Tab ─── */}
          {activeTab === "checklist" && (
            <div className="space-y-3">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {txn.closingDate && checklist.some((i: any) => i.dueDate) && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setShowShiftDialog(true)} className="rounded-md text-xs text-primary gap-1">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.5} /> Shift Deadlines
                  </Button>
                  <Dialog open={showShiftDialog} onOpenChange={(open) => { setShowShiftDialog(open); if (!open) setClosingMoved(false); }}>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Shift Deadlines</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 py-4">
                        {closingMoved && (
                          <p className="text-sm text-on-surface">
                            The closing date moved by {shiftDaysValue} days. Move the open deadlines by the same amount? Check each date afterwards; nothing is calculated from the contract.
                          </p>
                        )}
                        <p className="text-sm text-on-surface-variant">
                          Enter the number of days to shift all uncompleted deadlines. Use a negative number to shift earlier.
                        </p>
                        <Input
                          type="number"
                          value={shiftDaysValue}
                          onChange={(e) => setShiftDaysValue(e.target.value)}
                          placeholder="e.g. 7 or -3"
                          className="rounded-xl border-outline-variant/30"
                        />
                      </div>
                      <DialogFooter>
                        <DialogClose>
                          <Button variant="ghost" className="rounded-md">Cancel</Button>
                        </DialogClose>
                        <Button
                          onClick={() => {
                            const days = parseInt(shiftDaysValue);
                            if (!isNaN(days)) {
                              shiftDeadlines({ transactionId, shiftDays: days });
                            }
                            setShiftDaysValue("");
                            setClosingMoved(false);
                            setShowShiftDialog(false);
                          }}
                          disabled={!shiftDaysValue || isNaN(parseInt(shiftDaysValue))}
                          className="rounded-md bg-primary text-on-primary"
                        >
                          Shift Deadlines
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </>
              )}

              {orderedChecklist
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                .map((item: any, index: number) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-container-lowest px-5 py-4 transition-colors hover:bg-surface-container-low/50">
                    <Checkbox
                      id={`cl-${item.id}`}
                      checked={item.completed}
                      onCheckedChange={() => toggleItem({ transactionId, itemId: item.id })}
                      className="shrink-0"
                    />
                    {editingItemId === item.id ? (
                      <Input
                        autoFocus
                        aria-label="Checklist item name"
                        value={itemTitleValue}
                        onChange={(e) => setItemTitleValue(e.target.value)}
                        onBlur={() => handleRenameItem(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { e.preventDefault(); handleRenameItem(item.id); }
                          if (e.key === "Escape") setEditingItemId(null);
                        }}
                        className="min-w-40 flex-1 rounded-lg text-sm"
                      />
                    ) : (
                      <button
                        type="button"
                        title="Click to rename"
                        onClick={() => { setItemTitleValue(item.title); setEditingItemId(item.id); }}
                        className={`min-w-40 flex-1 text-left text-sm ${getItemStyle(item)}`}
                      >
                        {item.title}
                      </button>
                    )}
                    {item.dueDate && (
                      <span className={`text-xs font-medium ${!item.completed && item.dueDate < now ? "text-error" : !item.completed && item.dueDate < now + 3 * 86400000 ? "text-warning" : "text-on-surface-variant"}`}>
                        {formatDate(item.dueDate)}
                      </span>
                    )}
                    <Input type="date" value={item.dueDate ? new Date(item.dueDate).toISOString().split("T")[0] : ""}
                      onChange={(e) => updateItem({ transactionId, itemId: item.id, dueDate: e.target.value ? new Date(e.target.value).getTime() : undefined })}
                      className="w-28 rounded-lg border-border bg-surface-container-low text-xs" />
                    <Button variant="ghost" size="sm" aria-label={`Move ${item.title} up`} disabled={index === 0} onClick={() => handleMoveItem(index, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`Move ${item.title} down`} disabled={index === orderedChecklist.length - 1} onClick={() => handleMoveItem(index, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`Remove ${item.title}`} onClick={() => removeItem({ transactionId, itemId: item.id })} className="text-error/60 hover:text-error">
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Button>
                  </div>
                ))}

              <div className="flex gap-2 mt-4">
                <Input type="text" value={newItemTitle} onChange={(e) => setNewItemTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddItem(); } }}
                  placeholder="Add checklist item..." className="flex-1 rounded-xl border-outline-variant/30 bg-surface-container-lowest" />
                <Button size="sm" variant="ghost" onClick={handleAddItem} className="rounded-xl text-primary gap-1">
                  <Plus className="h-4 w-4" strokeWidth={1.5} /> Add
                </Button>
              </div>
            </div>
          )}

          {/* ─── Documents Tab ─── */}
          {activeTab === "documents" && (
            <div className="space-y-4">
              {!showDocForm ? (
                <Button size="sm" variant="ghost" onClick={() => setShowDocForm(true)} className="rounded-md gap-1 text-primary">
                  <Plus className="h-4 w-4" strokeWidth={1.5} /> Add Document
                </Button>
              ) : (
                <form onSubmit={handleAddDocument} className="rounded-xl border border-border bg-surface-container-lowest p-6 space-y-4">
                  <p className="text-xs font-medium text-on-surface-variant">Add Document</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><Label className="text-xs font-medium text-on-surface-variant mb-1 block">Name *</Label><Input type="text" value={docName} onChange={(e) => setDocName(e.target.value)} required className="rounded-xl border-outline-variant/30" /></div>
                    <div><Label className="text-xs font-medium text-on-surface-variant mb-1 block">Category</Label>
                      <Select value={docCategory} onValueChange={(v) => v !== null && setDocCategory(v)}>
                        <SelectTrigger className="rounded-xl border-outline-variant/30"><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(CATEGORY_LABELS).map(([val, label]) => <SelectItem key={val} value={val}>{label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div><Label className="text-xs font-medium text-on-surface-variant mb-1 block">URL *</Label><Input type="url" value={docUrl} onChange={(e) => setDocUrl(e.target.value)} required placeholder="https://..." className="rounded-xl border-outline-variant/30" /></div>
                  <div><Label className="text-xs font-medium text-on-surface-variant mb-1 block">Signing URL (optional)</Label><Input type="url" value={docSignUrl} onChange={(e) => setDocSignUrl(e.target.value)} placeholder="DocuSign link..." className="rounded-xl border-outline-variant/30" /></div>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" className="rounded-md bg-primary text-on-primary">Save</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setShowDocForm(false)} className="rounded-md">Cancel</Button>
                  </div>
                </form>
              )}

              {documents && documents.length > 0 ? (
                <div className="space-y-2">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {documents.map((doc: any) => (
                    <div key={doc._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-container-lowest px-5 py-4">
                      <div className="flex items-center gap-3">
                        <FileText className="h-5 w-5 text-primary" strokeWidth={1.5} />
                        <div>
                          <p className="text-sm font-semibold text-on-surface">{doc.name}</p>
                          <p className="text-xs font-medium text-on-surface-variant">{CATEGORY_LABELS[doc.category] ?? doc.category} · {formatDate(doc.uploadedAt)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <a href={doc.url} target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-primary hover:bg-surface-container-high"><Download className="h-4 w-4" strokeWidth={1.5} /></a>
                        {doc.externalSignUrl && <a href={doc.externalSignUrl} target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-success hover:bg-surface-container-high"><ExternalLink className="h-4 w-4" strokeWidth={1.5} /></a>}
                        <Button variant="ghost" size="sm" onClick={() => removeDocument({ id: doc._id })} className="rounded-md p-2 text-error/60 hover:text-error"><Trash2 className="h-4 w-4" strokeWidth={1.5} /></Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-on-surface-variant">No documents uploaded yet.</p>
              )}
            </div>
          )}

          {/* ─── Timeline Tab ─── */}
          {activeTab === "timeline" && (
            <div className="relative space-y-0 before:absolute before:left-[1.125rem] before:top-4 before:bottom-4 before:w-px before:bg-outline-variant/30">
              {(txn.timeline ?? []).slice().reverse().map(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (entry: any, idx: number) => (
                  <div key={idx} className="relative flex gap-6 pb-6 items-start">
                    <div className="z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface-container-highest text-primary shadow-sm">
                      <Clock className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm font-semibold text-on-surface capitalize">{entry.action.replace(/_/g, " ")}</p>
                        <span className="text-xs font-medium text-on-surface-variant">{new Date(entry.timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                      </div>
                      {entry.details && <p className="mt-1 text-xs text-on-surface-variant">{entry.details}</p>}
                    </div>
                  </div>
                )
              )}
              {(!txn.timeline || txn.timeline.length === 0) && (
                <p className="py-8 text-center text-sm text-on-surface-variant">No timeline events yet.</p>
              )}
            </div>
          )}

          {/* ─── Notes Tab ─── */}
          {activeTab === "notes" && (
            <div>
              {editingNotes ? (
                <div className="space-y-3">
                  <Textarea value={notesValue} onChange={(e) => setNotesValue(e.target.value)} rows={6} className="rounded-xl border-outline-variant/30 bg-surface-container-lowest" />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleSaveNotes} className="rounded-md bg-primary text-on-primary">Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingNotes(false)} className="rounded-md">Cancel</Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-surface-container-lowest p-6">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-on-surface">
                    {txn.notes || <span className="text-on-surface-variant ">No notes yet.</span>}
                  </p>
                  <Button size="sm" variant="ghost" className="mt-4 rounded-md gap-1 text-primary"
                    onClick={() => { setNotesValue(txn.notes ?? ""); setEditingNotes(true); }}>
                    <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} /> Edit Notes
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ─── Right Sidebar ─── */}
        <div className="min-w-0 lg:col-span-4 space-y-6">
          {/* Contact */}
          <div className="rounded-xl bg-surface-container p-6 shadow-none">
            <p className="text-xs font-medium text-on-surface-variant mb-4">Client</p>
            <Link href={`/dashboard/contacts/${txn.contactId}`} className="flex items-center gap-3 group">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface-container-high text-sm font-semibold text-on-surface-variant">
                {txn.contactName?.split(" ").map((w: string) => w[0]).join("").slice(0, 2)}
              </div>
              <div>
                <p className="font-semibold text-on-surface group-hover:text-primary transition-colors">{txn.contactName}</p>
                <p className="text-xs text-on-surface-variant">{txn.contactEmail}</p>
              </div>
            </Link>
            {txn.contactPhone && (
              <div className="mt-3 flex items-center gap-2 text-on-surface-variant">
                <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="text-sm">{txn.contactPhone}</span>
              </div>
            )}
          </div>

          {/* Status Actions */}
          <div className="rounded-xl bg-surface-container-low p-6 space-y-3">
            <p className="text-xs font-medium text-on-surface-variant mb-2">Actions</p>
            {NEXT_STATUS[txn.status] && (
              <Button onClick={handleStatusAdvance} className="w-full rounded-md bg-primary text-on-primary gap-2">
                Move to {NEXT_STATUS[txn.status]} <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Button>
            )}
            {txn.status !== "closed" && txn.status !== "canceled" && (
              <Button variant="ghost" onClick={handleCancel} className="w-full rounded-md text-error gap-2">
                <AlertCircle className="h-4 w-4" strokeWidth={1.5} /> Cancel Transaction
              </Button>
            )}
          </div>

          {/* Quick info */}
          <div className="rounded-xl bg-surface-container-low p-6 space-y-4">
            <div>
              <p className="text-[10px] font-semibold  tracking-normal text-on-surface-variant mb-1">Type</p>
              <p className="text-sm font-sans  text-primary capitalize">{txn.type}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold  tracking-normal text-on-surface-variant mb-1">Closing Date</p>
              {editingClosing ? (
                <div className="space-y-2">
                  <Input type="date" aria-label="Closing date" value={closingValue} onChange={(e) => setClosingValue(e.target.value)} className="rounded-lg text-sm" />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleSaveClosing} disabled={!closingValue} className="rounded-md bg-primary text-on-primary">Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingClosing(false)} className="rounded-md">Cancel</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{txn.closingDate ? new Date(txn.closingDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—"}</p>
                  <Button size="sm" variant="ghost" className="rounded-md gap-1 text-primary"
                    onClick={() => { setClosingValue(txn.closingDate ? new Date(txn.closingDate).toISOString().split("T")[0] : ""); setEditingClosing(true); }}>
                    <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} /> {txn.closingDate ? "Change" : "Set date"}
                  </Button>
                </div>
              )}
            </div>
            <div>
              <p className="text-[10px] font-semibold  tracking-normal text-on-surface-variant mb-1">Created</p>
              <p className="text-sm font-medium">{new Date(txn.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>
            </div>
          </div>

          {/* Delete */}
          <div className="rounded-xl border border-border p-6">
            <p className="text-xs font-medium text-on-surface-variant mb-3">Danger Zone</p>
            {!showDeleteConfirm ? (
              <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(true)} className="w-full justify-start gap-2 rounded-lg text-sm text-error">
                <Trash2 className="h-4 w-4" strokeWidth={1.5} /> Delete Transaction
              </Button>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-error">This cannot be undone.</p>
                <div className="flex gap-2">
                  <Button variant="destructive" size="sm" onClick={handleDelete} className="flex-1 rounded-lg">Confirm</Button>
                  <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(false)} className="flex-1 rounded-lg">Cancel</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
