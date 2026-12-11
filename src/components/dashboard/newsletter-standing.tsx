"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { sendingLine, sentWord } from "../../../convex/lib/newsletterText";
import { NEWSLETTERS, type Newsletter } from "@/components/dashboard/newsletter-form";
import { NewsletterNotice, NewsletterPreview, type Sender } from "@/components/dashboard/newsletter-preview";
import { Button } from "@/components/ui/button";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { peopleLabel, whenLabel } from "@/lib/newsletter-recipients";
import { serverMessage } from "@/lib/server-message";

type Missed = { people: Array<{ contactId: Id<"contacts"> | null; name: string; email: string; why: "refused" | "unconfirmed" | "bounced" }>; more: boolean };

const WHY: Record<Missed["people"][number]["why"], string> = {
  refused: "the email service refused their address",
  unconfirmed: "could not be confirmed, so they may or may not have got it",
  bounced: "their mail server sent it back",
};

const sentTo = (newsletter: Newsletter) => peopleLabel({ count: newsletter.stats?.sent ?? 0, more: false });

/** Where it stands, as a heading and a sentence. */
function standing(newsletter: Newsletter): { title: string; line: string } {
  const line = sendingLine(newsletter) ?? "";
  switch (newsletter.status) {
    case "draft":
      return { title: "Draft", line: "It has not been sent." };
    case "scheduled":
      return {
        title: newsletter.scheduledAt ? `Goes on ${whenLabel(newsletter.scheduledAt)}` : "Scheduled",
        line: "It starts within 5 minutes of that time. Who gets it is checked again when it goes.",
      };
    case "sending":
      return { title: "Sending now", line: `${line} You can leave this page; it carries on.` };
    case "sent":
      return {
        title: sentWord(newsletter),
        line: [newsletter.sentAt ? `${whenLabel(newsletter.sentAt)}.` : "", line || `Sent to ${sentTo(newsletter)}.`].filter(Boolean).join(" "),
      };
    case "failed":
      return { title: "Not sent", line };
  }
}

/** Who it goes to, in words. */
function whoLine(newsletter: Newsletter): string {
  if (newsletter.recipientFilter === "all") return "All contacts";
  if (newsletter.recipientFilter === "manual") return "People chosen one by one";
  const now = newsletter.recipientTags ?? [];
  // One removed, and given again by a rename since, is simply one of its tags.
  const removed = (newsletter.removedTags ?? []).filter((tag) => !now.includes(tag));
  const tags = [...now, ...removed.map((tag) => `${tag} (removed since)`)];
  return newsletter.recipientFilter === "tags" && tags.length > 0 ? `People with the ${tags.length === 1 ? "tag" : "tags"} ${tags.join(", ")}` : "Not chosen yet";
}

/** A newsletter that is not being written: waiting, sending, sent or not sent, with what can be done about it. */
export function NewsletterStanding({ newsletter, canEdit }: { newsletter: Newsletter; canEdit: boolean }) {
  const { _id: id, status } = newsletter;
  const unschedule = useMutation(api.newsletters.unschedule);
  const stop = useMutation(api.newsletters.stop);
  const carryOn = useMutation(api.newsletters.carryOn);
  const reopen = useMutation(api.newsletters.reopen);
  const sender = useAuthedQuery(api.newsletters.sender, { id }) as Sender | undefined;
  const missed = useAuthedQuery(api.newsletters.notReached, status === "sent" ? { id } : "skip") as Missed | null | undefined;
  const [busy, setBusy] = useState(false);
  const { title, line } = standing(newsletter);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(done);
    } catch (cause) {
      toast.error(serverMessage(cause, "That could not be done. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const blocked = Boolean(sender?.problems.length);
  // Ended by something that may be over now; every reason can be tried again, with the same words.
  const canCarryOn = status === "sent" && newsletter.stoppedEarly === true && newsletter.stopReason !== undefined;
  const nothingWent = status === "failed" && (newsletter.stats?.sent ?? 0) + (newsletter.unconfirmed ?? 0) === 0;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link href={NEWSLETTERS} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to newsletters
      </Link>
      <h1 className="break-words text-2xl text-primary">{newsletter.name}</h1>
      {status === "scheduled" || canCarryOn || nothingWent ? <NewsletterNotice sender={sender} canEdit={canEdit} /> : null}
      <section aria-labelledby="newsletter-standing" className="space-y-3 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
        <h2 id="newsletter-standing" className="font-display text-xl font-normal">
          {title}
        </h2>
        <p role="status" className="text-sm">
          {line}
        </p>
        <dl className="text-sm text-muted-foreground">
          <div>
            <dt className="inline font-medium">Who gets it: </dt>
            <dd className="inline break-words">{whoLine(newsletter)}</dd>
          </div>
          {sender?.repliesTo ? (
            <div>
              <dt className="inline font-medium">Replies go to: </dt>
              <dd className="inline break-words">{sender.repliesTo}</dd>
            </div>
          ) : null}
        </dl>
        {!canEdit ? (
          <p className="text-sm text-muted-foreground">Only people who can edit can change or send newsletters.</p>
        ) : status === "scheduled" ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void run(() => unschedule({ id }), "Taken back. It is a draft again and will not be sent until you send it.")}>
            Take it back to change it
          </Button>
        ) : status === "sending" ? (
          <div className="space-y-2">
            <Button type="button" variant="outline" disabled={busy} aria-describedby="newsletter-stop-note" onClick={() => void run(() => stop({ id }), "Stopped. The rest will not be sent.")}>
              Stop sending
            </Button>
            <p id="newsletter-stop-note" className="text-xs text-muted-foreground">
              Emails already handed over still arrive (up to 20 more). You can carry on afterwards.
            </p>
          </div>
        ) : canCarryOn ? (
          <div className="space-y-2">
            <Button type="button" disabled={busy || blocked || sender === undefined} aria-describedby="newsletter-carry-note" onClick={() => void run(() => carryOn({ id }), "Sending to the rest.")}>
              Send to the rest
            </Button>
            <p id="newsletter-carry-note" className="text-xs text-muted-foreground">
              {blocked
                ? "It cannot carry on yet. The top of this page says what is missing."
                : "Nobody who got it, or may have got it, is sent it again."}
            </p>
          </div>
        ) : nothingWent ? (
          <Button type="button" disabled={busy} onClick={() => void run(() => reopen({ id }), "It is a draft again. Change what you need, then send it.")}>
            Change it and try again
          </Button>
        ) : null}
      </section>
      {missed && missed.people.length > 0 ? (
        <section aria-labelledby="newsletter-missed" className="space-y-3">
          <h2 id="newsletter-missed" className="font-display text-xl font-normal">
            Who it did not surely reach
          </h2>
          <ul aria-labelledby="newsletter-missed" className="space-y-2 text-sm">
            {missed.people.map((person, at) => (
              <li key={at} className="break-words">
                {person.contactId ? (
                  <Link href={`/dashboard/contacts/${person.contactId}`} className="font-medium text-primary underline underline-offset-2">
                    {person.name}
                  </Link>
                ) : (
                  <span className="font-medium">{person.name}</span>
                )}
                {person.email ? ` (${person.email})` : ""}: {WHY[person.why]}.
              </li>
            ))}
          </ul>
          {missed.more ? <p className="text-xs text-muted-foreground">There may be more; only the first are named here.</p> : null}
        </section>
      ) : null}
      <section aria-labelledby="newsletter-words">
        <h2 id="newsletter-words" className="font-display text-xl font-normal">
          The email
        </h2>
        <NewsletterPreview subject={newsletter.subject} body={newsletter.body} sender={sender} />
      </section>
    </div>
  );
}
