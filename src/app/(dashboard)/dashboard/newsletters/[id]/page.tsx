"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { NEWSLETTERS, NewsletterForm, sameNewsletter, type Newsletter } from "@/components/dashboard/newsletter-form";
import { NewsletterStanding } from "@/components/dashboard/newsletter-standing";
import { useAnotherWorkspaceOpen } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";

export default function NewsletterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const newsletterNow = useAuthedQuery(api.newsletters.get, { id: id as Id<"newsletters"> }) as Newsletter | null | undefined;
  const accessNow = useEditAccess();
  // Once open, the form stays while the sign-in is being checked again: what is typed in it is not saved yet.
  const [known, setKnown] = useState({ id, newsletter: newsletterNow, access: accessNow, writing: false });
  const before = known.id === id ? known : undefined;
  // What they may do in another workspace opened meanwhile says nothing about this one, nor takes the form away. Nor is
  // what the server says of the newsletter then kept: coming back, it would read as deleted until the answer came.
  const { elsewhere, openedIn } = useAnotherWorkspaceOpen(id);
  const newsletter = newsletterNow === undefined || (elsewhere && before) ? before?.newsletter : newsletterNow;
  const access = elsewhere ? before?.access : (accessNow ?? before?.access);
  // Opened as a draft, it stays the form's: if it is sent or deleted somewhere else, only the form knows of words not
  // saved yet. With none, the form shows what this page says of it.
  const writing = access === true && (newsletter?.status === "draft" || before?.writing === true);
  if (known.id !== id || !sameNewsletter(known.newsletter, newsletter) || known.access !== access || known.writing !== writing) {
    setKnown({ id, newsletter, access, writing });
  }
  if (newsletter === undefined || access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the newsletter…
      </p>
    );
  }
  // Keyed by the address, so opening another one starts afresh, and one deleted while open keeps its form.
  // While another workspace is open, the server answers for that one: this newsletter is not in it, which says nothing
  // of whether it was deleted.
  const standing =
    newsletter === null || elsewhere ? (
      <div className="mx-auto max-w-3xl py-20 text-center">
        <p className="text-muted-foreground">
          {elsewhere
            ? "Another workspace is open now, so this newsletter cannot be shown here. In the tab where you changed workspace, go back to the one it is in."
            : "This newsletter is not here. It may have been deleted."}
        </p>
        <Link href={NEWSLETTERS} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Back to newsletters
        </Link>
      </div>
    ) : (
      <NewsletterStanding key={id} newsletter={newsletter} canEdit={access} />
    );
  return writing ? <NewsletterForm key={id} newsletter={newsletter} otherwise={standing} elsewhere={elsewhere} workspace={openedIn} /> : standing;
}
