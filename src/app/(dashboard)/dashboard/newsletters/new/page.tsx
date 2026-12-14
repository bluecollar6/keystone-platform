"use client";

import { useState } from "react";
import Link from "next/link";
import { NEWSLETTERS, NewsletterForm } from "@/components/dashboard/newsletter-form";
import { useAnotherWorkspaceOpen } from "@/hooks/use-another-workspace";
import { useEditAccess } from "@/hooks/use-edit-access";

export default function NewNewsletterPage() {
  const now = useEditAccess();
  // Once open, the form stays while the sign-in is being checked again: nothing typed in it is saved yet.
  // Nor does another workspace opened meanwhile take it away, whatever they may do there.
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
  if (!access) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <p className="text-sm text-muted-foreground">Only people who can edit can write newsletters.</p>
        <Link href={NEWSLETTERS} className="inline-flex min-h-10 items-center text-sm text-primary hover:underline">
          Back to newsletters
        </Link>
      </div>
    );
  }
  return <NewsletterForm elsewhere={elsewhere} workspace={openedIn} />;
}
