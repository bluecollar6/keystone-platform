"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
function ContactsRoute() {
  const params = useSearchParams();
  return <ContactWorkspace key={params.toString()} />;
}
export default function ContactsPage() {
  return (
    <Suspense fallback={<p role="status">Loading contacts…</p>}>
      <ContactsRoute />
    </Suspense>
  );
}
