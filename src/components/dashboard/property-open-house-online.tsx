"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { displayPhone } from "../../../convex/lib/openHouseVisits";
import { Button } from "@/components/ui/button";

/** What a visitor who signed in online answered, and the boxes they ticked that did not count (openHouseVisits.list). */
export type OnlineAnswers = { timeline: string | null; preApproved: boolean; emailTicked: boolean; smsTicked: boolean; askWho: boolean };

/** How they signed in, what they answered, and why a box they ticked did not count. */
export function OnlineDetails({ online }: { online: OnlineAnswers }) {
  const ticked = [online.emailTicked ? "marketing emails" : "", online.smsTicked ? "texts" : ""].filter(Boolean);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {["Signed in online", online.timeline ? `Buying timeline: ${online.timeline}` : "", online.preApproved ? "Says they are pre-approved" : ""].filter(Boolean).join(" · ")}
      </p>
      {ticked.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          They ticked the box for {ticked.join(" and for ")}. It does not count, because the email or phone they typed was already in your contacts and anyone can type it.
        </p>
      ) : null}
    </>
  );
}

/** Signed in with a contact's email or phone under another name: the agent says whether they are the same person. */
export function WhoIsThis({
  visit,
  canEdit,
  buttonClass,
}: {
  visit: { _id: Id<"openHouseVisits">; contactId: Id<"contacts">; name: string; sheetName: string; sheetEmail: string | null; sheetPhone: string | null };
  canEdit: boolean;
  buttonClass: string;
}) {
  const sayWho = useMutation(api.openHouseVisits.sayWho);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // Only what the contact does not have: the rest is what they share.
  const also = [visit.sheetEmail, visit.sheetPhone ? displayPhone(visit.sheetPhone) : null].filter(Boolean).join(" · ");

  async function answer(choice: "same" | "new") {
    setBusy(true);
    setProblem("");
    try {
      const { name } = await sayWho({ id: visit._id, answer: choice });
      // True also when they were on the list already, and this second sign-in of theirs went.
      toast.success(`Done. ${name} is on the list for this open house.`);
    } catch (error) {
      setProblem((error instanceof Error ? error.message.match(/Uncaught Error: ([^\n]+)/)?.[1]?.trim() : undefined) || "Your answer could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label={`Who is ${visit.sheetName}?`} className="mt-2 rounded-lg bg-muted p-4">
      <p className="text-sm">
        {visit.sheetName} signed in with an email or phone number that is on{" "}
        <Link href={`/dashboard/contacts/${visit.contactId}`} className="font-medium text-primary hover:underline">
          {visit.name}
        </Link>{" "}
        in your contacts. Are they the same person?
      </p>
      {also ? <p className="mt-1 break-words text-sm text-muted-foreground">They also typed: {also}</p> : null}
      {canEdit ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" variant="outline" className={`${buttonClass} h-auto whitespace-normal text-left`} disabled={busy} onClick={() => void answer("same")}>
            Yes, they are {visit.name}
          </Button>
          <Button type="button" variant="outline" className={`${buttonClass} h-auto whitespace-normal text-left`} disabled={busy} onClick={() => void answer("new")}>
            No, add {visit.sheetName} as a new contact
          </Button>
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">An agent or owner can answer this.</p>
      )}
      {problem ? (
        <p role="alert" className="mt-2 text-sm text-error">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
