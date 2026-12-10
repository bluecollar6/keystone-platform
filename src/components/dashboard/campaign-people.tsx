"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  type PersonRow,
  JOIN_PROBLEM_WORDS,
  PEOPLE_ADD_MAX,
  PEOPLE_COUNT_MAX,
  PEOPLE_SHOWN,
  WAITING_WORDS,
  WORKSPACE_PROBLEMS,
  emailsNamed,
  sendAtOrAfter,
  type JoinProblem,
  type PersonState,
  type WaitingProblem,
} from "../../../convex/lib/campaignText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { serverMessage } from "@/lib/server-message";

export type People = {
  rows: PersonRow[];
  counts: Record<PersonState, number>;
  waiting: Partial<Record<WaitingProblem, number>>;
  complete: boolean;
  more: boolean;
};

/**
 * The morning (Eastern) an email due at `due` goes: the first daily send at or after it, or after now when that has
 * passed. With the year when it is not this one.
 */
export function sendMorning(due: number, now: number = Date.now()): string {
  const eastern = { timeZone: "America/New_York" } as const;
  const send = new Date(sendAtOrAfter(Math.max(due, now)));
  const year = (at: Date) => at.toLocaleDateString("en-US", { ...eastern, year: "numeric" });
  return send.toLocaleDateString("en-US", {
    ...eastern, weekday: "short", month: "short", day: "numeric", ...(year(send) === year(new Date(now)) ? {} : { year: "numeric" }),
  });
}

/** What stops this person's emails now, when that is the thing to say (a campaign that is off stops everyone's). */
const stoppedBy = (row: PersonRow, campaignOn: boolean): WaitingProblem | null =>
  row.state === "in" && !row.unsettled && row.problem && (campaignOn || !WORKSPACE_PROBLEMS.has(row.problem)) ? row.problem : null;

/** Where a person stands, in words. */
export function personWords(row: PersonRow, campaignOn: boolean): string {
  const words = standsAt(row, campaignOn);
  if (row.unconfirmed.length === 0) return words;
  const named = emailsNamed(row.unconfirmed);
  return `${words}. ${named.charAt(0).toUpperCase()}${named.slice(1)} could not be confirmed as sent`;
}

function standsAt(row: PersonRow, campaignOn: boolean): string {
  const email = `email ${row.emailNumber}`;
  // Started and not settled comes before anything else: no date, and no reason it waits, would be true of it.
  if (row.unsettled && (row.state === "in" || row.state === "paused")) {
    const open = `Email ${row.emailNumber} is not confirmed yet: it may or may not have gone. It is never sent twice`;
    return row.state === "paused" ? `Paused. ${open}` : open;
  }
  if (row.state === "in") {
    const problem = stoppedBy(row, campaignOn);
    if (problem === "unsubscribed") return "Unsubscribed: they get no more of these emails";
    if (problem) return `Waiting: ${WAITING_WORDS[problem]}`;
    if (!campaignOn) return `Waiting for ${email}: the campaign is off`;
    if (row.heldUntil !== null && row.heldUntil > Date.now()) {
      return "Held: the email service did not answer this morning. It is tried again within the hour";
    }
    if (row.nextActionAt === null) return `Email ${row.emailNumber} is next`;
    const morning = `the morning of ${sendMorning(row.nextActionAt)}`;
    if (row.triedAgain) {
      const why = row.triedAgain === "refused" ? "the email service refused it" : "the email service was too busy";
      return `Email ${row.emailNumber} did not go: ${why}. It is tried again ${morning}`;
    }
    return `Email ${row.emailNumber} goes ${morning}`;
  }
  if (row.state === "paused") {
    if (row.problem === "contact_deleted") return `Paused before ${email}: ${WAITING_WORDS.contact_deleted}`;
    return row.triedAgain === "refused" ? `Paused before ${email}: the email service refused it` : `Paused before ${email}`;
  }
  // "Every" would not be known to be true when one could not be confirmed.
  if (row.state === "finished") return row.unconfirmed.length ? "Finished" : "Had every email";
  if (row.state === "taken_out") return `Taken out before ${email}`;
  return "Unsubscribed";
}

