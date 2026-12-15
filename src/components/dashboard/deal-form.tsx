"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { changedWords, unsavedLines, useReportUnsaved, type ReportUnsaved } from "@/hooks/use-unsaved";
import { ContactSearchPicker, type PickedContact, type PickList } from "@/components/dashboard/contact-search-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dayOf, dealDate, dealPrice } from "@/lib/deal-words";
import { serverMessage } from "@/lib/server-message";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DEAL_LIMITS, DEAL_MESSAGES, DEAL_TYPE_WORDS, parseDealPrice, type DealType } from "../../../convex/lib/deals";
import { centsForBox } from "../../../convex/lib/netSheet";
import { centsOf } from "../../../convex/lib/priceChange";

/** What the form needs to know of a deal it changes. */
export type DealDetails = {
  _id: Id<"transactions">;
  contactId: Id<"contacts">;
  contactName: string;
  contactGone: boolean;
  propertyAddress: string;
  price?: number;
  closingDate?: number;
  type: DealType;
};

type Box = "client" | "address" | "price" | "closing";
/** `stage`: where a new deal is when it is started. */
type Form = { client: string; address: string; price: string; closing: string; type: DealType; notes: string; stage: Stage };
type Stage = "active" | "pending";
/** The choice of where a new deal is, in the agent's words. */
const STAGE_WORDS: Record<Stage, string> = { active: "Working on it, not under contract yet", pending: "Already under contract" };
type Field = keyof Form;
/** The boxes a deal's details are changed in, by what the server calls them. */
const FIELDS = { client: "contactId", address: "propertyAddress", price: "price", closing: "closingDate", type: "type" } as const;
type Changing = keyof typeof FIELDS;
const CHANGING = Object.keys(FIELDS) as Changing[];
/** A box's value as the server keeps it; null when empty. */
type Stored = string | number | null;
const HINT = "mt-1.5 text-xs text-muted-foreground";
/** Saved, a closing date only partly typed would empty the one there: it is said instead. */
export const CLOSING_PARTLY = "This date is not whole, so it cannot be saved. Finish it (month, day and year), or empty the box.";

/** Under a notes box that takes no more, so a long paste is never cut without a word. */
export function NotesFull({ length }: { length: number }) {
  if (length < DEAL_LIMITS.notes) return null;
  return (
    <p role="status" className="mt-1.5 text-sm text-error">
      The notes are full: {DEAL_LIMITS.notes.toLocaleString("en-US")} characters is the most they hold. Anything past that is left out.
    </p>
  );
}

/**
 * Start a deal, or change the details of one. `onSaved` gets the deal's id, and its closing date as saved. Notes are
 * asked for only at the start: after that they have a place of their own on the deal's page. `person` is already
 * chosen as the client of a new deal, and can still be changed. `house` is the house under contract a new deal is
 * started for: its address, its seller as the client, the seller's side and "under contract" come filled in, and the
 * deal is linked to it.
 */
