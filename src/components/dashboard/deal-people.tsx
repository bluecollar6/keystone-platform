"use client";

import { useMutation } from "convex/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ContactSearchPicker, type PickedContact, type PickList } from "@/components/dashboard/contact-search-picker";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { changedWords, unsavedLines, useReportUnsaved, type ReportUnsaved } from "@/hooks/use-unsaved";
import { notDone } from "@/lib/deal-words";
import { serverMessage } from "@/lib/server-message";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { DEAL_LIMITS, DEAL_MESSAGES, PERSON_ROLES, PERSON_ROLE_WORDS, personRoleText, type PersonRole } from "../../../convex/lib/deals";

/**
 * "People on this deal": the co-buyer, lender, title company, the other side's agent… with a tap to call and a tap to
 * write. Added, changed and removed by someone who can edit; nothing is ever sent to them from here.
 */

const CARD = "rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]";
const HINT = "mt-1.5 text-xs text-muted-foreground";
const LINK = "break-words text-sm text-primary underline-offset-4 hover:underline";
const ACTION = "min-h-10 text-sm font-medium underline-offset-4 hover:underline";

type Person = {
  _id: Id<"transactionPeople">;
  role: PersonRole;
  roleWords?: string;
  name: string;
  company?: string;
  phone?: string;
  email?: string;
  contactId?: Id<"contacts">;
};
type Box = "role" | "roleWords" | "name" | "company" | "phone" | "email";
type Boxes = Record<Box, string>;
const BOXES: Box[] = ["role", "roleWords", "name", "company", "phone", "email"];
const boxesOf = (person?: Person): Boxes => ({
  role: person?.role ?? "",
  roleWords: person?.roleWords ?? "",
  name: person?.name ?? "",
  company: person?.company ?? "",
  phone: person?.phone ?? "",
  email: person?.email ?? "",
});

