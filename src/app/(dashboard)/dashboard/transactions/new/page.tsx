"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { leavingSays, useUnsaved } from "@/hooks/use-unsaved";
import { DealForm } from "@/components/dashboard/deal-form";
import { api } from "../../../../../../convex/_generated/api";

// The page reads its address (?contact), which Next asks to sit inside a Suspense boundary.
export default function NewDealPage() {
  return (
    <Suspense fallback={<Loading />}>
      <NewDeal />
    </Suspense>
  );
}

function Loading() {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      Loading…
    </p>
  );
}

/** Started from a person's page (?contact=their id), they are already chosen, and Back and Cancel go to their Deals. */
function NewDeal() {
  const access = useEditAccess();
  const router = useRouter();
  const from = useSearchParams().get("contact");
  const person = useAuthedQuery(api.transactions.clientFromAddress, from ? { id: from } : "skip") as
    | FunctionReturnType<typeof api.transactions.clientFromAddress>
    | undefined;
  const [unsaved, report] = useUnsaved();
  const leaveWarning = useLeaveWarning(
    Object.keys(unsaved).length > 0,
    leavingSays(
      Object.values(unsaved),
      "What you typed for this deal is lost if you leave now.",
      "This deal is still being started. If you leave now, you may not see whether it worked.",
    ),
  );
  const back = person ? `/dashboard/contacts/${person._id}?show=deals` : "/dashboard/transactions";
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href={back}
        className="inline-flex min-h-10 max-w-full items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="min-w-0 break-words">{person ? `Back to ${person.primaryName}` : "Back to deals"}</span>
      </Link>
      <h1 className="text-2xl text-primary">New deal</h1>
      {access === undefined || (access && from && person === undefined) ? (
        <Loading />
      ) : access ? (
        <>
          {from && !person ? (
            <p role="status" className="text-sm text-muted-foreground">
              That person is no longer in your contacts. Choose someone else.
            </p>
          ) : null}
          <DealForm
            person={person ?? undefined}
            onUnsaved={report}
            onSaved={(id) => {
              report("details", "Details", "");
              toast.success("Deal started.");
              router.push(`/dashboard/transactions/${id}`);
            }}
            onCancel={() => router.push(back)}
          />
          {leaveWarning}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Only people who can edit can start a deal.</p>
      )}
    </div>
  );
}
