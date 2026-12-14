"use client";

import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { useLocalToday } from "@/hooks/use-local-today";
import { DealCard } from "./deal-card";
import { api } from "../../../convex/_generated/api";
import { documentAddress } from "@/lib/deal-words";
import type { Id } from "../../../convex/_generated/dataModel";
import { DEAL_STATUS_WORDS, DEAL_TYPE_WORDS } from "../../../convex/lib/deals";

const LINK = "font-medium text-primary underline-offset-4 hover:underline";

/**
 * The contact page's Deals: this person's deals, newest first, each with its document links, and a way to start one;
 * then the deals they were picked onto as someone other than the client, with what they are there.
 */
export function ContactDeals({ contactId }: { contactId: Id<"contacts"> }) {
  const access = useEditAccess();
  const today = useLocalToday();
  const found = useAuthedQuery(api.transactions.forContact, { contactId, today }) as
    | FunctionReturnType<typeof api.transactions.forContact>
    | undefined;
  const alsoOn = useAuthedQuery(api.dealPeople.forContact, { contactId }) as FunctionReturnType<typeof api.dealPeople.forContact> | undefined;
  if (!found || !alsoOn) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading their deals…
      </p>
    );
  }
  return (
    <div className="space-y-5">
      {/* "None" only when the lists are whole: a list cut short with nothing in it says it could not be listed. */}
      {found.deals.length === 0 && !found.more ? (
        <p className="text-sm text-muted-foreground">
          {alsoOn.rows.length === 0 && !alsoOn.more ? "No deals with this person yet." : "Not the client on any deal yet."}
        </p>
      ) : null}
      {access ? (
        <Link
          href={`/dashboard/transactions/new?contact=${contactId}`}
          className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-primary transition-colors hover:border-gold/60 hover:bg-secondary-fixed"
        >
          Start a deal
        </Link>
      ) : access === false ? (
        <p className="text-sm text-muted-foreground">Only people who can edit can start a deal.</p>
      ) : null}
      {found.deals.length > 0 ? (
        <ul aria-label="Their deals, newest first" className="space-y-4">
          {found.deals.map((deal) => (
            <DealCard key={deal._id} deal={deal} today={today} about={`${DEAL_STATUS_WORDS[deal.status]} · ${DEAL_TYPE_WORDS[deal.type]}`}>
              {deal.documents.length > 0 ? (
                <div className="mt-3 border-t border-border pt-3 text-sm">
                  <h4 id={`deal-documents-${deal._id}`} className="text-muted-foreground">
                    Documents
                  </h4>
                  <ul aria-labelledby={`deal-documents-${deal._id}`} className="mt-1.5 space-y-1.5">
                    {deal.documents.map((doc) => (
                      <li key={doc._id} className="break-words">
                        {documentAddress(doc) ? (
                          <a href={documentAddress(doc)} target="_blank" rel="noopener noreferrer" className={LINK}>
                            {doc.name} <span className="sr-only">(opens in a new tab)</span>
                          </a>
                        ) : (
                          <>
                            {doc.name} <span className="text-muted-foreground">(this link cannot be opened)</span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                  {deal.moreDocuments ? (
                    <p className="mt-1.5 text-muted-foreground">
                      These are the newest {deal.documents.length}. The rest are on the deal&rsquo;s page.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </DealCard>
          ))}
        </ul>
      ) : null}
      {found.more ? (
        <p className="text-sm text-muted-foreground">
          {found.deals.length > 0 ? `These are the newest ${found.deals.length}.` : "Their deals could not be listed here."} Search for this
          person in{" "}
          <Link href="/dashboard/transactions" className={LINK}>
            Deals
          </Link>{" "}
          to see {found.deals.length > 0 ? "the rest" : "them"}.
        </p>
      ) : null}
      {alsoOn.more && alsoOn.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Deals they are on as someone other than the client could not be listed here{found.more && found.deals.length === 0 ? " either" : ""}.
        </p>
      ) : null}
      {alsoOn.rows.length > 0 ? (
        <section className="border-t border-border pt-5">
          <h4 id="contact-also-on" className="text-sm font-medium">
            Also on these deals
          </h4>
          <ul aria-labelledby="contact-also-on" className="mt-2 space-y-2 text-sm">
            {alsoOn.rows.map((row) => (
              <li key={row.dealId} className="break-words">
                <Link href={`/dashboard/transactions/${row.dealId}`} className={LINK}>
                  {row.propertyAddress}
                </Link>
                <span className="text-muted-foreground">
                  {" "}
                  · {row.roles.join(", ")} · {DEAL_STATUS_WORDS[row.status]}
                </span>
              </li>
            ))}
          </ul>
          {alsoOn.more ? <p className="mt-2 text-sm text-muted-foreground">These are the newest {alsoOn.rows.length} they are on.</p> : null}
        </section>
      ) : null}
    </div>
  );
}
