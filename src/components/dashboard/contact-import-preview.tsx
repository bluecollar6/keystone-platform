"use client";

import type { ImportedContact } from "@/lib/contact-import";

type Address = NonNullable<ImportedContact["mailingAddress"]>;

function AddressLines({ address }: { address: Address }) {
  return <div className="break-words text-sm leading-6">
    <p>{address.street}</p>
    <p>{[address.city, [address.state, address.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</p>
  </div>;
}

export function ContactImportPreview({ contacts, startIndex }: { contacts: ImportedContact[]; startIndex: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
      <div aria-hidden="true" className="hidden grid-cols-[1fr_1.25fr_1.25fr] gap-6 border-b border-outline-variant bg-surface-container-low px-5 py-3 text-sm font-semibold text-on-surface-variant lg:grid">
        <span>Contact & household</span><span>Email & phone</span><span>Mailing addresses</span>
      </div>
      <ol start={startIndex + 1} aria-label="Contact preview" className="divide-y divide-outline-variant">
        {contacts.map((contact, index) => (
          <li key={startIndex + index} className="px-4 py-5 sm:px-5">
            <div className="grid min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-[1fr_1.25fr_1.25fr] lg:gap-6">
              <div className="min-w-0">
                <div className="flex items-baseline gap-3">
                  <span className="shrink-0 text-xs tabular-nums text-on-surface-variant">{startIndex + index + 1}.</span>
                  <p className="break-words font-semibold text-on-surface">{contact.primaryName || "Missing name"}</p>
                </div>
                {contact.spouseName && <p className="mt-2 break-words text-sm text-on-surface-variant"><span className="block text-xs">Household member</span>{contact.spouseName}</p>}
                {!!contact.tags?.length && <div className="mt-3 flex flex-wrap gap-1.5">{contact.tags.map((tag) => <span key={tag} className="max-w-full break-words rounded-md bg-surface-container px-2 py-1 text-xs text-on-surface-variant">{tag}</span>)}</div>}
                {contact.source && <p className="mt-2 break-words text-xs text-on-surface-variant">Source: {contact.source}</p>}
              </div>
              <div className="min-w-0 space-y-3 text-sm leading-6">
                <div>
                  <p className="text-xs text-on-surface-variant lg:sr-only">Email & phone</p>
                  {contact.primaryEmail && <p className="break-all">{contact.primaryEmail}</p>}
                  {contact.primaryPhone && <p className="tabular-nums">{contact.primaryPhone}</p>}
                  {!contact.primaryEmail && !contact.primaryPhone && <p className="text-on-surface-variant">No email or phone</p>}
                </div>
                {(contact.spouseEmail || contact.spousePhone) && <div>
                  <p className="text-xs text-on-surface-variant">Household member</p>
                  {contact.spouseEmail && <p className="break-all">{contact.spouseEmail}</p>}
                  {contact.spousePhone && <p className="tabular-nums">{contact.spousePhone}</p>}
                </div>}
              </div>
              <div className="min-w-0 space-y-3 sm:col-span-2 lg:col-span-1">
                {contact.mailingAddress ? <div><p className="text-xs text-on-surface-variant">Mailing address</p><AddressLines address={contact.mailingAddress} /></div> : <p className="text-sm text-on-surface-variant">No mailing address</p>}
                {contact.secondaryAddress && <div><p className="text-xs text-on-surface-variant">Secondary address</p><AddressLines address={contact.secondaryAddress} /></div>}
              </div>
            </div>
            {contact.notes && <details className="mt-4 text-sm">
              <summary className="w-fit cursor-pointer rounded-sm py-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">Notes & additional details</summary>
              <p className="mt-2 whitespace-pre-wrap break-words leading-6 text-on-surface-variant">{contact.notes}</p>
            </details>}
          </li>
        ))}
      </ol>
    </div>
  );
}
