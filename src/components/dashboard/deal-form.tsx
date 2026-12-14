"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { changedWords, unsavedLines, useReportUnsaved, type ReportUnsaved } from "@/hooks/use-unsaved";
import { ContactSearchPicker, type PickedContact, type PickList } from "@/components/dashboard/contact-search-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { dayOf } from "@/lib/deal-words";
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

type Box = "client" | "address" | "price";
const HINT = "mt-1.5 text-xs text-muted-foreground";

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
 * chosen as the client of a new deal, and can still be changed.
 */
export function DealForm({
  deal,
  person,
  onUnsaved,
  onSaved,
  onCancel,
}: {
  deal?: DealDetails;
  person?: PickedContact;
  /** Told what is changed here and not saved yet, as the part "details". */
  onUnsaved: ReportUnsaved;
  onSaved: (id: Id<"transactions">, closingDate: number | undefined) => void;
  onCancel: () => void;
}) {
  const create = useMutation(api.transactions.create);
  const update = useMutation(api.transactions.update);
  const pickList = useAuthedQuery(api.contacts.pickList, {}) as PickList | undefined;
  // A contact found through "Search all your contacts", kept as a choice once picked.
  const [found, setFound] = useState<PickedContact | null>(null);
  const [form, setForm] = useState(() => ({
    client: deal?.contactId ?? person?._id ?? "",
    address: deal?.propertyAddress ?? "",
    price: deal?.price === undefined ? "" : centsForBox(centsOf(deal.price)),
    closing: deal?.closingDate === undefined ? "" : dayOf(deal.closingDate),
    type: deal?.type ?? ("buyer" as DealType),
    notes: "",
  }));
  const [opened] = useState(form);
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));
  const [problems, setProblems] = useState<Partial<Record<Box, string>>>({});
  const [refusal, setRefusal] = useState("");
  // Nothing can be changed while it saves, nor after: the form goes then, and would take what was typed with it.
  const [saving, setSaving] = useState(false);

  const listed = pickList?.contacts ?? [];
  const extra: PickedContact[] = [
    ...(deal ? [{ _id: deal.contactId, primaryName: deal.contactGone ? `${deal.contactName} (no longer in your contacts)` : deal.contactName }] : []),
    ...(person && !deal ? [person] : []),
    ...(found && found._id !== (deal?.contactId ?? person?._id) ? [found] : []),
  ].filter((contact) => !listed.some((one) => one._id === contact._id));
  const changed = (box: keyof typeof form) => changedWords(form[box], opened[box]);
  const client = [...extra, ...listed].find((contact) => contact._id === form.client)?.primaryName;
  useReportUnsaved(
    onUnsaved,
    "details",
    "Details",
    unsavedLines([
      ["Client", changed("client") && (form.client ? (client ?? "someone no longer in your contacts") : changed("client"))],
      ["Property address", changed("address")],
      ["Price", changed("price")],
      ["Closing date", changed("closing")],
      ["Who you represent", changed("type") && DEAL_TYPE_WORDS[form.type]],
      ["Notes", changed("notes")],
    ]),
    saving,
  );
  const nobody = pickList !== undefined && listed.length === 0 && extra.length === 0;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const address = form.address.trim();
    const money = form.price.trim() ? parseDealPrice(form.price) : null;
    const wrong: typeof problems = {
      ...(form.client ? {} : { client: "Choose the client this deal is for." }),
      ...(address ? {} : { address: DEAL_MESSAGES.addressMissing }),
      ...(money && "problem" in money ? { price: money.problem } : {}),
    };
    setProblems(wrong);
    setRefusal("");
    const first = (["client", "address", "price"] as const).find((box) => wrong[box]);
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
        await update({
          id: deal._id,
          contactId,
          propertyAddress: address,
          type: form.type,
          ...(price === undefined ? {} : { price }),
          ...(closingDate === undefined ? {} : { closingDate }),
          clearFields: [
            ...(price === undefined ? ["price" as const] : []),
            ...(closingDate === undefined ? ["closingDate" as const] : []),
          ],
        });
        onSaved(deal._id, closingDate);
      } else {
        const id = await create({
          contactId,
          propertyAddress: address,
          type: form.type,
          price,
          closingDate,
          notes: form.notes.trim() ? form.notes : undefined,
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

  const said = (box: Box, hint?: string) => ({
    "aria-invalid": problems[box] ? true : undefined,
    "aria-describedby": [problems[box] ? `deal-${box}-problem` : "", hint ?? ""].filter(Boolean).join(" ") || undefined,
  });
  const problem = (box: Box) =>
    problems[box] ? (
      <p id={`deal-${box}-problem`} className="mt-1.5 text-sm text-error">
        {problems[box]}
      </p>
    ) : null;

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
          <p id="deal-price-hint" className={HINT}>
            In dollars. You can change it later.
          </p>
        </div>
        <div>
          <Label htmlFor="deal-closing">Closing date (optional)</Label>
          <Input
            id="deal-closing"
            type="date"
            className="mt-1.5"
            min="2000-01-01"
            max="2100-12-31"
            readOnly={saving}
            value={form.closing}
            onChange={(event) => set({ closing: event.target.value })}
            aria-describedby="deal-closing-hint"
          />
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
          aria-describedby="deal-type-hint"
        >
          {(Object.keys(DEAL_TYPE_WORDS) as DealType[]).map((type) => (
            <option key={type} value={type}>
              {DEAL_TYPE_WORDS[type]}
            </option>
          ))}
        </NativeSelect>
        <p id="deal-type-hint" className={HINT}>
          {deal
            ? "Changing this does not change the checklist."
            : "The deal starts with a checklist for that side. You can change every item on it."}
        </p>
      </div>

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

      {refusal ? (
        <p role="alert" className="text-sm text-error">
          {refusal}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : deal ? "Save changes" : "Start the deal"}
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
