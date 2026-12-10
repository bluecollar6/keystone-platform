"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import Link from "next/link";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { Button } from "@/components/ui/button";
import { bouncedLine } from "@/lib/email-bounce";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { bounceFor } from "../../../convex/lib/emailBounce";
import type { ComposeDetails } from "./email-compose-modal";

const EmailCompose = dynamic(() => import("./email-compose-modal").then((m) => m.EmailComposeModal));

type Person = Pick<Doc<"contacts">, "_id" | "primaryName" | "primaryEmail" | "spouseEmail" | "unsubscribed" | "emailBounces">;
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

/** The contact page's "Write an email": the button, and why it is off whenever it is. */
export function ContactComposeEmail({ contact }: { contact: Person }) {
  const canEdit = useEditAccess();
  const details = useAuthedQuery(api.communications.composeDetails, canEdit ? { contactId: contact._id } : "skip") as
    | ComposeDetails
    | null
    | undefined;
  const [open, setOpen] = useState(false);

  const to = contact.primaryEmail?.trim();
  const copyTo = contact.spouseEmail?.trim();
  const bounce = bounceFor(contact, to);
  const why =
    canEdit === false ? (
      "Only people who can edit can send emails."
    ) : !to ? (
      "Add their email address first."
    ) : contact.unsubscribed ? (
      "They asked not to get your emails."
    ) : bounce ? (
      bouncedLine(bounce.at)
    ) : details === null ? (
      "This person is no longer in your contacts."
    ) : !details ? null : !details.ready ? (
      <>
        Sending email from here is not set up yet. You can{" "}
        <a href={`mailto:${to}`} className={linkClass}>
          write to them from your own email program
        </a>
        .
      </>
    ) : !details.replyTo ? (
      <>
        Add your email address in{" "}
        <Link href="/dashboard/personalize" className={linkClass}>
          Personalize
        </Link>{" "}
        first, so their reply reaches you.
      </>
    ) : null;

  return (
    <section className="mt-8 border-t pt-7" aria-labelledby="compose-email-heading">
      <h3 id="compose-email-heading" className="mb-3 text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        Email
      </h3>
      <Button
        className="w-full justify-start"
        variant="outline"
        disabled={!canEdit || !details || why !== null}
        aria-describedby={why ? "compose-email-why" : undefined}
        onClick={() => setOpen(true)}
      >
        Write an email
      </Button>
      {why ? (
        <p id="compose-email-why" className="mt-2 text-sm leading-6 text-muted-foreground">
          {why}
        </p>
      ) : null}
      {open && details && to ? (
        <EmailCompose
          contactId={contact._id}
          contactName={contact.primaryName}
          to={to}
          copyTo={copyTo && copyTo.toLowerCase() !== to.toLowerCase() ? copyTo : undefined}
          copyProblem={
            details.copyStopped ? "They asked not to get emails." : bounceFor(contact, copyTo) ? "The last email to this address bounced." : undefined
          }
          details={details}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </section>
  );
}