/** A tap to call: the digits and a leading + only, whatever marks were typed between them. */
export const telLink = (phone: string) => `tel:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;
/** A tap to write: the address encoded on each side of its @, so nothing in it can add a subject, body or second address. */
export function mailLink(email: string): string {
  const at = email.lastIndexOf("@");
  return `mailto:${encodeURIComponent(email.slice(0, at))}@${encodeURIComponent(email.slice(at + 1))}`;
}

/** Which box a refusal is about, so it can be marked there too. */
const BOX_OF: [message: string, box: Box][] = [
  [DEAL_MESSAGES.personNameMissing, "name"],
  [DEAL_MESSAGES.personNameLong, "name"],
  [DEAL_MESSAGES.personNameLine, "name"],
  [DEAL_MESSAGES.personCompanyLong, "company"],
  [DEAL_MESSAGES.personCompanyLine, "company"],
  [DEAL_MESSAGES.personRoleWordsMissing, "roleWords"],
  [DEAL_MESSAGES.personRoleWordsLong, "roleWords"],
  [DEAL_MESSAGES.personRoleWordsLine, "roleWords"],
  [DEAL_MESSAGES.personPhone, "phone"],
  [DEAL_MESSAGES.personEmail, "email"],
];
const ROLE_MISSING = "Choose what they are.";
/** After a refusal for a change saved meanwhile: what the form now shows, in words that are true of it. */
const CROSSED_WORDS =
  "someone changed this person while you were. What they saved is in the boxes you did not change, and under the ones you did. Save again to keep yours.";

export function DealPeople({ dealId, canEdit, onUnsaved }: { dealId: Id<"transactions">; canEdit: boolean; onUnsaved?: ReportUnsaved }) {
  const people = useAuthedQuery(api.dealPeople.list, { transactionId: dealId }) as Person[] | undefined;
  const remove = useMutation(api.dealPeople.remove);
  /** The one form open: a new person, or the one being changed as it was when its form opened. */
  const [open, setOpen] = useState<"new" | Person | null>(null);
  const [asking, setAsking] = useState<Person | null>(null);
  const [removing, setRemoving] = useState(false);
  /**
   * A form that went while open here, with what was typed into it: its person removed elsewhere ("removed"), or the
   * right to edit this deal gone ("rights"; `person` null for a new one).
   */
  const [gone, setGone] = useState<{ why: "removed" | "rights"; person: Person | null; words: string } | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  // Each form's typed words, kept here too: a form whose person is removed elsewhere goes, and its words with it.
  const typed = useRef<Record<string, string>>({});
  const report = useCallback<ReportUnsaved>(
    (part, label, words, sending) => {
      typed.current[part] = words;
      onUnsaved?.(part, label, words, sending);
    },
    [onUnsaved],
  );

  const changing = open !== null && open !== "new" ? open : null;
  const live = changing ? people?.find((person) => person._id === changing._id) : undefined;
  const formShown = open === "new" || live !== undefined;

  // The person being changed was removed somewhere else: their form closes, and the card says what was typed.
  useEffect(() => {
    if (!changing || people === undefined || people.some((person) => person._id === changing._id)) return;
    const part = `people-${changing._id}`;
    setGone({ why: "removed", person: changing, words: typed.current[part] ?? "" });
    report(part, `Changes to ${changing.name}`, "", false);
    setOpen(null);
  }, [changing, people, report]);

  // The right to edit this deal went: a question to remove someone goes, and an open form goes, for good, its words
  // said in the note when there are any.
  if (!canEdit && asking !== null) setAsking(null);
  useEffect(() => {
    if (canEdit || open === null) return;
    const part = open === "new" ? "people-new" : `people-${open._id}`;
    const words = typed.current[part] ?? "";
    report(part, open === "new" ? "New person" : `Changes to ${open.name}`, "", false);
    if (words) setGone({ why: "rights", person: open === "new" ? null : open, words });
    setOpen(null);
  }, [canEdit, open, report]);

  /** The next thing done here: the note about someone removed elsewhere has been read. */
  const next = (then: () => void) => {
    setGone(null);
    then();
  };
  /** Closed on purpose: what was typed is let go, so leaving no longer asks about it. */
  const close = (part: string, label: string) => {
    report(part, label, "", false);
    setOpen(null);
  };

  async function removeNow(person: Person) {
    setRemoving(true);
    try {
      await remove({ personId: person._id });
      setAsking(null);
    } catch (cause) {
      toast.error(`Not removed: ${serverMessage(cause, notDone("").trim())}`);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <section aria-labelledby="deal-people" className={`${CARD} space-y-3`}>
      <h2 id="deal-people" className="text-xs font-medium text-muted-foreground">
        People on this deal
      </h2>
      {people === undefined ? (
        <p className="text-sm text-muted-foreground">Loading the people on this deal…</p>
      ) : people.length === 0 ? (
        open === "new" ? null : (
          <p className="text-sm leading-6 text-muted-foreground">
            {canEdit
              ? "No one else yet. Add the co-buyer, lender, title company or other agent so their number is here when you need it."
              : "No one else is on this deal yet."}
          </p>
        )
      ) : (
        <ul className="divide-y">
          {people.map((person) =>
            changing && live && person._id === changing._id ? (
              <li key={person._id} className="py-3">
                <PersonForm
                  dealId={dealId}
                  person={changing}
                  live={live}
                  onUnsaved={report}
                  onDone={() => close(`people-${changing._id}`, `Changes to ${changing.name}`)}
                />
              </li>
            ) : (
              <li key={person._id} className="space-y-0.5 py-3 first:pt-0">
                <p className="break-words font-medium">
                  {person.name}
                  {person.company ? <span className="font-normal text-muted-foreground">, {person.company}</span> : null}
                </p>
                <p className="text-sm text-muted-foreground">{personRoleText(person)}</p>
                {person.phone ? (
                  <p>
                    <a href={telLink(person.phone)} className={LINK}>
                      {person.phone}
                    </a>
                  </p>
                ) : null}
                {person.email ? (
                  <p>
                    <a href={mailLink(person.email)} className={LINK}>
                      {person.email}
                    </a>
                  </p>
                ) : null}
                {person.contactId ? (
                  <p>
                    <Link href={`/dashboard/contacts/${person.contactId}`} className={LINK}>
                      Open contact
                    </Link>
                  </p>
                ) : null}
                {canEdit && !formShown ? (
                  <div className="flex flex-wrap gap-x-4">
                    <button
                      type="button"
                      aria-label={`Change ${person.name}`}
                      onClick={() => next(() => setOpen(person))}
                      className={`${ACTION} text-primary`}
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${person.name}`}
                      onClick={() => next(() => setAsking(person))}
                      className={`${ACTION} text-muted-foreground`}
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
              </li>
            ),
          )}
        </ul>
      )}

      {gone ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm">
          <p className="min-w-0 break-words">
            {gone.why === "removed" && gone.person
              ? `${gone.person.name} (${personRoleText(gone.person)}) was removed from this deal somewhere else while you were changing them.`
              : gone.person
                ? `You can no longer change people on this deal, so your changes to ${gone.person.name} (${personRoleText(gone.person)}) were not saved.`
                : "You can no longer change people on this deal, so the new person was not added."}
            {gone.words ? ` You typed: ${gone.words.split("\n").join("; ")}.` : ""}
            {gone.why === "removed" ? " To keep them, add them again." : ""}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={gone.person ? `Close the note about ${gone.person.name}` : "Close the note about the new person"}
            onClick={() => setGone(null)}
          >
            Close
          </Button>
        </div>
      ) : null}

      {open === "new" ? (
        <PersonForm
          dealId={dealId}
          onUnsaved={report}
          onDone={() => {
            close("people-new", "New person");
            // Back where the form was opened, for the next one.
            requestAnimationFrame(() => addButton.current?.focus());
          }}
        />
      ) : null}
      {canEdit && !formShown && people !== undefined ? (
        <Button ref={addButton} type="button" variant="outline" size="sm" onClick={() => next(() => setOpen("new"))}>
          Add a person
        </Button>
      ) : null}
      {canEdit && formShown ? <p className={HINT}>Save or cancel the form above to add, change or remove anyone else.</p> : null}
      {!canEdit && people !== undefined ? <p className={HINT}>Only someone who can edit this deal can add or change people.</p> : null}

      <AlertDialog open={asking !== null} onOpenChange={(still) => (still || removing ? undefined : setAsking(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="min-w-0 max-w-full break-words">
              {asking ? `Remove ${asking.name} (${personRoleText(asking)}) from this deal?` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Their name, phone and email go from this deal. {asking?.contactId ? "They stay in your contacts." : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={removing}>
              Keep
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={(event) => {
                event.preventDefault();
                if (asking) void removeNow(asking);
              }}
            >
              {removing ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/**
 * Adding a person (no `person`), or changing one: `person` as it was when the form opened, `live` as it is now. Only
 * the boxes typed into are reported and sent; a box not touched shows what the form started from.
 */
function PersonForm({
  dealId,
  person,
  live,
  onUnsaved,
  onDone,
}: {
  dealId: Id<"transactions">;
  person?: Person;
  live?: Person;
  onUnsaved?: ReportUnsaved;
  onDone: () => void;
}) {
  const add = useMutation(api.dealPeople.add);
  const change = useMutation(api.dealPeople.change);
  // The contacts are only needed for a new person.
  const pickList = useAuthedQuery(api.contacts.pickList, person ? "skip" : {}) as PickList | undefined;
  /** What the change is made over: as the form opened, and after a "changed meanwhile" refusal, as saved then. */
  const [base, setBase] = useState(person);
  const start = boxesOf(base);
  const [edits, setEdits] = useState<Partial<Boxes>>({});
  const value = (box: Box) => edits[box] ?? start[box];
  /** Refused as changed meanwhile: what was saved since comes in, and is shown under each box typed into. */
  const [crossed, setCrossed] = useState(false);
  const [theirs, setTheirs] = useState<Partial<Boxes>>({});
  if (crossed && live && base && BOXES.some((box) => boxesOf(live)[box] !== start[box])) {
    const now = boxesOf(live);
    setTheirs((all) => ({ ...all, ...Object.fromEntries(BOXES.filter((box) => now[box] !== start[box]).map((box) => [box, now[box]])) }));
    setBase(live);
  }
  const [contact, setContact] = useState<PickedContact | null>(null);
  const [found, setFound] = useState<PickedContact | null>(null);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<{ message: string; box?: Box } | null>(null);
  const id = person ? `person-${person._id}` : "person-new";

  const set = (box: Box, to: string) => {
    setEdits((all) => ({ ...all, [box]: to }));
    // Typed again, that box is no longer said to be wrong; the words stay until the next try.
    if (refused?.box === box) setRefused({ message: refused.message });
  };
  const role = value("role");
  const other = role === "other";
  /** A box typed into and now another thing than the form started from. */
  const typedInto = (box: Box) => edits[box] !== undefined && edits[box].trim() !== start[box].trim();
  const roleChanged = typedInto("role") || (other && typedInto("roleWords"));
  useReportUnsaved(
    onUnsaved,
    person ? `people-${person._id}` : "people-new",
    person ? `Changes to ${person.name}` : "New person",
    unsavedLines([
      ["From your contacts", contact?.primaryName],
      ["What they are", roleChanged && role ? (other ? value("roleWords") || PERSON_ROLE_WORDS.other : PERSON_ROLE_WORDS[role as PersonRole]) : ""],
      ["Name", changedWords(value("name"), start.name)],
      ["Company", changedWords(value("company"), start.company)],
      ["Phone", changedWords(value("phone"), start.phone)],
      ["Email", changedWords(value("email"), start.email)],
    ]),
    saving,
  );

  const listed = pickList?.contacts ?? [];
  const choices = [...(found && !listed.some((one) => one._id === found._id) ? [found] : []), ...listed];

  /** Said beside the button, and marked at the box it is about, which gets the keys. */
  function refuse(message: string, box?: Box) {
    setRefused({ message, box });
    if (box) document.getElementById(`${id}-${box}`)?.focus();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!role) return refuse(ROLE_MISSING, "role");
    const to = role as PersonRole;
    setSaving(true);
    setRefused(null);
    try {
      if (!base) {
        const filled = (box: Box) => (value(box).trim() ? { [box]: value(box) } : {});
        await add({
          transactionId: dealId,
          role: to,
          ...(to === "other" ? filled("roleWords") : {}),
          ...filled("name"),
          ...filled("company"),
          ...filled("phone"),
          ...filled("email"),
          ...(contact ? { contactId: contact._id } : {}),
        });
      } else {
        const changed = (box: "name" | "company" | "phone" | "email") => (typedInto(box) ? { [box]: value(box) } : {});
        await change({
          personId: base._id,
          expected: {
            role: base.role,
            roleWords: base.roleWords ?? null,
            name: base.name,
            company: base.company ?? null,
            phone: base.phone ?? null,
            email: base.email ?? null,
          },
          ...(to !== base.role ? { role: to } : {}),
          ...(to === "other" && (to !== base.role || typedInto("roleWords")) ? { roleWords: value("roleWords") } : {}),
          ...changed("name"),
          ...changed("company"),
          ...changed("phone"),
          ...changed("email"),
        });
      }
      onDone();
    } catch (cause) {
      const message = serverMessage(cause, notDone("").trim());
      if (message === DEAL_MESSAGES.personCrossed) {
        setCrossed(true);
        refuse(CROSSED_WORDS);
      } else {
        refuse(message, BOX_OF.find(([said]) => said === message)?.[1]);
      }
    } finally {
      setSaving(false);
    }
  }

  /** What was saved meanwhile into a box typed into, when it differs from what is typed. */
  const theirsFor = (box: Box) => (theirs[box] !== undefined && edits[box] !== undefined && theirs[box] !== edits[box] ? theirs[box] : undefined);
  /** The props that tie a box to its words under it, and mark it when a refusal is about it. */
  const said = (box: Box, hint?: boolean) => {
    const described = [hint ? `${id}-${box}-hint` : "", theirsFor(box) !== undefined ? `${id}-${box}-theirs` : ""].filter(Boolean).join(" ");
    return {
      id: `${id}-${box}`,
      ...(refused?.box === box ? { "aria-invalid": true as const } : {}),
      ...(described ? { "aria-describedby": described } : {}),
    };
  };
  const meanwhile = (box: Box) => {
    const was = theirsFor(box);
    return was === undefined ? null : (
      <p id={`${id}-${box}-theirs`} className={HINT}>
        Saved meanwhile: {box === "role" ? PERSON_ROLE_WORDS[was as PersonRole] : was || "(empty)"}
      </p>
    );
  };
  /** One box to type into: switched to read-only while saving, so a refusal can still give it the keys. */
  const box = (which: "roleWords" | "name" | "company" | "phone" | "email", label: string, more: { type?: string; max: number; hint?: string }) => (
    <div>
      <Label htmlFor={`${id}-${which}`}>{label}</Label>
      <Input
        className="mt-1.5"
        type={more.type}
        autoComplete="off"
        maxLength={more.max}
        readOnly={saving}
        value={value(which)}
        onChange={(event) => set(which, event.target.value)}
        {...said(which, more.hint !== undefined)}
      />
      {more.hint ? (
        <p id={`${id}-${which}-hint`} className={HINT}>
          {more.hint}
        </p>
      ) : null}
      {meanwhile(which)}
    </div>
  );

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-4" aria-label={person ? `Change ${person.name}` : "New person"}>
      {person ? null : (
        <div>
          <Label htmlFor={`${id}-contact`}>From your contacts (optional)</Label>
          <NativeSelect
            id={`${id}-contact`}
            className="mt-1.5"
            disabled={saving}
            value={contact?._id ?? ""}
            onChange={(event) => setContact(choices.find((one) => one._id === event.target.value) ?? null)}
            aria-describedby={`${id}-contact-hint`}
          >
            <option value="">{pickList === undefined ? "Loading your contacts…" : "No one: I will type their details"}</option>
            {choices.map((one) => (
              <option key={one._id} value={one._id}>
                {one.primaryName}
              </option>
            ))}
          </NativeSelect>
          {pickList?.more ? (
            <ContactSearchPicker
              label="Search for the person"
              disabled={saving}
              returnFocusTo={`${id}-contact`}
              onPick={(picked) => {
                if (saving) return;
                setFound(picked);
                setContact(picked);
              }}
            />
          ) : null}
          <p id={`${id}-contact-hint`} className={HINT}>
            {contact
              ? `Leave the boxes below empty to use ${contact.primaryName}’s name, phone and email. What you type instead is kept for this deal only.`
              : "Their name, phone and email are copied onto this deal, so you need not type them."}
          </p>
        </div>
      )}

      <div>
        <Label htmlFor={`${id}-role`}>What they are</Label>
        <NativeSelect className="mt-1.5" disabled={saving} value={role} onChange={(event) => set("role", event.target.value)} {...said("role")}>
          <option value="" disabled={person !== undefined}>
            Choose one
          </option>
          {PERSON_ROLES.map((one) => (
            <option key={one} value={one}>
              {PERSON_ROLE_WORDS[one]}
            </option>
          ))}
        </NativeSelect>
        {meanwhile("role")}
      </div>

      {other ? box("roleWords", "What they are, in your words", { max: DEAL_LIMITS.personRoleWords, hint: "For example Appraiser or Surveyor." }) : null}
      {box("name", "Name", { max: DEAL_LIMITS.personName })}
      {box("company", "Company (optional)", { max: DEAL_LIMITS.personCompany, hint: "Where they work, for example Gulf Shore Lending." })}
      {box("phone", "Phone (optional)", { type: "tel", max: DEAL_LIMITS.personPhone, hint: "Like (239) 555-0142: 7 digits, or 10 or more with the area code." })}
      {box("email", "Email (optional)", { type: "email", max: DEAL_LIMITS.personEmail, hint: "Like name@example.com. Nothing is sent to them from here." })}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : person ? "Save changes" : "Add"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onDone}>
          Cancel
        </Button>
        {refused ? (
          <p role="alert" className="text-sm text-destructive">
            Not saved: {refused.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
