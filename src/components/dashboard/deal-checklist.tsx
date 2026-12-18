"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { ArrowDown, ArrowUp, Calendar, Plus, Trash2 } from "lucide-react";
import { useInTurn } from "@/hooks/use-in-turn";
import { useRun } from "@/hooks/use-run";
import { unsavedLines, useReportUnsaved, useUnsaved, type ReportUnsaved } from "@/hooks/use-unsaved";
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

/**
 * `closing`: the line that stands for the closing. Its `dueDate` is the deal's closing date, and `ownDate` a date of its
 * own that a deal made before could have, which is no longer used.
 */
export type ChecklistItem = { id: string; title: string; dueDate?: number; completed: boolean; closing?: boolean; ownDate?: number };

const NOT_SAVED = notDone("That was not saved.");
/** Said under a date box left with a date that is not whole: the one before is put back. */
export const NOT_WHOLE = "That is not a whole date, so nothing was changed. Type the month, day and year, for example 03/15/2027.";
/** How long "Saved" stays under a date that was saved. */
const SAVED_SHOWN_MS = 4000;
/** Enter pressed twice is one item: this long after one is sent, an empty box is not a mistake to point out. */
const TWICE_MS = 1_000;
/** Whether two names are the same item to a person. */
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A deal's checklist: tick, rename, date, order, add and remove. Every date is the agent's own; nothing here is worked
 * out from a contract. On a finished deal (`open` false) nothing is called late.
 */
