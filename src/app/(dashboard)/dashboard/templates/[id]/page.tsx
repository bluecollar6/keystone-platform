"use client";

import { use, useState } from "react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { campaignFrom, TemplateForm, type SavedTemplate } from "@/components/dashboard/template-form";
import { useTemplateAccess } from "@/components/dashboard/template-access";
import { useAnotherWorkspaceOpen } from "@/hooks/use-another-workspace";

/** Judged by what they say, not by being the same object: one read twice must not count as a change, over and over. */
const sameTemplate = (one: SavedTemplate | null | undefined, other: SavedTemplate | null | undefined) =>
  one === other ||
  Boolean(one && other && one._id === other._id && one.name === other.name && one.subject === other.subject && one.body === other.body);

export default function TemplateEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ campaign?: string | string[]; made?: string | string[] }>;
}) {
  const { id } = use(params);
  const { campaign, made } = use(searchParams);
  // While another workspace is open in another tab, what the server says is about that one: the page holds still as
  // its own workspace last had it, and the template is not asked for meanwhile. Back again it is asked afresh, so its
  // first answer can only be this workspace's; until it comes the page holds on, so it never reads as deleted.
  // Not covered: the other workspace's answers arriving just BEFORE the page learns the workspace changed. Then, while
  // the hold lasts, the page says the template is not here or was deleted (where it is another workspace), and with
  // words typed the preview signs with the other workspace's agent and its footer, kept from that moment. Nothing can
  // be saved or made during the hold, and coming back everything is asked afresh and is this workspace's again.
  // Convex brings both answers in one step, so it is not expected.
  const { elsewhere, openedIn } = useAnotherWorkspaceOpen(id);
  const templateNow = useAuthedQuery(api.templates.get, elsewhere ? "skip" : { id: id as Id<"emailTemplates"> }) as
    | SavedTemplate
    | null
    | undefined;
  const accessNow = useTemplateAccess();
  const [wasAway, setWasAway] = useState(false);
  if (elsewhere && !wasAway) setWasAway(true);
  if (!elsewhere && wasAway && templateNow !== undefined) setWasAway(false);
  const held = elsewhere || (wasAway && templateNow === undefined);
  // Once open, the form stays while the sign-in is being checked again: what is typed in it is not saved yet.
  const [known, setKnown] = useState({ id, template: templateNow, access: accessNow });
  const before = known.id === id ? known : undefined;
  const template = templateNow === undefined || (held && before) ? before?.template : templateNow;
  const access = held && before ? before.access : (accessNow ?? before?.access);
  if (known.id !== id || !sameTemplate(known.template, template) || known.access !== access) setKnown({ id, template, access });

  if (template === undefined || access === undefined) {
    // Another workspace opened before it first came: it is not asked for meanwhile, so say why it does not come.
    if (held) {
      return (
        <p role="status" className="mx-auto max-w-3xl rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          Another workspace is open now, so this template cannot be shown here. In the tab where you changed workspace, go
          back to the one you opened this in: it shows again by itself.
        </p>
      );
    }
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the template…
      </p>
    );
  }

  // Keyed by the address, so opening another one starts the form afresh, and one deleted while open keeps its form.
  return (
    <TemplateForm
      key={id}
      template={template}
      canEdit={access}
      from={campaignFrom(campaign)}
      made={made === "1"}
      elsewhere={held}
      workspace={openedIn}
    />
  );
}