/** The counts, by where people stand. In a campaign that is off nobody is getting anything. */
const countWords = (campaignOn: boolean): Array<[PersonState, string]> => [
  ["in", campaignOn ? "getting the emails" : "in it"],
  ["paused", "paused"],
  ["finished", "had every email"],
  ["taken_out", "taken out"],
  ["unsubscribed", "unsubscribed"],
];

type Found = { _id: Id<"contacts">; primaryName: string; primaryEmail?: string; unsubscribed?: boolean };

/** The most people a search lists. */
const FOUND_MAX = 20;

/** Why a found contact cannot be picked, from what the list already shows; the server makes the full check. */
const pickProblem = (contact: Found): JoinProblem | null =>
  contact.unsubscribed ? "unsubscribed" : !contact.primaryEmail?.trim() ? "no_email" : null;

/**
 * A campaign's people: counts by where they stand, each person's row with what happens next for them, and, for
 * someone who can edit, adding people (found by name or email), pausing, letting go on and taking out.
 */
export function CampaignPeople({
  campaignId,
  campaignOn,
  people,
  canEdit,
}: {
  campaignId: Id<"dripCampaigns">;
  campaignOn: boolean;
  people: People | null | undefined;
  canEdit: boolean;
}) {
  const pause = useMutation(api.enrollments.pause);
  const resume = useMutation(api.enrollments.resume);
  const takeOut = useMutation(api.enrollments.cancel);
  const [asking, setAsking] = useState<PersonRow | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(label: string, run: () => Promise<unknown>) {
    setBusy(true);
    try {
      await run();
      toast.success(label);
    } catch (cause) {
      toast.error(serverMessage(cause, "That could not be changed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (row: PersonRow) => row.name ?? "A deleted contact";
  const countLine = people
    ? countWords(campaignOn).filter(([state]) => people.counts[state] > 0)
        .map(([state, words]) => `${people.counts[state].toLocaleString("en-US")} ${words}`)
        .join(" · ")
    : "";
  const waitingLine = people
    ? (Object.entries(people.waiting) as Array<[WaitingProblem, number]>).map(([problem, n]) => `${WAITING_WORDS[problem]} (${n})`).join(" · ")
    : "";

  return (
    <section aria-labelledby="campaign-people" className="space-y-4">
      <h2 id="campaign-people" className="font-display text-xl font-normal">
        People in this campaign
      </h2>
      {canEdit ? <AddPeople campaignId={campaignId} /> : null}

      {people === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the people…
        </p>
      ) : people === null || people.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
          Nobody has been added yet.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {countLine}
            {people.complete ? "" : ` (counted over the newest ${PEOPLE_COUNT_MAX.toLocaleString("en-US")} people added)`}
          </p>
          {waitingLine ? (
            <p className="text-sm text-error">
              Waiting{people.more ? ` (among the newest ${PEOPLE_SHOWN} shown)` : ""}: {waitingLine}. Their emails are not sent until that changes.
            </p>
          ) : null}
          {people.more ? (
            <p className="text-xs text-muted-foreground">The newest {PEOPLE_SHOWN} people added are shown.</p>
          ) : null}
          <ul aria-label="People in this campaign" className="divide-y divide-border rounded-xl bg-card ring-1 ring-foreground/[0.07]">
            {people.rows.map((row) => {
              const name = nameOf(row);
              const waiting = stoppedBy(row, campaignOn) !== null;
              return (
                <li key={row._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    {row.name !== null ? (
                      <Link href={`/dashboard/contacts/${row.contactId}`} className="break-words font-medium text-primary hover:underline">
                        {name}
                      </Link>
                    ) : (
                      <span className="font-medium text-muted-foreground">{name}</span>
                    )}
                    <p className={`text-sm ${waiting ? "text-error" : "text-muted-foreground"}`}>{personWords(row, campaignOn)}</p>
                  </div>
                  {canEdit && (row.state === "in" || row.state === "paused") ? (
                    <div className="flex gap-2">
                      {row.state === "in" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          aria-label={`Pause ${name}`}
                          onClick={() => void act(`Paused ${name}.`, () => pause({ id: row._id }))}
                        >
                          Pause
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy || row.name === null}
                          aria-label={`Let go on: ${name}`}
                          onClick={() => void act(`${name} goes on from email ${row.emailNumber}.`, () => resume({ id: row._id }))}
                        >
                          Let go on
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" disabled={busy} aria-label={`Take out ${name}`} onClick={() => setAsking(row)}>
                        Take out
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <AlertDialog open={asking !== null} onOpenChange={(open) => (open || busy ? undefined : setAsking(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Take {asking ? nameOf(asking) : ""} out of this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              They get no more of its emails. Adding them again later starts from the first email.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline" disabled={busy}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                const row = asking;
                if (!row) return;
                void act(`Took ${nameOf(row)} out.`, () => takeOut({ id: row._id })).then(() => setAsking(null));
              }}
            >
              Take out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Find people by name or email and add the ones picked; anyone the server refuses is listed with why. */
function AddPeople({ campaignId }: { campaignId: Id<"dripCampaigns"> }) {
  const add = useMutation(api.enrollments.enrollMany);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Map<Id<"contacts">, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const term = search.trim();
  const found = useAuthedQuery(api.contacts.list, term ? { search: term, limit: FOUND_MAX } : "skip") as Found[] | undefined;
  const full = picked.size >= PEOPLE_ADD_MAX;

  const toggle = (contact: Found) =>
    setPicked((now) => {
      const next = new Map(now);
      if (next.has(contact._id)) next.delete(contact._id);
      else next.set(contact._id, contact.primaryName);
      return next;
    });

  async function addPicked() {
    setBusy(true);
    setRefused([]);
    try {
      const result = await add({ campaignId, contactIds: [...picked.keys()] });
      if (result.added > 0) toast.success(result.added === 1 ? "Added 1 person." : `Added ${result.added} people.`);
      setRefused(result.refused.map((one) => `${one.name} ${JOIN_PROBLEM_WORDS[one.problem]}.`));
      setPicked(new Map());
    } catch (cause) {
      toast.error(serverMessage(cause, "Nobody was added. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/[0.07]">
      <div className="space-y-1.5">
        <Label htmlFor="campaign-people-find">Add people: find them by name or email</Label>
        <Input
          id="campaign-people-find"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-describedby="campaign-people-find-example"
          autoComplete="off"
        />
        <p id="campaign-people-find-example" className="text-xs text-muted-foreground">
          For example: Ana, or ana@example.com. Their first email goes at the first morning&apos;s send after you add them,
          unless it waits longer.
        </p>
      </div>
      {term ? (
        <p role="status" className="text-sm text-muted-foreground">
          {found === undefined
            ? "Looking…"
            : found.length === 0
              ? `Nobody matches “${term}”.`
              : found.length >= FOUND_MAX
                ? `Showing the first ${FOUND_MAX} matches. Type more of the name to find someone else.`
                : ""}
        </p>
      ) : null}
      {term && found !== undefined ? (
        found.length === 0 ? null : (
          <ul aria-label="People found" className="max-h-64 space-y-1 overflow-y-auto">
            {found.map((contact) => {
              const problem = pickProblem(contact);
              const id = `campaign-pick-${contact._id}`;
              const checked = picked.has(contact._id);
              return (
                <li key={contact._id} className="flex items-start gap-2 text-sm">
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={checked}
                    disabled={problem !== null || (full && !checked)}
                    aria-describedby={problem ? `${id}-why` : undefined}
                    onChange={() => toggle(contact)}
                  />
                  <label htmlFor={id} className="min-w-0 break-words">
                    {contact.primaryName}
                    {contact.primaryEmail ? <span className="text-muted-foreground"> · {contact.primaryEmail}</span> : null}
                    {problem ? (
                      <span id={`${id}-why`} className="block text-xs text-muted-foreground">
                        Cannot be added: {JOIN_PROBLEM_WORDS[problem]}.
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        )
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={busy || picked.size === 0}
          aria-describedby="campaign-people-add-why"
          onClick={() => void addPicked()}
        >
          {busy ? "Adding…" : picked.size === 0 ? "Add people" : picked.size === 1 ? "Add 1 person" : `Add ${picked.size} people`}
        </Button>
        <p id="campaign-people-add-why" className="text-xs text-muted-foreground">
          {picked.size === 0
            ? "Tick the people to add first."
            : full
              ? `${PEOPLE_ADD_MAX} picked, the most at a time.`
              : `Picked: ${[...picked.values()].join(", ")}`}
        </p>
      </div>
      {refused.length > 0 ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-3 text-sm">
          <p className="font-medium">Not added:</p>
          <ul className="list-disc pl-5">
            {refused.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
