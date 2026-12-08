"use client";
import { Suspense, type ReactNode } from "react";
import { useParams, useSelectedLayoutSegment } from "next/navigation";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";

/**
 * One Contacts screen for the list and for an open person. Because a layout stays
 * mounted while the page under it changes, opening a person (or going Back to the
 * list) keeps the list as it was instead of starting it again. Import has its own page.
 */
export default function ContactsLayout({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const params = useParams<{ id?: string }>();
  if (segment === "import") return children;
  return (
    <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading contacts…</p>}>
      <ContactWorkspace selectedId={params.id as Id<"contacts"> | undefined} />
      {children}
    </Suspense>
  );
}
