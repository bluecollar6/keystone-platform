"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { NEWSLETTERS, NewsletterForm, type Newsletter } from "@/components/dashboard/newsletter-form";
import { NewsletterStanding } from "@/components/dashboard/newsletter-standing";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";

export default function NewsletterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const newsletter = useAuthedQuery(api.newsletters.get, { id: id as Id<"newsletters"> }) as Newsletter | null | undefined;
  const access = useEditAccess();
  if (newsletter === undefined || access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the newsletter…
      </p>
    );
  }
  if (newsletter === null) {
    return (
      <div className="mx-auto max-w-3xl py-20 text-center">
        <p className="text-muted-foreground">This newsletter is not here. It may have been deleted.</p>
        <Link href={NEWSLETTERS} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Back to newsletters
        </Link>
      </div>
    );
  }
  // Keyed by the newsletter, so opening another one starts afresh.
  return newsletter.status === "draft" && access ? (
    <NewsletterForm key={newsletter._id} newsletter={newsletter} />
  ) : (
    <NewsletterStanding key={newsletter._id} newsletter={newsletter} canEdit={access} />
  );
}
