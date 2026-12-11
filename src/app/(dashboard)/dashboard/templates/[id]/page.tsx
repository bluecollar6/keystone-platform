"use client";

import { use, useState } from "react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { campaignFrom, TemplateForm, type SavedTemplate } from "@/components/dashboard/template-form";
import { useTemplateAccess } from "@/components/dashboard/template-access";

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
  const templateNow = useAuthedQuery(api.templates.get, { id: id as Id<"emailTemplates"> }) as SavedTemplate | null | undefined;
  const accessNow = useTemplateAccess();
  // Once open, the form stays while the sign-in is being checked again: what is typed in it is not saved yet.
  const [known, setKnown] = useState({ id, template: templateNow, access: accessNow });
  const before = known.id === id ? known : undefined;
  const template = templateNow === undefined ? before?.template : templateNow;
  const access = accessNow ?? before?.access;
  if (known.id !== id || !sameTemplate(known.template, template) || known.access !== access) setKnown({ id, template, access });

  if (template === undefined || access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the template…
      </p>
    );
  }

  // Keyed by the address, so opening another one starts the form afresh, and one deleted while open keeps its form.
  return <TemplateForm key={id} template={template} canEdit={access} from={campaignFrom(campaign)} made={made === "1"} />;
}
