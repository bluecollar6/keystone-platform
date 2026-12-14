"use client";

import { use, useState } from "react";
import { campaignFrom, TemplateForm } from "@/components/dashboard/template-form";
import { useTemplateAccess } from "@/components/dashboard/template-access";
import { useAnotherWorkspaceOpen } from "@/hooks/use-another-workspace";

export default function NewTemplatePage({ searchParams }: { searchParams: Promise<{ campaign?: string | string[] }> }) {
  const { campaign } = use(searchParams);
  const now = useTemplateAccess();
  // Once open, the form stays while the sign-in is being checked again: nothing typed in it is saved yet. Nor does
  // another workspace opened meanwhile take it away, whatever they may do there.
  const { elsewhere, openedIn } = useAnotherWorkspaceOpen("new");
  const [known, setKnown] = useState(now);
  if (now !== undefined && now !== known && !elsewhere) setKnown(now);
  const access = elsewhere ? known : (now ?? known);
  if (access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }
  return <TemplateForm canEdit={access} from={campaignFrom(campaign)} elsewhere={elsewhere} workspace={openedIn} />;
}
