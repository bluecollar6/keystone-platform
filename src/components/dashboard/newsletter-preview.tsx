"use client";

import Link from "next/link";
import { footerReason } from "../../../convex/lib/newsletterText";
import { SENDING_PROBLEM_LINES } from "../../../convex/lib/campaignText";
import type { MarketingProblem } from "../../../convex/lib/marketingReady";
import { bodyIsEmpty } from "../../../convex/lib/templateText";
import { safeHtml } from "@/lib/safe-html";
import { fillTemplatePreview, type PreviewAgent } from "@/lib/template-variables";

/** What newsletters.sender gives: what stops a send now, and the sender's own details. */
export type Sender = {
  problems: MarketingProblem[];
  repliesTo: string | null;
  nameMissing: boolean;
  agent: PreviewAgent;
  mailingAddress: string | null;
};

const BLANKS: Array<[keyof PreviewAgent, string]> = [
  ["agentPhone", "phone number"],
  ["agentEmail", "email address"],
];

/** The email as it arrives: an example contact, the sender's own details, and the footer every newsletter carries. */
export function NewsletterPreview({ subject, body, sender, live = false }: { subject: string; body: string; sender: Sender | undefined; live?: boolean }) {
  const blank = sender
    ? BLANKS.filter(([field]) => !sender.agent[field] && new RegExp(`\\{\\{\\s*${field}\\s*\\}\\}`).test(`${subject} ${body}`)).map(([, name]) => name)
    : [];
  const workspace = sender?.agent.companyName || "…";
  const whose = live ? "you" : "the sender";
  const noName = Boolean(sender?.nameMissing) && /\{\{\s*agentName\s*\}\}/.test(`${subject} ${body}`);
  return (
    <div>
      <p id="newsletter-preview-hint" className="text-xs text-muted-foreground">
        The contact, John Smith, is an example.{live ? " Updates as you type." : ""}
      </p>
      <div aria-label="Email preview" aria-describedby="newsletter-preview-hint" className="mt-2 rounded-lg border border-border bg-card p-5 text-foreground">
        <p className="break-words border-b border-border pb-3 text-sm font-semibold">{fillTemplatePreview(subject, sender?.agent, "text") || "(no subject)"}</p>
        {bodyIsEmpty(body) ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing written yet.</p>
        ) : (
          <div
            className="prose prose-sm mt-3 max-w-none break-words"
            dangerouslySetInnerHTML={{ __html: safeHtml(fillTemplatePreview(body, sender?.agent, "html")) }}
          />
        )}
        <p className="mt-6 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
          {workspace} · {sender ? (sender.mailingAddress ?? "(your mailing address goes here)") : "…"}
          <br />
          {footerReason(workspace)} <span className="underline">Unsubscribe</span> from these emails.
        </p>
      </div>
      {noName ? (
        <p role="status" className="mt-2 text-xs font-medium text-error">
          No name is saved for {whose}, so the email says {workspace} there.{live ? " Add your name in Personalize, or type it in yourself." : ""}
        </p>
      ) : null}
      {blank.length > 0 ? (
        <p role="status" className="mt-2 text-xs font-medium text-error">
          No {blank.join(" or ")} is saved for {whose}, so that spot is left blank in the email.{live ? " Take the field out, or type it in yourself." : ""}
        </p>
      ) : null}
    </div>
  );
}

/** At the top of each newsletter screen while nothing can be sent: every reason, the agent's own with where to do it. */
export function NewsletterNotice({ sender, canEdit }: { sender: Sender | undefined; canEdit: boolean }) {
  // Replies go to whoever sends: nothing for someone who may only look.
  const noReplies = canEdit && sender?.repliesTo === null;
  if (!sender || (sender.problems.length === 0 && !noReplies)) return null;
  const look = "font-medium text-primary underline underline-offset-2";
  return (
    <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm text-foreground">
      <p>Newsletters cannot be sent yet. {canEdit ? "You can write them now; nothing is sent until this is done:" : "Nothing is sent until this is done:"}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {sender.problems.map((problem) => {
          const { text, yours } = SENDING_PROBLEM_LINES[problem];
          return (
            <li key={problem}>
              {text}
              {yours && canEdit ? (
                <>
                  {" "}
                  <Link href="/dashboard/settings#mailing-address" className={look}>
                    Open Settings
                  </Link>
                </>
              ) : null}
            </li>
          );
        })}
        {noReplies ? (
          <li>
            Add your email address in Personalize, so their replies reach you.{" "}
            <Link href="/dashboard/personalize" className={look}>
              Open Personalize
            </Link>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
