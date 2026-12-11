"use client";

import { use, useState } from "react";
import { campaignFrom, TemplateForm } from "@/components/dashboard/template-form";
import { useTemplateAccess } from "@/components/dashboard/template-access";

export default function NewTemplatePage({ searchParams }: { searchParams: Promise<{ campaign?: string | string[] }> }) {
  const { campaign } = use(searchParams);
  const now = useTemplateAccess();
  // Once open, the form stays while the sign-in is being checked again: nothing typed in it is saved yet.
  const [known, setKnown] = useState(now);
  if (now !== undefined && now !== known) setKnown(now);
  const access = now ?? known;
  if (access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  return <TemplateForm canEdit={access} from={campaignFrom(campaign)} />;
}