export function DealChecklist({
  dealId,
  items,
  open,
  today,
  closingDate,
  canEdit,
  onMoveDates,
  onClosingDate,
  onUnsaved,
}: {
  dealId: Id<"transactions">;
  items: ChecklistItem[];
  open: boolean;
  today: string;
  /** The deal's closing date, on an open deal: an open date after it is said beside its own line. */
  closingDate?: number;
  canEdit: boolean;
  onMoveDates: () => void;
  /**
   * Changes the deal's closing date, from the closing line's date box, over `from`: the closing date shown when typing
   * began. Throws when it is not saved.
   */
  onClosingDate?: (dueDate: number | undefined, from: number | undefined) => Promise<void>;
  onUnsaved: ReportUnsaved;
}) {
  const add = useMutation(api.transactions.addChecklistItem);
  const removeItem = useMutation(api.transactions.removeChecklistItem);
  const reorder = useMutation(api.transactions.reorderChecklist);
  const { busy, run } = useRun();
  const [title, setTitle] = useState("");
  const boxed = useRef(title);
  useEffect(() => {
    boxed.current = title;
  }, [title]);
  const [problem, setProblem] = useState("");
  // Items sent and not on the list yet, and those that were refused: the box is free for the next one meanwhile.
  const addInTurn = useInTurn();
  const [adding, setAdding] = useState<{ key: number; title: string; refused?: true }[]>([]);
  const addKey = useRef(0);
  const addedAt = useRef(0);
  // The refused one put back in the box: what is sent from there next stands for it, however it was changed.
  const back = useRef<number | null>(null);
  const [removing, setRemoving] = useState<ChecklistItem | null>(null);
  const full = items.length >= CHECKLIST_MAX;
  // Names being changed, by item: kept here, so one whose item is removed somewhere else is not lost with it.
  // And dates, under the item's id and DATE_PART. A date goes with its item: there is nothing left to put it on.
  const [names, reportName] = useUnsaved();
  const kept = Object.entries(names).filter(([part]) => !part.endsWith(DATE_PART) || items.some((item) => `${item.id}${DATE_PART}` === part));
  const orphans = kept.filter(([part]) => !part.endsWith(DATE_PART) && !items.some((item) => item.id === part));
  useReportUnsaved(
    onUnsaved,
    "checklist",
    "Checklist",
    unsavedLines([
      ...adding.filter((one) => one.title !== title).map((one): [string, string] => ["New item", one.title]),
      ["New item", title],
      ...kept.map(([part, one]): [string, string] => [`New ${part.endsWith(DATE_PART) ? "date" : "name"} for “${one.label}”`, one.words]),
    ]),
    // All of it sent already: nothing in the box, nothing refused, no name or date open.
    !title.trim() && adding.every((one) => !one.refused) && kept.every(([, one]) => one.sending),
  );

  async function addItem(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      if (Date.now() - addedAt.current < TWICE_MS) return;
      setProblem(DEAL_MESSAGES.itemMissing);
      document.getElementById("deal-add-item")?.focus();
      return;
    }
    setProblem("");
    setTitle("");
    const key = ++addKey.current;
    addedAt.current = Date.now();
    // Sent again: it is no longer one that was not added.
    const again = back.current;
    back.current = null;
    setAdding((all) => [...all.filter((one) => !one.refused || (one.key !== again && !same(one.title, title))), { key, title }]);
    const saved = await addInTurn(() => add({ transactionId: dealId, title }), notDone(`“${title.trim()}” was not added.`));
    setAdding((all) => (saved ? all.filter((one) => one.key !== key) : all.map((one) => (one.key === key ? { ...one, refused: true } : one))));
    // Back in the box to try again, unless the next one is being typed there.
    if (!saved && !boxed.current.trim()) {
      back.current = key;
      setTitle(title);
    }
  }
  const named = (some: typeof adding) => some.map((one) => `“${one.title.trim()}”`).join(", ");
  const onTheWay = named(adding.filter((one) => !one.refused));
  const notAdded = adding.filter((one) => one.refused);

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
        {/* The closing line's date is the deal's closing date, which these do not move. */}
        {canEdit && items.some((item) => !item.closing && !item.completed && item.dueDate !== undefined) ? (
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
            <Item
              key={item.id}
              dealId={dealId}
              item={item}
              open={open}
              today={today}
              closingDate={closingDate}
              canEdit={canEdit}
              onClosingDate={onClosingDate}
              onUnsaved={reportName}
            >
              {(name) => (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-11 min-w-11"
                    aria-label={index === 0 ? `${name} is already first` : `Move ${name} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-11 min-w-11"
                    aria-label={index === items.length - 1 ? `${name} is already last` : `Move ${name} down`}
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="min-h-11 min-w-11" aria-label={`Remove ${name}`} onClick={() => setRemoving({ ...item, title: name })}>
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </Button>
                </>
              )}
            </Item>
          ))}
        </ul>
      )}

      {/* Someone who can only look cannot add it: the page shows them the words. */}
      {(canEdit ? orphans : []).map(([id, { label, words }]) => (
        <div key={id} role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm">
          <p className="min-w-0 break-words">
            “{label}” was removed somewhere else while you were changing its name. You typed: “{words}”. To keep it, add it as a new item.
          </p>
          <Button type="button" variant="outline" size="sm" aria-label={`Close the note about ${label}`} onClick={() => reportName(id, label, "")}>
            Close
          </Button>
        </div>
      ))}

      {canEdit ? (
        <form onSubmit={(event) => void addItem(event)} className="border-t border-border pt-4">
          <Label htmlFor="deal-add-item">Add an item at the end</Label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id="deal-add-item"
              className="min-w-0 flex-1"
              maxLength={DEAL_LIMITS.item}
              value={title}
              // With something in it, it stays open on a full list: the words can be copied or cleared.
              disabled={full && !title}
              onChange={(event) => {
                setTitle(event.target.value);
                setProblem("");
                // Emptied: what is typed next is another item.
                if (!event.target.value) back.current = null;
              }}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem || full ? "deal-add-item-said" : undefined}
            />
            <Button type="submit" variant="outline" disabled={full}>
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Add
            </Button>
          </div>
          {problem || full ? (
            <p id="deal-add-item-said" className={`mt-1.5 text-sm ${full ? "text-muted-foreground" : "text-error"}`}>
              {full ? DEAL_MESSAGES.checklistFull : problem}
            </p>
          ) : null}
          <div role="status" className="text-sm">
            {onTheWay ? <p className="mt-1.5 break-words text-muted-foreground">Adding {onTheWay}…</p> : null}
            {notAdded.length > 0 ? (
              <p className="mt-1.5 break-words text-error">
                Not added: {named(notAdded)}. Add {notAdded.length > 1 ? "them" : "it"} again.
              </p>
            ) : null}
          </div>
          {notAdded.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => setAdding((all) => all.filter((one) => !one.refused))}>
              Hide this
            </Button>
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
                void run(() => removeItem({ transactionId: dealId, itemId: removing.id }), notDone("The item was not removed.")).then((removed) => {
                  // Removed here, with whatever was typed in its name.
                  if (removed) reportName(removing.id, removing.title, "");
                  setRemoving(null);
                });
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
  closingDate,
  canEdit,
  onClosingDate,
  onUnsaved,
  children,
}: {
  dealId: Id<"transactions">;
  item: ChecklistItem;
  open: boolean;
  today: string;
  /** The deal's closing date, on an open deal. */
  closingDate?: number;
  canEdit: boolean;
  onClosingDate?: (dueDate: number | undefined, from: number | undefined) => Promise<void>;
  onUnsaved: ReportUnsaved;
  /** The order and remove buttons, shown to people who can edit, given the name the row shows. */
  children: (name: string) => React.ReactNode;
}) {
  const toggle = useMutation(api.transactions.toggleChecklistItem);
  const update = useMutation(api.transactions.updateChecklistItem);
  const { run } = useRun();
  const inTurn = useInTurn();
  // How many of its names and dates are waiting or being saved.
  const [waiting, setWaiting] = useState(0);
  const [name, setName] = useState<string | null>(null);
  // The name on its way to being saved, shown meanwhile; and whether the one in the box was refused.
  const [sent, setSent] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  // Whether the box takes the keyboard as it opens: not when it comes back by itself and the agent is somewhere else.
  const [takesKeys, setTakesKeys] = useState(true);
  const renames = useRef(0);
  const typing = useRef(false);
  useEffect(() => {
    typing.current = name !== null;
  }, [name]);
  const shown = sent ?? item.title;
  const unsaved = (name ?? sent ?? "").trim();
  useReportUnsaved(onUnsaved, item.id, item.title, unsaved === item.title ? "" : unsaved, name === null);

  const late = open && isLate(item, today);
  const dueToday = open && !item.completed && item.dueDate !== undefined && daysUntil(today, item.dueDate) === 0;
  const words = item.completed ? "text-muted-foreground line-through" : "text-foreground";

  async function save(change: { title: string } | { dueDate: number } | { clearDueDate: true }) {
    setWaiting((now) => now + 1);
    const saved = await inTurn(() => update({ transactionId: dealId, itemId: item.id, ...change }), NOT_SAVED);
    setWaiting((now) => now - 1);
    return saved;
  }
  /** The deal's closing date set, over `from`, the one shown (none when the deal has none). */
  async function saveClosing(dueDate: number | undefined, from: number | undefined) {
    if (!onClosingDate) return false;
    const changeClosing = onClosingDate;
    setWaiting((now) => now + 1);
    const saved = await inTurn(() => changeClosing(dueDate, from), NOT_SAVED);
    setWaiting((now) => now - 1);
    return saved;
  }
  /** The closing line's date is the deal's closing date. `from`: what the box showed when typing began. */
  async function saveDate(dueDate: number | undefined, from: number | undefined) {
    if (!item.closing || !onClosingDate) return save(dueDate === undefined ? { clearDueDate: true } : { dueDate });
    return saveClosing(dueDate, from);
  }

  function change(next: string | null) {
    setRefused(false);
    setTakesKeys(true);
    setName(next);
  }

  async function rename() {
    const title = name?.trim();
    change(null);
    if (!title || title === shown) return;
    const nth = ++renames.current;
    setSent(title);
    const saved = await save({ title });
    // Another was sent since: that one is what they want, whatever became of this.
    if (nth !== renames.current) return;
    setSent(null);
    // Back in its box to try again, unless the name is being typed once more.
    if (!saved && !typing.current) {
      setTakesKeys(document.activeElement === null || document.activeElement === document.body);
      setName(title);
      setRefused(true);
    }
  }

  return (
    // Reached from a date elsewhere (#deal-item-…): the line itself takes the keys, with a ring to show where it is.
    <li
      id={`deal-item-${item.id}`}
      tabIndex={-1}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-4 py-3 outline-none focus:ring-3 focus:ring-ring/50"
    >
      <Checkbox
        // The same small box, with a tap area of 40 by 40 around it.
        className="after:-inset-3"
        aria-label={shown}
        checked={item.completed}
        disabled={!canEdit}
        onCheckedChange={() => void run(() => toggle({ transactionId: dealId, itemId: item.id }), NOT_SAVED)}
      />
      {name !== null && canEdit ? (
        <div className="min-w-40 flex-1">
          <Input
            autoFocus={takesKeys}
            aria-label="Checklist item name"
            aria-invalid={refused || undefined}
            aria-describedby={refused ? `deal-item-${item.id}-refused` : undefined}
            maxLength={DEAL_LIMITS.item}
            value={name}
            onChange={(event) => change(event.target.value)}
            onBlur={() => void rename()}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void rename();
              }
              if (event.key === "Escape") change(null);
            }}
          />
          {refused ? (
            <p id={`deal-item-${item.id}-refused`} className="mt-1.5 text-sm text-error">
              This name is not saved. Press Enter in the box to try again, or Escape to leave it as it was.
            </p>
          ) : null}
        </div>
      ) : canEdit ? (
        <button
          type="button"
          title="Click to rename"
          onClick={() => change(shown)}
          className={`min-h-10 min-w-40 flex-1 break-words text-left text-sm ${words}`}
        >
          {shown}
        </button>
      ) : (
        <span className={`min-w-40 flex-1 break-words py-2 text-sm ${words}`}>{item.title}</span>
      )}
      {waiting > 0 ? (
        <span role="status" className="text-xs text-muted-foreground">
          Saving…
        </span>
      ) : null}
      {late ? (
        <span className="inline-flex h-6 items-center rounded-md bg-error-container px-2 text-xs font-medium text-error">Late</span>
      ) : dueToday ? (
        <span className="inline-flex h-6 items-center rounded-md bg-warning-container px-2 text-xs font-medium text-warning">Today</span>
      ) : null}
      {/* Kept, only hidden, without the right to change it: a date typed there is still there to be copied. */}
      <ItemDate
        id={item.id}
        title={shown}
        dueDate={item.dueDate}
        hidden={!canEdit}
        onSave={saveDate}
        onUnsaved={(words, sending) => onUnsaved(`${item.id}${DATE_PART}`, item.title, words, sending)}
      />
      {item.closing ? <span className="text-xs text-muted-foreground">The deal&rsquo;s closing date</span> : null}
      {/* Said, never refused: a date after the closing may be right. Also said at the top of the page. */}
      {!item.closing && !item.completed && closingDate !== undefined && item.dueDate !== undefined && item.dueDate > closingDate ? (
        <span className="text-xs font-medium text-warning">After the closing date ({dealDate(closingDate)})</span>
      ) : null}
      {canEdit ? (
        <div className="flex items-center">{children(shown)}</div>
      ) : item.dueDate !== undefined ? (
        <span className="text-sm text-muted-foreground">{dealDate(item.dueDate)}</span>
      ) : null}
      {item.ownDate !== undefined && onClosingDate !== undefined ? (
        <OwnDate
          date={item.ownDate}
          instead={item.closing === true}
          canEdit={canEdit && waiting === 0}
          onUse={(date) => saveClosing(date, item.closing ? item.dueDate : undefined)}
          onForget={() => save({ clearDueDate: true })}
        />
      ) : null}
    </li>
  );
}

/**
 * A date the closing line has of its own, from before it showed the deal's closing date: said, so that a date a person
 * typed is not dropped without a word. `instead`: the line shows the deal's closing date, and this one is used nowhere;
 * it can be made the closing date, or let go. Otherwise the deal has no closing date, and this is the line's date, which
 * can be made the closing date. While the line is being saved (it says so), the links wait.
 */
function OwnDate({
  date,
  instead,
  canEdit,
  onUse,
  onForget,
}: {
  date: number;
  instead: boolean;
  canEdit: boolean;
  onUse: (date: number) => Promise<boolean>;
  onForget: () => Promise<boolean>;
}) {
  const words = dealDate(date);
  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span className="min-w-0 break-words">
        {instead
          ? <>This line had a date of its own, {words}. It now shows the deal&rsquo;s closing date instead.</>
          : `This line has a date of its own, ${words}, and the deal has no closing date.`}
      </span>
      {canEdit ? (
        <>
          <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => void onUse(date).then((used) => (used ? onForget() : false))}>
            Make {words} the closing date
          </Button>
          {instead ? (
            <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => void onForget()}>
              Let it go
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The part under which an item's date not saved is told, after the item's id. */
const DATE_PART = " date";

/**
 * An item's date. Saved when the agent leaves the box, so a date half typed, or a box emptied on the way to another
 * date, never saves or clears anything by itself. Not on Tab: inside the box it goes from month to day to year and on to
 * the calendar button, and a box holding a date is whole after each part, so one edit would be saved again and again.
 * Until it is left, a whole date typed is told to the page, whose leave warning asks first.
 */
function ItemDate({
  id,
  title,
  dueDate,
  hidden,
  onSave,
  onUnsaved,
}: {
  id: string;
  title: string;
  dueDate: number | undefined;
  hidden: boolean;
  /** `from`: the date the box showed when typing began, so a change saved elsewhere meanwhile is not saved over. */
  onSave: (dueDate: number | undefined, from: number | undefined) => Promise<boolean>;
  /** Only told: what is typed, and whether it is only on its way. It changes nothing of what is sent, or when. */
  onUnsaved: (words: string, sending: boolean) => void;
}) {
  const saved = dueDate === undefined ? "" : dayOf(dueDate);
  // What is typed and not saved yet; null shows the saved date.
  const [typed, setTyped] = useState<string | null>(null);
  // The date on its way to being saved, if any: what another is compared with, not the one saved before it.
  const [sent, setSent] = useState<string | null>(null);
  const shown = sent ?? saved;
  // What is in the box was refused: it stays there to try again.
  const [refused, setRefused] = useState(false);
  const sends = useRef(0);
  const typing = useRef(false);
  useEffect(() => {
    typing.current = typed !== null;
  }, [typed]);

  // A date only partly typed: the box says nothing of it but "".
  const [partly, setPartly] = useState(false);
  // What the line under the box says once the box is left: a date not whole was put back, or the date was saved.
  const [after, setAfter] = useState<"notWhole" | "saved" | null>(null);
  // The date the box showed when typing began; null when nothing is typed.
  const began = useRef<string | null>(null);
  function change(next: string | null, part = false) {
    if (next === null) began.current = null;
    else if (began.current === null) began.current = shown;
    setRefused(false);
    setAfter(null);
    setTyped(next);
    setPartly(part);
  }
  // "Saved" is quiet and goes by itself.
  useEffect(() => {
    if (after !== "saved") return;
    const gone = window.setTimeout(() => setAfter(null), SAVED_SHOWN_MS);
    return () => window.clearTimeout(gone);
  }, [after]);
  const inWords = (date: string) => (date ? dealDate(Date.parse(date)) : "(emptied)");
  // Something else than is shown is in the box. Otherwise what is told is the date on its way, if one is.
  const editing = typed !== null && (partly || typed !== shown);
  const words = editing ? (partly ? "(partly typed)" : inWords(typed)) : sent === null ? "" : inWords(sent);
  const report = useRef(onUnsaved);
  useEffect(() => {
    report.current = onUnsaved;
  });
  useEffect(() => {
    report.current(words, !editing && sent !== null);
  }, [words, editing, sent]);

  async function leave(box: HTMLInputElement) {
    // "badInput" is a date only partly typed, or one that is no day ("02/30/2027"): the last one is put back, and said.
    const notWhole = box.validity.badInput || (typed !== null && typed !== "" && !box.validity.valid);
    if (typed === null || typed === shown || notWhole) {
      box.value = shown;
      change(null);
      if (notWhole) setAfter("notWhole");
      return;
    }
    const nth = ++sends.current;
    const from = began.current ?? shown;
    setSent(typed);
    change(null);
    const done = await onSave(typed ? Date.parse(typed) : undefined, from ? Date.parse(from) : undefined);
    // Another was sent since, and that one is what they want.
    if (nth !== sends.current) return;
    setSent(null);
    if (done && !typing.current) setAfter("saved");
    if (!done && !typing.current) {
      setTyped(typed);
      setRefused(true);
      // The refusal is what the box is about now: not a date left half typed since, which was put back.
      setAfter(null);
    }
  }

  return (
    // Hidden and inert: out of reach of the keyboard and of screen readers.
    <div className={refused ? "w-full sm:w-auto sm:max-w-64" : undefined} hidden={hidden} inert={hidden}>
      <Input
        type="date"
        aria-label={`Date for ${title}`}
        aria-invalid={refused || after === "notWhole" || undefined}
        aria-describedby={refused ? `deal-item-${id}-date-refused` : after === "notWhole" ? `deal-item-${id}-date-after` : undefined}
        className="w-40"
        min="2000-01-01"
        max="2100-12-31"
        value={typed ?? shown}
        onChange={(event) => change(event.target.value, event.target.validity.badInput)}
        // Emptied a part at a time, or half typed into an empty box, it sends no change: what it holds is looked at here.
        onKeyUp={(event) => {
          if (event.key === "Escape") return;
          const box = event.currentTarget;
          if (box.validity.badInput !== partly && (typed !== null || box.validity.badInput)) change(box.value, box.validity.badInput);
        }}
        onBlur={(event) => void leave(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") change(null);
        }}
      />
      {refused ? (
        <p id={`deal-item-${id}-date-refused`} className="mt-1.5 text-sm text-error">
          This date is not saved. Press Enter in the box to try again, or Escape to leave it as it was.
        </p>
      ) : null}
      {/* In the page from the start, so that what comes into it is read out (sr-only while empty, never display:none). */}
      <p
        id={`deal-item-${id}-date-after`}
        role="status"
        className={after === "notWhole" ? "mt-1.5 max-w-64 text-sm text-error" : after === "saved" ? "mt-1.5 text-sm text-muted-foreground" : "sr-only"}
      >
        {after === "notWhole" ? NOT_WHOLE : after === "saved" ? "Saved" : null}
      </p>
    </div>
  );
}

const DAY = 24 * 60 * 60 * 1000;
/** How many lines a move names; the rest are counted. */
const MOVES_NAMED = 5;
export const dayCount = (days: number) => `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`;
/** "7 days later", "1 day earlier". */
export const movedWords = (days: number) => `${dayCount(days)} ${days > 0 ? "later" : "earlier"}`;

/**
 * Move every open date by the same number of days: asked by the agent, or offered after the closing date moved. Says
 * before anything moves which lines will, and to when. `onMoved`: how far, and how many lines, once they have.
 */
export function MoveDatesDialog({
  dealId,
  items,
  movedBy,
  onClose,
  onMoved,
}: {
  dealId: Id<"transactions">;
  items: ChecklistItem[];
  /** How many days the closing date has just moved, when that is why this opened. */
  movedBy?: number;
  onClose: () => void;
  onMoved?: (days: number, count: number) => void;
}) {
  const shift = useMutation(api.transactions.shiftDeadlines);
  const { busy, run } = useRun();
  const [typed, setTyped] = useState(movedBy === undefined ? "" : String(movedBy));
  const [problem, setProblem] = useState("");
  const daysTyped = /^[+-]?\d+$/.test(typed.trim()) ? Number(typed) : 0;
  // What moves: every line not ticked that has a date. The closing line is not among `items`.
  const moving = items.flatMap((item) => (!item.completed && item.dueDate !== undefined ? [{ title: item.title, due: item.dueDate }] : []));
  const sure = daysTyped !== 0 && !shiftProblem(items, daysTyped);
  // While a move is on its way, what it moves is still there.
  const none = moving.length === 0 && !busy;
  const named = moving
    .slice(0, MOVES_NAMED)
    .map(({ title, due }) => `“${title}” (${dealDate(due)}${sure ? ` to ${dealDate(due + daysTyped * DAY)}` : ""})`);
  const which = `${moving.length} open date${moving.length === 1 ? "" : "s"} will move${sure ? ` ${movedWords(daysTyped)}` : ""}: ${named.join(", ")}${
    moving.length > MOVES_NAMED ? `, and ${moving.length - MOVES_NAMED} more` : ""
  }.`;

  async function move(event: FormEvent) {
    event.preventDefault();
    if (none) return;
    const days = daysTyped;
    const wrong = shiftProblem(items, days);
    if (wrong) {
      setProblem(wrong);
      document.getElementById("deal-move-days")?.focus();
      return;
    }
    if (await run(() => shift({ transactionId: dealId, shiftDays: days }), notDone("The dates were not moved."))) {
      onMoved?.(days, moving.length);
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
              Check each date afterwards; nothing is worked out from the contract. Ticked lines, lines with no date and the
              closing date stay as they are.
            </DialogDescription>
          </DialogHeader>
          <p id="deal-move-which" className="text-sm" aria-live="polite">
            {none ? "No open dates are left to move: every line is ticked or has no date." : which}
          </p>
          {none ? null : (
            <div>
              <Label htmlFor="deal-move-days">Days</Label>
              <Input
                id="deal-move-days"
                className="mt-1.5 w-28"
                maxLength={5}
                readOnly={busy}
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
          )}
          {/* Ticked or emptied somewhere else while this was open: nothing to move, so nothing offered. */}
          {none ? (
            <DialogFooter>
              <Button type="button" onClick={onClose}>
                OK
              </Button>
            </DialogFooter>
          ) : (
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                Leave them
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Moving…" : "Move the dates"}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