export function DealForm({
  deal,
  person,
  house,
  onUnsaved,
  onSaved,
  onCancel,
}: {
  deal?: DealDetails;
  person?: PickedContact;
  house?: { _id: Id<"properties">; address: string; seller: PickedContact | null };
  /** Told what is changed here and not saved yet, as the part "details". */
  onUnsaved: ReportUnsaved;
  /** `changed` is false when there was nothing to save. */
  onSaved: (id: Id<"transactions">, closingDate: number | undefined, changed?: boolean) => void;
  onCancel: () => void;
}) {
  const create = useMutation(api.transactions.create);
  const update = useMutation(api.transactions.update);
  const pickList = useAuthedQuery(api.contacts.pickList, {}) as PickList | undefined;
  // A contact found through "Search all your contacts", kept as a choice once picked.
  const [found, setFound] = useState<PickedContact | null>(null);
  // The deal as it is now: it changes as it is saved somewhere else.
  const live: Form = {
    client: deal?.contactId ?? person?._id ?? house?.seller?._id ?? "",
    address: deal?.propertyAddress ?? house?.address ?? "",
    price: deal?.price === undefined ? "" : centsForBox(centsOf(deal.price)),
    closing: deal?.closingDate === undefined ? "" : dayOf(deal.closingDate),
    type: deal?.type ?? (house ? "seller" : "buyer"),
    notes: "",
    stage: house ? "pending" : "active",
  };
  const stored: Record<Changing, Stored> = {
    client: deal?.contactId ?? null,
    address: deal?.propertyAddress ?? null,
    price: deal?.price ?? null,
    closing: deal?.closingDate ?? null,
    type: deal?.type ?? null,
  };
  // Only what is typed here. A box not typed in shows the deal as it is now, and is never sent back.
  const [edits, setEdits] = useState<Partial<Form>>({});
  // For each box typed in, the deal's value when that started: changed since, it was changed somewhere else meanwhile.
  const [from, setFrom] = useState<Partial<Record<Changing, Stored>>>({});
  const form: Form = { ...live, ...edits };
  /** Whether two values of a box are the same: a price by its amount, so "430000" is "430,000". */
  const sameBox = (field: Field, a: string, b: string) => {
    if (field === "price") {
      const [x, y] = [a, b].map((text) => (text.trim() ? parseDealPrice(text) : null));
      if (x && y && "price" in x && "price" in y) return x.price === y.price;
    }
    return changedWords(a, b) === "";
  };
  /** Typed here, and not what is there now. */
  const mine = (field: Field) => edits[field] !== undefined && !sameBox(field, edits[field], live[field]);
  /** Typed here, and changed somewhere else since it was. */
  const clash = (field: Changing) => mine(field) && from[field] !== undefined && from[field] !== stored[field];
  const clashes = deal ? CHANGING.filter(clash) : [];
  const [problems, setProblems] = useState<Partial<Record<Box, string>>>({});
  // The closing date box holds a date only partly typed ("02/30/2027", "03/__/2027"): the box itself then says "".
  const [partly, setPartly] = useState(false);
  /** `partlyNow`: the closing date box holds a date only partly typed, which reads as "". */
  const set = (change: Partial<Form>, partlyNow = partly) => {
    const fresh = (Object.keys(change) as Field[]).filter((field): field is Changing => field in FIELDS && !mine(field));
    if (fresh.length) setFrom((was) => ({ ...was, ...Object.fromEntries(fresh.map((field) => [field, stored[field]])) }));
    setEdits((was) => ({ ...was, ...change }));
    // A box's red line goes as soon as what is in it would do; one still wrong keeps it until the next save.
    setProblems((was) => {
      const fixed = (Object.keys(was) as Box[]).filter((box) => box in change || (box === "closing" && !partlyNow)).filter((box) => {
        if (box === "client") return Boolean(change.client);
        if (box === "address") return Boolean(change.address?.trim());
        if (box === "price") return !change.price?.trim() || !("problem" in parseDealPrice(change.price));
        return !partlyNow;
      });
      return fixed.length ? Object.fromEntries(Object.entries(was).filter(([box]) => !fixed.includes(box as Box))) : was;
    });
    // Told now and not after the next render, so that the page can ask before Back from this very change.
    onUnsaved("details", "Details", wordsOf({ ...edits, ...change }, partlyNow), saving);
  };
  const takeTheirs = (field: Changing) => {
    setEdits(({ [field]: _gone, ...rest }) => rest);
    setFrom(({ [field]: _gone, ...rest }) => rest);
    if (field === "closing") setPartly(false);
    // The last mark gone, so is the refusal: a box changed somewhere else later shows its own line, not this again.
    if (clashes.every((one) => one === field)) setCrossed(false);
    // The line and its button go: the keys go to the box.
    document.getElementById(`deal-${field}`)?.focus();
  };
  const [refusal, setRefusal] = useState("");
  // Refused as changed somewhere else: said while a box is still marked.
  const [crossed, setCrossed] = useState(false);
  // Nothing can be changed while it saves, nor after: the form goes then, and would take what was typed with it.
  const [saving, setSaving] = useState(false);

  const listed = pickList?.contacts ?? [];
  const extra: PickedContact[] = [
    ...(deal ? [{ _id: deal.contactId, primaryName: deal.contactGone ? `${deal.contactName} (no longer in your contacts)` : deal.contactName }] : []),
    ...(person && !deal ? [person] : []),
    ...(house?.seller && !deal && !person ? [house.seller] : []),
    ...(found && found._id !== (deal?.contactId ?? person?._id ?? house?.seller?._id) ? [found] : []),
  ].filter((contact) => !listed.some((one) => one._id === contact._id));
  /** What these edits change, in words: one line for each box. */
  const wordsOf = (all: Partial<Form>, partlyNow: boolean) => {
    const changed = (field: Field) => {
      const now = all[field];
      return now !== undefined && !sameBox(field, now, live[field]) ? changedWords(now, live[field]) : "";
    };
    const chosen = all.client ?? live.client;
    const client = [...extra, ...listed].find((contact) => contact._id === chosen)?.primaryName;
    return unsavedLines([
      ["Client", changed("client") && (chosen ? (client ?? "someone no longer in your contacts") : changed("client"))],
      ["Property address", changed("address")],
      ["Price", changed("price")],
      ["Closing date", partlyNow ? "(partly typed)" : changed("closing")],
      ["Who you represent", changed("type") && DEAL_TYPE_WORDS[all.type ?? live.type]],
      ["Where it is now", changed("stage") && STAGE_WORDS[all.stage ?? live.stage]],
      ["Notes", changed("notes")],
    ]);
  };
  useReportUnsaved(onUnsaved, "details", "Details", wordsOf(edits, partly), saving);
  const nobody = pickList !== undefined && listed.length === 0 && extra.length === 0;

  /**
   * What the closing date box holds, from the box itself: a date half typed into an empty box, or emptied a part at a
   * time, leaves its value "" and sends no change, so it is looked at again on keys, on leaving it, and on saving.
   */
  const closingBox = useRef<HTMLInputElement>(null);
  const closingNow = () => closingBox.current?.validity.badInput ?? partly;
  function lookAtClosing(box: HTMLInputElement) {
    const bad = box.validity.badInput;
    if (bad === partly && box.value === form.closing) return;
    setPartly(bad);
    set({ closing: box.value }, bad);
  }

  /** `anyway`: what the person was shown as there now, for the boxes changed somewhere else, which they overwrite. */
  async function save(event: FormEvent | null, anyway: Partial<Record<Changing, Stored>> = {}) {
    event?.preventDefault();
    if (saving) return;
    const partlyNow = closingNow();
    if (partlyNow !== partly) setPartly(partlyNow);
    const address = form.address.trim();
    const money = form.price.trim() ? parseDealPrice(form.price) : null;
    const wrong: typeof problems = {
      ...(form.client ? {} : { client: "Choose the client this deal is for." }),
      ...(address ? {} : { address: DEAL_MESSAGES.addressMissing }),
      ...(money && "problem" in money ? { price: money.problem } : {}),
      ...(partlyNow ? { closing: CLOSING_PARTLY } : {}),
    };
    setProblems(wrong);
    setRefusal("");
    setCrossed(false);
    const first = (["client", "address", "price", "closing"] as const).find((box) => wrong[box]);
    if (first) {
      document.getElementById(`deal-${first}`)?.focus();
      return;
    }

    const contactId = form.client as Id<"contacts">;
    const price = money && "price" in money ? money.price : undefined;
    const closingDate = form.closing ? Date.parse(form.closing) : undefined;
    setSaving(true);
    try {
      if (deal) {
        // Only what was changed here, each with what it was changed from: nothing someone else saved is put back.
        const sent = CHANGING.filter(mine);
        if (sent.length === 0) return onSaved(deal._id, deal.closingDate, false);
        const has = (field: Changing) => sent.includes(field);
        const answer = await update({
          id: deal._id,
          ...(has("client") ? { contactId } : {}),
          ...(has("address") ? { propertyAddress: address } : {}),
          ...(has("type") ? { type: form.type } : {}),
          ...(has("price") && price !== undefined ? { price } : {}),
          ...(has("closing") && closingDate !== undefined ? { closingDate } : {}),
          clearFields: [
            ...(has("price") && price === undefined ? ["price" as const] : []),
            ...(has("closing") && closingDate === undefined ? ["closingDate" as const] : []),
          ],
          expected: Object.fromEntries(
            sent.map((field) => [FIELDS[field], field in anyway ? anyway[field] : from[field] !== undefined ? from[field] : stored[field]]),
          ) as FunctionArgs<typeof api.transactions.update>["expected"],
        });
        if (!answer.ok) {
          // The boxes say what each is now.
          setFrom((was) => ({ ...was, ...anyway }));
          setCrossed(true);
          setSaving(false);
          return;
        }
        onSaved(deal._id, closingDate);
      } else {
        const id = await create({
          contactId,
          propertyAddress: address,
          type: form.type,
          price,
          closingDate,
          notes: form.notes.trim() ? form.notes : undefined,
          status: form.stage,
          ...(house ? { propertyId: house._id } : {}),
        });
        onSaved(id, closingDate);
      }
    } catch (cause) {
      // The one thing this form cannot see coming is a client deleted meanwhile, so the fallback says to check that.
      const check = "Check that the client is still in your contacts, then try again.";
      setRefusal(serverMessage(cause, `${deal ? "The changes could not be saved." : "The deal could not be started."} ${check}`));
      setSaving(false);
    }
  }

  const seeElsewhere = (field: Changing) => (clashes.includes(field) ? `deal-${field}-elsewhere` : "");
  const said = (box: Box, hint?: string) => ({
    "aria-invalid": problems[box] ? true : undefined,
    "aria-describedby": [problems[box] ? `deal-${box}-problem` : "", seeElsewhere(box), hint ?? ""].filter(Boolean).join(" ") || undefined,
  });
  const problem = (box: Box) =>
    problems[box] ? (
      <p id={`deal-${box}-problem`} className="mt-1.5 text-sm text-error">
        {problems[box]}
      </p>
    ) : null;
  const everyName = [...extra, ...listed];
  /** A box's value as it is now, in words. */
  const nowWords = (field: Changing) => {
    const now = stored[field];
    if (now === null) return null;
    if (field === "client") return everyName.find((contact) => contact._id === now)?.primaryName ?? (deal?.contactId === now ? deal.contactName : "someone else");
    if (field === "price") return dealPrice(now as number);
    if (field === "closing") return dealDate(now as number);
    if (field === "type") return DEAL_TYPE_WORDS[now as DealType];
    return String(now);
  };
  const LABELS: Record<Changing, string> = { client: "client", address: "address", price: "price", closing: "closing date", type: "side" };
  const elsewhere = (field: Changing) => {
    if (!clashes.includes(field)) return null;
    const now = nowWords(field);
    return (
      <div id={`deal-${field}-elsewhere`} role="status" className="mt-1.5 flex flex-wrap items-center gap-x-3 text-sm text-warning">
        <span className="min-w-0 break-words">
          {now === null ? "Emptied somewhere else while you were typing." : `Changed somewhere else to “${now}” while you were typing.`}
        </span>
        <Button type="button" variant="link" size="sm" className="h-auto p-0" disabled={saving} aria-label={`Use theirs for the ${LABELS[field]}`} onClick={() => takeTheirs(field)}>
          Use theirs
        </Button>
      </div>
    );
  };

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-6" aria-label={deal ? "Deal details" : "New deal"}>
      <div>
        <Label htmlFor="deal-client">Client</Label>
        <NativeSelect
          id="deal-client"
          className="mt-1.5"
          disabled={saving}
          value={form.client}
          onChange={(event) => set({ client: event.target.value as Id<"contacts"> })}
          {...said("client", "deal-client-hint")}
        >
          <option value="">{pickList === undefined ? "Loading your contacts…" : "Choose a person"}</option>
          {[...extra, ...listed].map((contact) => (
            <option key={contact._id} value={contact._id}>
              {contact.primaryName}
            </option>
          ))}
        </NativeSelect>
        {problem("client")}
        {elsewhere("client")}
        {/* Only past the first 500 by name, which is all the list above can offer. */}
        {pickList?.more ? (
          <ContactSearchPicker
            label="Search for the client"
            disabled={saving}
            returnFocusTo="deal-client"
            onPick={(contact) => {
              // Its matches can still be pressed while it is switched off.
              if (saving) return;
              setFound(contact);
              set({ client: contact._id });
            }}
          />
        ) : null}
        <p id="deal-client-hint" className={HINT}>
          {nobody ? "You have no contacts yet. " : "Not there? "}
          {/* In a new tab, so what is typed here stays; a contact added there comes into the list above by itself. */}
          <Link href="/dashboard/contacts?new=true" target="_blank" rel="noopener" className="font-medium text-primary underline underline-offset-2">
            Add them to your contacts in a new tab
          </Link>
          , then choose them here.
        </p>
      </div>

      <div>
        <Label htmlFor="deal-address">Property address</Label>
        <Input
          id="deal-address"
          className="mt-1.5"
          maxLength={DEAL_LIMITS.address}
          readOnly={saving}
          value={form.address}
          onChange={(event) => set({ address: event.target.value })}
          {...said("address", "deal-address-hint")}
        />
        {problem("address")}
        {elsewhere("address")}
        <p id="deal-address-hint" className={HINT}>
          For example: 123 Main St, Naples, FL 34102
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <Label htmlFor="deal-price">Price (optional)</Label>
          <Input
            id="deal-price"
            className="mt-1.5"
            inputMode="decimal"
            maxLength={20}
            readOnly={saving}
            value={form.price}
            onChange={(event) => set({ price: event.target.value })}
            {...said("price", "deal-price-hint")}
          />
          {problem("price")}
          {elsewhere("price")}
          <p id="deal-price-hint" className={HINT}>
            In dollars. You can change it later.
          </p>
        </div>
        <div>
          <Label htmlFor="deal-closing">Closing date (optional)</Label>
          <Input
            id="deal-closing"
            ref={closingBox}
            type="date"
            className="mt-1.5"
            min="2000-01-01"
            max="2100-12-31"
            readOnly={saving}
            value={form.closing}
            onChange={(event) => {
              const bad = event.target.validity.badInput;
              setPartly(bad);
              set({ closing: event.target.value }, bad);
            }}
            onKeyUp={(event) => lookAtClosing(event.currentTarget)}
            onBlur={(event) => lookAtClosing(event.currentTarget)}
            {...said("closing", "deal-closing-hint")}
          />
          {problem("closing")}
          {elsewhere("closing")}
          <p id="deal-closing-hint" className={HINT}>
            Copy it from the contract. You can change it later.
          </p>
        </div>
      </div>

      <div>
        <Label htmlFor="deal-type">Who you represent</Label>
        <NativeSelect
          id="deal-type"
          className="mt-1.5"
          disabled={saving}
          value={form.type}
          onChange={(event) => set({ type: event.target.value as DealType })}
          aria-describedby={[seeElsewhere("type"), "deal-type-hint"].filter(Boolean).join(" ")}
        >
          {(Object.keys(DEAL_TYPE_WORDS) as DealType[]).map((type) => (
            <option key={type} value={type}>
              {DEAL_TYPE_WORDS[type]}
            </option>
          ))}
        </NativeSelect>
        {elsewhere("type")}
        <p id="deal-type-hint" className={HINT}>
          {deal
            ? "Changing this does not change the checklist."
            : "The deal starts with a checklist for that side. You can change every item on it."}
        </p>
      </div>

      {/* Only when it is started: after that, the deal's page moves it on. */}
      {deal ? null : (
        <div>
          <Label htmlFor="deal-stage">Where is it now?</Label>
          <NativeSelect
            id="deal-stage"
            className="mt-1.5"
            disabled={saving}
            value={form.stage}
            onChange={(event) => set({ stage: event.target.value as Stage })}
            aria-describedby="deal-stage-hint"
          >
            {(Object.keys(STAGE_WORDS) as Stage[]).map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_WORDS[stage]}
              </option>
            ))}
          </NativeSelect>
          <p id="deal-stage-hint" className={HINT}>
            An accepted offer is already under contract. You can change this on the deal later.
          </p>
        </div>
      )}

      {deal ? null : (
        <div>
          <Label htmlFor="deal-notes">Notes (optional)</Label>
          <Textarea
            id="deal-notes"
            className="mt-1.5"
            rows={3}
            maxLength={DEAL_LIMITS.notes}
            readOnly={saving}
            value={form.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
          <NotesFull length={form.notes.length} />
        </div>
      )}

      {crossed && clashes.length > 0 ? (
        <p role="alert" className="text-sm text-error">
          Nothing was saved: this deal was changed somewhere else while you were typing. Look at the boxes marked below.
        </p>
      ) : null}
      {refusal ? (
        <p role="alert" className="text-sm text-error">
          {refusal}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {clashes.length > 0 ? (
          // What they were shown is what they overwrite: a change made after that is found again.
          <Button type="button" disabled={saving} onClick={() => void save(null, Object.fromEntries(clashes.map((field) => [field, stored[field]])))}>
            {saving ? "Saving…" : "Save mine anyway"}
          </Button>
        ) : (
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : deal ? "Save changes" : "Start the deal"}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
