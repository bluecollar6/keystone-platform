"use client";

import { Suspense, useState } from "react";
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
import { DEAL_MESSAGES } from "../../../../../../convex/lib/deals";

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

/**
 * Started from a person's page (?contact=their id), they are already chosen, and Back and Cancel go to their Deals.
 * Started from a house under contract (?property=its id), the form comes filled in from the house and the deal is
 * linked to it; Back and Cancel go to the house.
 */
function NewDeal() {
  const access = useEditAccess();
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get("contact");
  const fromHouse = params.get("property");
  const person = useAuthedQuery(api.transactions.clientFromAddress, from ? { id: from } : "skip") as
    | FunctionReturnType<typeof api.transactions.clientFromAddress>
    | undefined;
  const houseNow = useAuthedQuery(api.transactions.houseForNewDeal, fromHouse ? { id: fromHouse } : "skip") as
    | FunctionReturnType<typeof api.transactions.houseForNewDeal>
    | undefined;
  // The house as it was first loaded, kept for the page's life: the house gaining this very deal before the save
  // answers, or a colleague archiving it meanwhile, never swaps the form out. The save itself then says why it is refused.
  const [firstHouse, keepHouse] = useState<{ answer: NonNullable<typeof houseNow> | null } | null>(null);
  if (houseNow !== undefined && firstHouse === null) keepHouse({ answer: houseNow });
  const house = firstHouse ? firstHouse.answer : houseNow;
  const [unsaved, report] = useUnsaved();
  const leaveWarning = useLeaveWarning(
    Object.keys(unsaved).length > 0,
    leavingSays(
      Object.values(unsaved),
      "What you typed for this deal is lost if you leave now.",
      "This deal is still being started. If you leave now, you may not see whether it worked.",
    ),
  );
  const back = house
    ? `/dashboard/properties/${house._id}`
    : person
      ? `/dashboard/contacts/${person._id}?show=deals`
      : "/dashboard/transactions";
  const backWords = house ? `Back to ${house.address}` : person ? `Back to ${person.primaryName}` : "Back to deals";
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href={back}
        className="inline-flex min-h-10 max-w-full items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="min-w-0 break-words">{backWords}</span>
      </Link>
      <h1 className="text-2xl text-primary">New deal</h1>
      {access === undefined || (access && from && person === undefined) || (access && fromHouse && house === undefined) ? (
        <Loading />
      ) : access && house?.dealId ? (
        <p role="status" className="text-sm text-muted-foreground">
          This house already has a deal.{" "}
          <Link href={`/dashboard/transactions/${house.dealId}`} className="font-medium text-primary underline-offset-4 hover:underline">
            Open its deal
          </Link>
        </p>
      ) : access && house?.problem ? (
        <p role="status" className="text-sm text-muted-foreground">
          {house.problem}
        </p>
      ) : access ? (
        <>
          {from && !person ? (
            <p role="status" className="text-sm text-muted-foreground">
              That person is no longer in your contacts. Choose someone else.
            </p>
          ) : null}
          {fromHouse && !house ? (
            <p role="status" className="text-sm text-muted-foreground">
              {DEAL_MESSAGES.houseGone}
            </p>
          ) : null}
          <DealForm
            house={house ?? undefined}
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
