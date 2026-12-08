"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useContactPages } from "@/hooks/use-contact-pages";
import { contactSearchText } from "../../../convex/lib/contactPaging";
import type { Id } from "../../../convex/_generated/dataModel";

export type PickedContact = { _id: Id<"contacts">; primaryName: string };
/** What contacts.pickList returns: the first 500 by name, and whether there are more. */
export type PickList = { contacts: PickedContact[]; more: boolean };

const MATCHES = 8;

/**
 * Under a contact picker that shows only the first 500 by name: a link that opens
 * a search through everyone. Choosing a match hands it back to the picker.
 */
export function ContactSearchPicker({
  label,
  disabled,
  onPick,
  returnFocusTo,
}: {
  /** What the search box is for, e.g. "Search for the seller". */
  label: string;
  disabled?: boolean;
  onPick: (contact: PickedContact) => void;
  /** The id of the picker this fills; keyboard focus goes back to it once a match is chosen. */
  returnFocusTo: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="mt-2 text-sm font-medium text-primary underline decoration-gold/60 underline-offset-4 disabled:opacity-50"
      >
        Not in the list? Search all your contacts
      </button>
    );
  }
  return (
    <div className="mt-2 space-y-2">
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={text}
        maxLength={200}
        autoFocus
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        // Enter searches as typing does; it must not send the form the picker sits in.
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
      />
      {contactSearchText(text) ? (
        <Matches
          search={text}
          onPick={(contact) => {
            onPick(contact);
            setText("");
            setOpen(false);
            // The search box is about to go; without this, focus would fall to the page itself.
            document.getElementById(returnFocusTo)?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

/** Up to eight people whose name, spouse, email or phone holds the text. Only mounted while there is text. */
function Matches({ search, onPick }: { search: string; onPick: (contact: PickedContact) => void }) {
  const list = useContactPages({ sort: "name", descending: false, search, unsubscribedOnly: false, needed: MATCHES });
  const current = list.search === contactSearchText(search);
  const matches = list.results.slice(0, MATCHES);
  const looking = !current || list.stillLooking;
  return (
    <div className="space-y-1">
      {matches.length ? (
        <ul className="overflow-hidden rounded-md border border-border">
          {matches.map((contact) => {
            const reach = contact.primaryEmail ?? contact.primaryPhone;
            return (
              <li key={contact._id} className="border-b border-border/70 last:border-b-0">
                <button
                  type="button"
                  onClick={() => onPick({ _id: contact._id, primaryName: contact.primaryName })}
                  className="block w-full break-words px-3 py-2 text-left text-sm hover:bg-secondary-fixed focus-visible:bg-secondary-fixed"
                >
                  {reach ? `${contact.primaryName} · ${reach}` : contact.primaryName}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {matches.length < MATCHES && looking ? (
        <p role="status" className="text-sm text-muted-foreground">
          Still looking through your contacts…
        </p>
      ) : !matches.length && current && list.exhausted ? (
        <p role="status" className="text-sm text-muted-foreground">
          Nobody by that name.
        </p>
      ) : null}
    </div>
  );
}
