"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";

type ConsentRecord = {
  _id: string;
  action: "granted" | "revoked";
  source: "contact_form" | "open_house" | "stop_reply" | "agent_removed";
  phone: string | null;
  disclosure: string | null;
  pageUrl: string | null;
  detail: string | null;
  createdAt: number;
};

export type TextingConsent = {
  status: "none" | "granted" | "revoked";
  since: number | null;
  blockedReason: string | null;
  /** The contact's phones that asked for no texts, on this contact or anywhere else in the workspace. */
  stopped?: { numbers: string[]; since: number; all: boolean; own: boolean } | null;
  records: ConsentRecord[];
};

/** Which phones are stopped, and that there is no way back here yet: nothing that reads like a button to look for. */
function stoppedLine(stopped: NonNullable<TextingConsent["stopped"]>): string {
  const [first, second] = stopped.numbers;
  const which = second
    ? `Texts stay off for both numbers, ${first} and ${second}.`
    : stopped.all
      ? `Texts stay off for ${first}.`
      : `The number that was stopped is ${first}. Texts stay off for this whole contact.`;
  return `${which} Only a text saying START from ${second ? "those numbers" : "that number"} could turn them back on, and that does not work here yet.`;
}

const SOURCE_LABELS: Record<ConsentRecord["source"], string> = {
  contact_form: "ticked the texting box on your contact form",
  open_house: "ticked the texting box at an open house sign-in",
  stop_reply: "replied STOP to a text",
  agent_removed: "you stopped texts for them",
};

const when = (value: number) =>
  new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** Loads texting consent for a contact. Undefined while loading. */
export function useTextingConsent(contactId: Id<"contacts">) {
  return useAuthedQuery(api.consent.forContact, { contactId }) as
    | TextingConsent
    | null
    | undefined;
}

/**
 * Shows whether this contact can be texted, why not when they cannot, and the
 * record of what they agreed to. The agent can stop texts here; only the
 * contact can agree to them, by ticking the box on a form.
 */
export function ContactTextingConsent({
  contactId,
  consent,
  canEdit,
}: {
  contactId: Id<"contacts">;
  consent: TextingConsent | null | undefined;
  canEdit: boolean;
}) {
  const stopTexting = useMutation(api.consent.stopTexting);
  const [showHistory, setShowHistory] = useState(false);
  const [stopping, setStopping] = useState(false);

  if (!consent) return null;

  const stopped = consent.stopped ?? null;
  const headline = stopped && !stopped.own
    ? `${stopped.numbers.length > 1 ? "These numbers" : "This number"} asked to stop texts on ${when(stopped.since)}`
    : consent.status === "granted"
      ? `Agreed to texts${consent.since ? ` on ${when(consent.since)}` : ""}`
      : consent.status === "revoked"
        ? `Asked not to be texted${consent.since ? ` on ${when(consent.since)}` : ""}`
        : "Has not agreed to texts";

  const stop = async () => {
    setStopping(true);
    try {
      await stopTexting({ contactId });
      toast.success("Texts stopped for this contact");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not stop texts");
    } finally {
      setStopping(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card px-3.5 py-3 text-sm" data-testid="texting-consent">
      <p className="font-medium">{headline}</p>
      {stopped ? (
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{stoppedLine(stopped)}</p>
      ) : consent.blockedReason && consent.status !== "revoked" ? (
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{consent.blockedReason}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {consent.records.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowHistory((open) => !open)}>
            {showHistory ? "Hide record" : "Show record"}
          </Button>
        )}
        {canEdit && consent.status === "granted" && !stopped && (
          <Button variant="outline" size="sm" disabled={stopping} onClick={stop}>
            {stopping ? "Stopping…" : "Stop texts"}
          </Button>
        )}
      </div>
      {showHistory && (
        <ul className="mt-3 space-y-3 border-t pt-3 text-xs leading-5">
          {consent.records.map((record) => (
            <li key={record._id}>
              <p>
                <span className="font-medium">{when(record.createdAt)}</span>
                {" · "}
                {/* A tick carries a note only when it did not count (lib/smsConsent). */}
                {record.action === "revoked" ? "Stopped" : record.detail ? "Did not count" : "Agreed"}: {SOURCE_LABELS[record.source]}
                {record.phone ? ` (${record.phone})` : ""}
              </p>
              {record.disclosure && (
                <p className="mt-1 text-muted-foreground">They were shown: “{record.disclosure}”</p>
              )}
              {record.pageUrl && <p className="mt-1 break-all text-muted-foreground">Page: {record.pageUrl}</p>}
              {record.detail && <p className="mt-1 text-muted-foreground">Note: {record.detail}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
