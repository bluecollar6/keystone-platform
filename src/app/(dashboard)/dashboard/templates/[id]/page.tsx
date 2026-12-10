"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { campaignFrom, TemplateForm } from "@/components/dashboard/template-form";
import { useTemplateAccess } from "@/components/dashboard/template-access";

export default function TemplateEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ campaign?: string | string[]; made?: string | string[] }>;
}) {
  const { id } = use(params);
  const { campaign, made } = use(searchParams);
  const template = useAuthedQuery(api.templates.get, { id: id as Id<"emailTemplates"> });
  const access = useTemplateAccess();

  if (template === undefined || access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the template…
      </p>
    );
  }

  if (template === null) {
    return (
      <div className="mx-auto max-w-3xl py-20 text-center">
        <p className="text-muted-foreground">This template is not here. It may have been deleted.</p>
        <Link href="/dashboard/templates" className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Back to templates
        </Link>
      </div>
    );
  }

  // Keyed by the template, so opening another one starts the form afresh.
  return <TemplateForm key={template._id} template={template} canEdit={access} from={campaignFrom(campaign)} made={made === "1"} />;
}
