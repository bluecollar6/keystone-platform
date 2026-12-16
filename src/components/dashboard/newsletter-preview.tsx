"use client";

import Link from "next/link";
import { SENDING_PROBLEM_LINES } from "../../../convex/lib/campaignText";
import type { MarketingProblem } from "../../../convex/lib/marketingReady";
import { bodyIsEmpty } from "../../../convex/lib/templateText";
import { MarketingFooterPreview } from "@/components/dashboard/marketing-footer-preview";
import { safeHtml } from "@/lib/safe-html";
import { fillTemplatePreview, type PreviewAgent } from "@/lib/template-variables";

/** What newsletters.sender gives: what stops a send now, and the sender's own details. */
export type Sender = {
  problems: MarketingProblem[];
  repliesTo: string | null;
  nameMissing: boolean;
  nameIsWorkspace?: boolean;
  agent: PreviewAgent;
  mailingAddress: string | null;
};

const BLANKS: Array<[keyof PreviewAgent, string]> = [
  ["agentPhone", "phone number"],
  ["agentEmail", "email address"],
];

/**
 * The email as it arrives: an example contact, the sender's own details, and the footer every newsletter carries.
 * `as`: a real person it goes to, to show it as they would get it instead of the example.
 */
export function NewsletterPreview({
  subject,
  body,
  sender,
  live = false,
  as,
}: {
  subject: string;
  body: string;
  sender: Sender | undefined;
  live?: boolean;
  as?: { name: string; spouseName?: string };
}) {
  const person = as ? { primaryName: as.name, ...(as.spouseName ? { spouseName: as.spouseName } : {}) } : undefined;
  const blank = sender
    ? BLANKS.filter(([field]) => !sender.agent[field] && new RegExp(`\\{\\{\\s*${field}\\s*\\}\\}`).test(`${subject} ${body}`)).map(([, name]) => name)
    : [];
  const workspace = sender?.agent.companyName || "…";
  const whose = live ? "you" : "the sender";
  const usesName = /\{\{\s*agentName\s*\}\}/.test(`${subject} ${body}`);
  const noName = Boolean(sender?.nameMissing) && usesName;
  return (
    <div>
      <p id="newsletter-preview-hint" className="text-xs text-muted-foreground">
        {as ? `As ${as.name} would get it. Nothing is sent.` : "The contact, John Smith, is an example."}
        {live ? " Updates as you type." : ""}
      </p>
      <div aria-label="Email preview" aria-describedby="newsletter-preview-hint" className="mt-2 rounded-lg border border-border bg-card p-5 text-foreground">
        <p className="break-words border-b border-border pb-3 text-sm font-semibold">{fillTemplatePreview(subject, sender?.agent, "text", person) || "(no subject)"}</p>
        {bodyIsEmpty(body) ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing written yet.</p>
        ) : (
          <div
            // The gaps the writing box shows ("prose" styled nothing: no typography plugin is installed).
            className="mt-3 max-w-none break-words [&_p+p]:mt-3 [&_p+ul]:mt-3 [&_p+ol]:mt-3 [&_ul+p]:mt-3 [&_ol+p]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5"
            dangerouslySetInnerHTML={{ __html: safeHtml(fillTemplatePreview(body, sender?.agent, "html", person)) }}
          />
        )}
        <MarketingFooterPreview workspace={sender?.agent.companyName} mailingAddress={sender?.mailingAddress} />
      </div>
      {noName ? (
        <p role="status" className="mt-2 text-xs font-medium text-error">
          The email says {workspace} where {live ? "your" : "the sender's"} name goes.{live ? " Add your name in Personalize, or type it in yourself." : ""}
        </p>
      ) : null}
      {sender?.nameIsWorkspace && usesName ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {live
            ? `Your name here is ${workspace}, the same as your workspace's. If that is not your name, change it in Personalize.`
            : `The sender's name here is ${workspace}, the same as the workspace's.`}
        </p>
      ) : null}
      {blank.length > 0 ? (
        <p role="status" className="mt-2 text-xs font-medium text-error">
          {/* Signed by whoever sends it, from their own Personalize: where to add it is said to that person. */}
          No {blank.join(" or ")} is saved for {whose}, so that spot is left blank in the email.
          {live ? ` Add ${blank.length > 1 ? "them" : "it"} in Personalize, take the field out, or type it in yourself.` : ""}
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
            Open Personalize, check your email address and press Save, so their replies reach you.{" "}
            <Link href="/dashboard/personalize" className={look}>
              Open Personalize
            </Link>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
