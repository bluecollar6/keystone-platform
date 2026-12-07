"use client";
import { Suspense, use } from "react";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
export default function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading household…</p>}>
      <ContactWorkspace key={id} selectedId={id as Id<"contacts">} />
    </Suspense>
  );
}
