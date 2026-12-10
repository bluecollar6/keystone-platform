"use client";

import { use } from "react";
import { campaignFrom, TemplateForm } from "@/components/dashboard/template-form";
import { useTemplateAccess } from "@/components/dashboard/template-access";

export default function NewTemplatePage({ searchParams }: { searchParams: Promise<{ campaign?: string | string[] }> }) {
  const { campaign } = use(searchParams);
  const access = useTemplateAccess();
  if (access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  return <TemplateForm canEdit={access} from={campaignFrom(campaign)} />;
}
