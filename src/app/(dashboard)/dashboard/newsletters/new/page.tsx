"use client";

import Link from "next/link";
import { NEWSLETTERS, NewsletterForm } from "@/components/dashboard/newsletter-form";
import { useEditAccess } from "@/hooks/use-edit-access";

export default function NewNewsletterPage() {
  const access = useEditAccess();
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
  return <NewsletterForm />;
}
