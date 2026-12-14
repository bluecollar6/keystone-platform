"use client";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { templateProblem } from "../../../convex/lib/templateText";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MarketingFooterPreview } from "@/components/dashboard/marketing-footer-preview";
import { useKeptWhile } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { safeHtml } from "@/lib/safe-html";
import { fillTemplatePreview, type PreviewAgent } from "@/lib/template-variables";

const uses = (text: string, field: "agentName" | "agentPhone" | "agentEmail") => new RegExp(`\\{\\{\\s*${field}\\s*\\}\\}`).test(text);

/** The agent's own details the template uses that nobody has filled in: they go out blank. */
function blankDetails(text: string, agent: PreviewAgent): string[] {
  return [
    !agent.agentPhone && !agent.withheld?.phone && uses(text, "agentPhone") ? "phone number" : "",
    !agent.agentEmail && !agent.withheld?.email && uses(text, "agentEmail") ? "email address" : "",
  ].filter(Boolean);
}

/**
 * How an email reads: an example contact, signed with the agent's own name, phone, email and company, and the footer
 * each one carries. `held`: another workspace is open, so the agent is not asked for again and stays as this workspace
 * last had it. Left out, it reads as it always has.
 */
export function TemplatePreview({ subject, body, live = false, held = false }: { subject: string; body: string; live?: boolean; held?: boolean }) {
  const agent = useKeptWhile(useAuthedQuery(api.templates.previewAgent, held ? "skip" : {}) as PreviewAgent | undefined, held);
  const words = `${subject} ${body}`;
  const blank = agent ? blankDetails(words, agent) : [];
  // Only what there is: a phone or an email nobody has filled in is not "filled in when the email is sent".
  const withheld = [agent?.withheld?.phone ? "phone" : "", agent?.withheld?.email ? "email" : ""].filter(Boolean);
  return (
    <div>
      <p id="template-preview-hint" className="text-xs text-muted-foreground">
        The contact, John Smith, is an example.{" "}
        {withheld.length > 0
          ? `The agent's ${agent?.nameMissing ? "company is the real one" : "name and company are the real ones"} these emails carry. Their ${withheld.join(" and ")} ${withheld.length > 1 ? "are" : "is"} filled in when the email is sent; only people who can edit see ${withheld.length > 1 ? "them" : "it"} here.`
          : agent?.nameMissing
            ? "The agent's phone, email and company are the real ones your emails carry."
            : "The agent's name, phone, email and company are the real ones your emails carry."}
        {live ? " Updates as you type." : ""}
      </p>
      <div aria-label="Email preview" aria-describedby="template-preview-hint" className="mt-2 rounded-lg border border-border bg-card p-5 text-foreground">
        <p className="border-b border-border pb-3 text-sm font-semibold">{fillTemplatePreview(subject, agent, "text") || "(no subject)"}</p>
        {templateProblem("body", body) === "Write the email." ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing written yet.</p>
        ) : (
          <div
            className="prose prose-sm mt-3 max-w-none break-words"
            dangerouslySetInnerHTML={{ __html: safeHtml(fillTemplatePreview(body, agent, "html")) }}
          />
        )}
        <MarketingFooterPreview workspace={agent?.companyName} mailingAddress={agent?.mailingAddress} />
      </div>
      {/* What needs doing first, in red; then the calm lines. */}
      {agent?.nameMissing && uses(words, "agentName") ? (
        <p role="status" className="mt-2 text-xs font-medium text-error">
          {agent.own
            ? `The email says ${agent.agentName} where your name goes. Add your name in Personalize, or type it in yourself.`
            : `The email says ${agent.agentName} where the workspace owner's name goes. They can add it in Personalize.`}
        </p>
      ) : null}
      {agent && blank.length > 0 ? (
        <p role="status" className="mt-2 text-xs font-medium text-error">
          {blankLine(blank, agent.own, live)}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">
        {agent?.mailingAddress === null
          ? 'The two lines at the bottom go on every campaign email. Campaign emails wait for your mailing address: add it in Settings, under "Mailing address for your emails".'
          : agent?.mailingAddress
            ? "The two lines at the bottom, with your mailing address, go on every campaign email."
            : "The two lines at the bottom go on every campaign email."}
      </p>
      {agent?.nameIsWorkspace && uses(words, "agentName") ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {agent.own
            ? `Your name here is ${agent.agentName}, the same as your workspace's. If that is not your name, change it in Personalize.`
            : `The workspace owner's name here is ${agent.agentName}, the same as the workspace's. If that is not their name, they can change it in Personalize.`}
        </p>
      ) : null}
      {agent?.signInEmail && uses(words, "agentEmail") ? (
        <p role="status" className="mt-2 text-xs font-medium">
          {agent.own
            ? `The email address in it, ${agent.agentEmail}, is the one you sign in with. To give out another, put it in Personalize.`
            : `The email address in it, ${agent.agentEmail}, is the one the workspace's owner signs in with. They can put another in Personalize.`}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The agent's details that go out blank, and where they are added: the workspace owner's own Personalize, which the
 * campaign's emails are signed from (campaignAgent). Someone else cannot change the owner's there.
 */
function blankLine(blank: string[], own: boolean | undefined, canEdit: boolean): string {
  const one = blank.length === 1;
  const what = blank.join(" or ");
  const spots = one ? "that spot is" : "those spots are";
  const [it, field] = one ? ["it", "field"] : ["them", "fields"];
  if (own) return `Your emails have no ${what} to fill in, so ${spots} left blank. Add ${it} in Personalize, take the ${field} out, or type ${it} in yourself.`;
  // Someone who may only look is offered nothing to do to the template.
  return `The workspace owner has no ${what} in Personalize, so ${spots} left blank. They can add ${it} there${canEdit ? `, or you can take the ${field} out or type ${it} in yourself` : ""}.`;
}

/** "Read it": one saved template as it reads, over the campaign. */
export function TemplateReader({ template, onClose }: { template: { _id: Id<"emailTemplates">; name: string } | null; onClose: () => void }) {
  const read = useAuthedQuery(api.templates.get, template ? { id: template._id } : "skip") as { subject: string; body: string } | null | undefined;
  return (
    <Dialog open={template !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{template?.name}</DialogTitle>
        </DialogHeader>
        {read ? (
          <TemplatePreview subject={read.subject} body={read.body} />
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {read === null ? "This template is not here any more. It may have been deleted." : "Loading the email…"}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
