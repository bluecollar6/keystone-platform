"use client";

import type { ImportedContact } from "@/lib/contact-import";
import { CONTACT_SOURCE_LABELS, contactSourceFromText } from "../../../convex/lib/contactSource";

type Address = NonNullable<ImportedContact["mailingAddress"]>;

function AddressLines({ address }: { address: Address }) {
  return <div className="break-words text-sm leading-6">
    <p>{address.street}</p>
    <p>{[address.city, [address.state, address.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</p>
  </div>;
}

/** What will be saved as how you met: the product's own wording, or a plain warning that it will be left empty. */
function sourceLine(text: string) {
  const known = contactSourceFromText(text);
  return known ? `Source: ${CONTACT_SOURCE_LABELS[known]}` : `Source: not recognised (\u201c${text}\u201d), will be left empty`;
}

export function ContactImportPreview({ contacts, startIndex }: { contacts: ImportedContact[]; startIndex: number }) {
  return (
    <div className="overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07]">
      <div aria-hidden="true" className="hidden grid-cols-[1fr_1.25fr_1.25fr] gap-6 border-b bg-muted px-6 py-3 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground lg:grid">
        <span>Contact & household</span><span>Email & phone</span><span>Mailing addresses</span>
      </div>
      <ol start={startIndex + 1} aria-label="Contact preview" className="divide-y divide-border">
        {contacts.map((contact, index) => (
          <li key={startIndex + index} className="px-4 py-5 transition-colors hover:bg-secondary-fixed sm:px-6">
            <div className="grid min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-[1fr_1.25fr_1.25fr] lg:gap-6">
              <div className="min-w-0">
                <div className="flex items-baseline gap-3">
                  <span className="w-6 shrink-0 text-xs tabular-nums text-gold-deep">{startIndex + index + 1}.</span>
                  <p className="break-words font-display text-base text-foreground">{contact.primaryName || "Missing name"}</p>
                </div>
                {contact.spouseName && <p className="mt-2 break-words pl-9 text-sm text-foreground"><span className="block text-xs text-muted-foreground">Household member</span>{contact.spouseName}</p>}
                {!!contact.tags?.length && <div className="mt-3 flex flex-wrap gap-1.5 pl-9">{contact.tags.map((tag) => <span key={tag} className="inline-flex min-h-5 max-w-full items-center break-words rounded-md border border-border bg-secondary px-2 text-xs font-medium text-secondary-foreground">{tag}</span>)}</div>}
                {contact.source && <p className="mt-2 break-words pl-9 text-xs text-muted-foreground">{sourceLine(contact.source)}</p>}
              </div>
              <div className="min-w-0 space-y-3 text-sm leading-6">
                <div>
                  <p className="text-xs text-muted-foreground lg:sr-only">Email & phone</p>
                  {contact.primaryEmail && <p className="break-all">{contact.primaryEmail}</p>}
                  {contact.primaryPhone && <p className="tabular-nums">{contact.primaryPhone}</p>}
                  {!contact.primaryEmail && !contact.primaryPhone && <p className="text-muted-foreground">No email or phone</p>}
                </div>
                {(contact.spouseEmail || contact.spousePhone) && <div>
                  <p className="text-xs text-muted-foreground">Household member</p>
                  {contact.spouseEmail && <p className="break-all">{contact.spouseEmail}</p>}
                  {contact.spousePhone && <p className="tabular-nums">{contact.spousePhone}</p>}
                </div>}
              </div>
              <div className="min-w-0 space-y-3 sm:col-span-2 lg:col-span-1">
                {contact.mailingAddress ? <div><p className="text-xs text-muted-foreground">Mailing address</p><AddressLines address={contact.mailingAddress} /></div> : <p className="text-sm text-muted-foreground">No mailing address</p>}
                {contact.secondaryAddress && <div><p className="text-xs text-muted-foreground">Secondary address</p><AddressLines address={contact.secondaryAddress} /></div>}
              </div>
            </div>
            {contact.notes && <details className="mt-4 text-sm lg:pl-9">
              <summary className="w-fit cursor-pointer rounded-sm py-1 font-medium text-primary underline-offset-4 decoration-gold/60 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">Notes & additional details</summary>
              <p className="mt-2 whitespace-pre-wrap break-words leading-6 text-muted-foreground">{contact.notes}</p>
            </details>}
          </li>
        ))}
      </ol>
    </div>
  );
}
