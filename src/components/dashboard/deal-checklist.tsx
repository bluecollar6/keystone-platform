"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { ArrowDown, ArrowUp, Calendar, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRun } from "@/hooks/use-run";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dayOf, daysUntil, dealDate, notDone } from "@/lib/deal-words";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { CHECKLIST_MAX, DEAL_LIMITS, DEAL_MESSAGES, isLate, shiftProblem } from "../../../convex/lib/deals";

export type ChecklistItem = { id: string; title: string; dueDate?: number; completed: boolean };

const NOT_SAVED = notDone("That was not saved.");

/**
 * A deal's checklist: tick, rename, date, order, add and remove. Every date is the agent's own; nothing here is worked
 * out from a contract. On a finished deal (`open` false) nothing is called late.
 */
export function DealChecklist({
  dealId,
  items,
  open,
  today,
  canEdit,
  onMoveDates,
}: {
  dealId: Id<"transactions">;
  items: ChecklistItem[];
  open: boolean;
  today: string;
  canEdit: boolean;
  onMoveDates: () => void;
}) {
  const add = useMutation(api.transactions.addChecklistItem);
  const removeItem = useMutation(api.transactions.removeChecklistItem);
  const reorder = useMutation(api.transactions.reorderChecklist);
  const { busy, run } = useRun();
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [removing, setRemoving] = useState<ChecklistItem | null>(null);
  const full = items.length >= CHECKLIST_MAX;

  async function addItem(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setProblem(DEAL_MESSAGES.itemMissing);
      document.getElementById("deal-add-item")?.focus();
      return;
    }
    setProblem("");
    if (await run(() => add({ transactionId: dealId, title }), NOT_SAVED)) setTitle("");
  }

  function move(index: number, by: -1 | 1) {
    const ids = items.map((item) => item.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    void run(() => reorder({ transactionId: dealId, itemIds: ids }), NOT_SAVED);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          A starting list. Change it to fit this deal; it does not say what the law or the contract requires.
          {canEdit ? " Click an item's name to change it." : ""}
        </p>
        {canEdit && items.some((item) => !item.completed && item.dueDate !== undefined) ? (
          <Button type="button" variant="outline" size="sm" onClick={onMoveDates}>
            <Calendar className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" /> Move open dates
          </Button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">Nothing on this checklist{canEdit ? " yet. Add the first item below." : "."}</p>
      ) : (
        <ul aria-label="Checklist" className="space-y-2">
          {items.map((item, index) => (
            <Item key={item.id} dealId={dealId} item={item} open={open} today={today} canEdit={canEdit}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={index === 0 ? `${item.title} is already first` : `Move ${item.title} up`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={index === items.length - 1 ? `${item.title} is already last` : `Move ${item.title} down`}
                disabled={index === items.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </Button>
              <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${item.title}`} onClick={() => setRemoving(item)}>
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </Item>
          ))}
        </ul>
      )}

      {canEdit ? (
        <form onSubmit={(event) => void addItem(event)} className="border-t border-border pt-4">
          <Label htmlFor="deal-add-item">Add an item at the end</Label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id="deal-add-item"
              className="min-w-0 flex-1"
              maxLength={DEAL_LIMITS.item}
              value={title}
              disabled={full}
              onChange={(event) => setTitle(event.target.value)}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem || full ? "deal-add-item-said" : undefined}
            />
            <Button type="submit" variant="outline" disabled={full || busy}>
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Add
            </Button>
          </div>
          {problem || full ? (
            <p id="deal-add-item-said" className={`mt-1.5 text-sm ${full ? "text-muted-foreground" : "text-error"}`}>
              {full ? DEAL_MESSAGES.checklistFull : problem}
            </p>
          ) : null}
        </form>
      ) : null}

      <AlertDialog open={removing !== null} onOpenChange={(next) => (next || busy ? undefined : setRemoving(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this item?</AlertDialogTitle>
            <AlertDialogDescription className="min-w-0 max-w-full break-words">&ldquo;{removing?.title}&rdquo; goes from this deal&rsquo;s checklist, with its date.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={busy}>
              Keep it
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (!removing) return;
                void run(() => removeItem({ transactionId: dealId, itemId: removing.id }), notDone("The item was not removed.")).then(() =>
                  setRemoving(null),
                );
              }}
            >
              {busy ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Item({
  dealId,
  item,
  open,
  today,
  canEdit,
  children,
}: {
  dealId: Id<"transactions">;
  item: ChecklistItem;
  open: boolean;
  today: string;
  canEdit: boolean;
  /** The order and remove buttons, shown to people who can edit. */
  children: React.ReactNode;
}) {
  const toggle = useMutation(api.transactions.toggleChecklistItem);
  const update = useMutation(api.transactions.updateChecklistItem);
  const { run } = useRun();
  const [name, setName] = useState<string | null>(null);

  const late = open && isLate(item, today);
  const dueToday = open && !item.completed && item.dueDate !== undefined && daysUntil(today, item.dueDate) === 0;
  const words = item.completed ? "text-muted-foreground line-through" : "text-foreground";

  function rename() {
    const title = name?.trim();
    setName(null);
    if (title && title !== item.title) void run(() => update({ transactionId: dealId, itemId: item.id, title }), NOT_SAVED);
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-4 py-3">
      <Checkbox
        aria-label={item.title}
        checked={item.completed}
        disabled={!canEdit}
        onCheckedChange={() => void run(() => toggle({ transactionId: dealId, itemId: item.id }), NOT_SAVED)}
      />
      {name !== null ? (
        <Input
          autoFocus
          aria-label="Checklist item name"
          className="min-w-40 flex-1"
          maxLength={DEAL_LIMITS.item}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              rename();
            }
            if (event.key === "Escape") setName(null);
          }}
        />
      ) : canEdit ? (
        <button
          type="button"
          title="Click to rename"
          onClick={() => setName(item.title)}
          className={`min-h-10 min-w-40 flex-1 break-words text-left text-sm ${words}`}
        >
          {item.title}
        </button>
      ) : (
        <span className={`min-w-40 flex-1 break-words py-2 text-sm ${words}`}>{item.title}</span>
      )}
      {late ? (
        <span className="inline-flex h-6 items-center rounded-md bg-error-container px-2 text-xs font-medium text-error">Late</span>
      ) : dueToday ? (
        <span className="inline-flex h-6 items-center rounded-md bg-warning-container px-2 text-xs font-medium text-warning">Today</span>
      ) : null}
      {canEdit ? (
        <>
          <ItemDate
            title={item.title}
            dueDate={item.dueDate}
            onSave={(dueDate) =>
              run(
                () => update({ transactionId: dealId, itemId: item.id, ...(dueDate === undefined ? { clearDueDate: true } : { dueDate }) }),
                NOT_SAVED,
              )
            }
          />
          <div className="flex items-center">{children}</div>
        </>
      ) : item.dueDate !== undefined ? (
        <span className="text-sm text-muted-foreground">{dealDate(item.dueDate)}</span>
      ) : null}
    </li>
  );
}

/**
 * An item's date. Saved when the agent leaves the box, so a date half typed, or a box emptied on the way to another
 * date, never saves or clears anything by itself.
 */
function ItemDate({
  title,
  dueDate,
  onSave,
}: {
  title: string;
  dueDate: number | undefined;
  onSave: (dueDate: number | undefined) => Promise<boolean>;
}) {
  const saved = dueDate === undefined ? "" : dayOf(dueDate);
  // What is typed and not saved yet; null shows the saved date.
  const [typed, setTyped] = useState<string | null>(null);

  async function leave(box: HTMLInputElement) {
    // "badInput" is a date only partly typed: put the saved one back.
    if (typed === null || typed === saved || box.validity.badInput || (typed !== "" && !box.validity.valid)) {
      box.value = saved;
      setTyped(null);
      return;
    }
    await onSave(typed ? Date.parse(typed) : undefined);
    setTyped(null);
  }

  return (
    <Input
      type="date"
      aria-label={`Date for ${title}`}
      className="w-40"
      min="2000-01-01"
      max="2100-12-31"
      value={typed ?? saved}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={(event) => void leave(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

/** Move every open date by the same number of days: asked by the agent, or offered after the closing date moved. */
export function MoveDatesDialog({
  dealId,
  items,
  movedBy,
  onClose,
}: {
  dealId: Id<"transactions">;
  items: ChecklistItem[];
  /** How many days the closing date has just moved, when that is why this opened. */
  movedBy?: number;
  onClose: () => void;
}) {
  const shift = useMutation(api.transactions.shiftDeadlines);
  const { busy, run } = useRun();
  const [typed, setTyped] = useState(movedBy === undefined ? "" : String(movedBy));
  const [problem, setProblem] = useState("");

  async function move(event: FormEvent) {
    event.preventDefault();
    const days = /^[+-]?\d+$/.test(typed.trim()) ? Number(typed) : 0;
    const wrong = shiftProblem(items, days);
    if (wrong) {
      setProblem(wrong);
      document.getElementById("deal-move-days")?.focus();
      return;
    }
    if (await run(() => shift({ transactionId: dealId, shiftDays: days }), notDone("The dates were not moved."))) {
      toast.success("Open dates moved. Check each one.");
      onClose();
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || busy ? undefined : onClose())}>
      <DialogContent>
        <form onSubmit={(event) => void move(event)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Move the open dates</DialogTitle>
            <DialogDescription>
              {movedBy === undefined
                ? "Every date on an item not ticked yet moves by the same number of days."
                : `The closing date moved by ${Math.abs(movedBy)} day${Math.abs(movedBy) === 1 ? "" : "s"}. Move the open dates by the same amount?`}{" "}
              Check each date afterwards; nothing is worked out from the contract.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="deal-move-days">Days</Label>
            <Input
              id="deal-move-days"
              className="mt-1.5 w-28"
              maxLength={5}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? "deal-move-problem deal-move-hint" : "deal-move-hint"}
            />
            {problem ? (
              <p id="deal-move-problem" className="mt-1.5 text-sm text-error">
                {problem}
              </p>
            ) : null}
            <p id="deal-move-hint" className="mt-1.5 text-xs text-muted-foreground">
              7 moves them a week later. -7 moves them a week earlier.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Leave them
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Moving…" : "Move the dates"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
