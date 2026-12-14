"use client";

import { useEffect, useState } from "react";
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
  type PersonState,
  type PersonToAdd,
  type WaitingProblem,
} from "../../../convex/lib/campaignText";
import { goesWith, type SavedCampaign, type TemplateChoice } from "@/components/dashboard/campaign-form";
import { emailDates, sendMorning } from "@/lib/campaign-dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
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
import { useKeptWhile } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { serverMessage } from "@/lib/server-message";

export type People = {
  rows: PersonRow[];
  counts: Record<PersonState, number>;
  waiting: Partial<Record<WaitingProblem, number>>;
  complete: boolean;
  more: boolean;
};

/** What stops this person's emails now, when that is the thing to say (a campaign that is off stops everyone's). */
const stoppedBy = (row: PersonRow, campaignOn: boolean): WaitingProblem | null =>
  row.state === "in" && !row.unsettled && row.problem && (campaignOn || !WORKSPACE_PROBLEMS.has(row.problem)) ? row.problem : null;

/** Where a person stands, in words. */
export function personWords(row: PersonRow, campaignOn: boolean, nameOf?: (emailNumber: number) => string | undefined): string {
  const words = standsAt(row, campaignOn, nameOf?.(row.emailNumber));
  if (row.unconfirmed.length === 0) return words;
  const named = emailsNamed(row.unconfirmed);
  return `${words}. ${named.charAt(0).toUpperCase()}${named.slice(1)} could not be confirmed as sent`;
}

/** `name`: the template of the email this person gets next, as the campaign stands, when it is known. */
function standsAt(row: PersonRow, campaignOn: boolean, name?: string): string {
  const named = name ? `, “${name}”` : "";
  // "email 2, “Market update”" where it ends a clause; "Email 2, “Market update”," where words follow.
  const email = `email ${row.emailNumber}${named}`;
  const Email = `Email ${row.emailNumber}${named}${named ? "," : ""}`;
  // Started and not settled comes before anything else: no date, and no reason it waits, would be true of it.
  if (row.unsettled && (row.state === "in" || row.state === "paused")) {
    const open = `Email ${row.emailNumber} is not confirmed yet: it may or may not have gone. It is never sent twice`;
    return row.state === "paused" ? `Paused. ${open}` : open;
  }
  if (row.state === "in") {
    const problem = stoppedBy(row, campaignOn);
    if (problem === "unsubscribed") return "Unsubscribed: they get no more of these emails";
    // Which email is next, and, with the campaign on, the morning it would go once the reason is gone: the one the
    // sender itself would use (an overdue one goes the next morning, as for anyone). Off, no date is known.
    if (problem) {
      const when = campaignOn && row.nextActionAt !== null ? `, which would go the morning of ${sendMorning(row.nextActionAt)}` : "";
      return `Waiting for ${email}${when}: ${WAITING_WORDS[problem]}`;
    }
    if (!campaignOn) return `Waiting for ${email}: the campaign is off`;
    if (row.heldUntil !== null && row.heldUntil > Date.now()) {
      return "Held: the email service did not answer this morning. It is tried again within the hour";
    }
    if (row.nextActionAt === null) return `${Email} is next`;
    const morning = `the morning of ${sendMorning(row.nextActionAt)}`;
    if (row.triedAgain) {
      const why = row.triedAgain === "refused" ? "the email service refused it" : "the email service was too busy";
      return `${Email} did not go: ${why}. It is tried again ${morning}`;
    }
    return `${Email} goes ${morning}`;
  }
  if (row.state === "paused") {
    if (row.problem === "unsubscribed") return "Unsubscribed: they get no more of these emails";
    if (row.problem === "contact_deleted") return `Paused before ${email}: ${WAITING_WORDS.contact_deleted}`;
    return row.triedAgain === "refused" ? `Paused before ${email}: the email service refused it` : `Paused before ${email}`;
  }
  // "Every" would not be known to be true when one could not be confirmed.
  if (row.state === "finished") return row.unconfirmed.length ? "Finished" : "Had every email";
  // Never named: the record keeps the number, not the template, and the emails may have been put in another order
  // since, so a name could be one they already had.
  if (row.state === "taken_out") return `Taken out before email ${row.emailNumber}`;
  return "Unsubscribed";
}

/**
 * The counts, by where people stand. "Getting the emails" is only those whose next email can go: someone who
 * unsubscribed counts as that at once, someone with no address (say) as waiting, and while nothing can be sent nobody
 * is getting anything. That takes each person's row, so past the rows there are they are only said to be in it.
 */
/** Records still running or paused whose person has unsubscribed since: the list counts them as unsubscribed. */
function leavers(people: People) {
  const exact = !people.more;
  const settled = (state: PersonState) => (exact ? people.rows.filter((row) => row.state === state && !row.unsettled) : []);
  const open = settled("in");
  return {
    exact,
    open,
    leaving: open.filter((row) => row.problem === "unsubscribed").length,
    // Paused and unsubscribed since: unsubscribed is what they are.
    leavingPaused: settled("paused").filter((row) => row.problem === "unsubscribed").length,
  };
}

/** How many the list says are in it (running or paused, less anyone unsubscribed since), and whether that is "more than". */
export function inItCount(people: People): { people: number; more: boolean } {
  const { leaving, leavingPaused } = leavers(people);
  return { people: people.counts.in + people.counts.paused - leaving - leavingPaused, more: !people.complete };
}

export function countLine(people: People, sending: boolean): string {
  const { exact, open, leaving, leavingPaused } = leavers(people);
  const stuck = sending ? open.filter((row) => row.problem && row.problem !== "unsubscribed" && !WORKSPACE_PROBLEMS.has(row.problem)).length : 0;
  const { counts } = people;
  const paused = counts.paused - leavingPaused;
  // Where nobody is said to be getting the emails, paused people are counted among those in it, never as if they had
  // left: "2 in it (1 paused)". Beside "getting the emails" they are their own part, as they are not getting them.
  const together = !(sending && exact);
  const parts: Array<[number, string]> = [
    [counts.in - leaving - stuck + (together ? paused : 0), together ? (paused > 0 ? `in it (${paused.toLocaleString("en-US")} paused)` : "in it") : "getting the emails"],
    [stuck, "waiting"],
    [together ? 0 : paused, "paused"],
    [counts.finished, "had every email"],
    [counts.taken_out, "taken out"],
    [counts.unsubscribed + leaving + leavingPaused, "unsubscribed"],
  ];
  return parts.filter(([n]) => n > 0).map(([n, words]) => `${n.toLocaleString("en-US")} ${words}`).join(" · ");
}

/**
 * A campaign's people: counts by where they stand, each person's row with what happens next for them and the date of
 * each email still to come, and, for someone who can edit, adding people (found by name, email or tag), pausing,
 * resuming and taking out. `canSend` is whether emails can go out at all (undefined while that is found out).
 * `elsewhere`: another workspace is open now, so its templates are not asked for (the dates stay as this workspace's
 * say), and a question open then closes: nothing can be changed meanwhile.
 */
export function CampaignPeople({
  campaign,
  canSend,
  people,
  canEdit,
  elsewhere = false,
}: {
  campaign: SavedCampaign & { isActive: boolean };
  canSend: boolean | undefined;
  people: People | null | undefined;
  canEdit: boolean;
  elsewhere?: boolean;
}) {
  const campaignOn = campaign.isActive;
  const sending = campaignOn && canSend === true;
  const listed = useKeptWhile(
    useAuthedQuery(api.templates.list, elsewhere ? "skip" : {}) as { templates: TemplateChoice[] } | undefined,
    elsewhere,
  );
  const goes = goesWith(listed?.templates);
  const pause = useMutation(api.enrollments.pause);
  const resume = useMutation(api.enrollments.resume);
  const takeOut = useMutation(api.enrollments.cancel);
  const [asking, setAsking] = useState<PersonRow | null>(null);
  const [busy, setBusy] = useState(false);
  if (elsewhere && asking !== null) setAsking(null);

  async function act(label: string, run: () => Promise<unknown>) {
    if (elsewhere) return;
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
  /** The template of the campaign's email N as saved, when it is known (not deleted, the list loaded). */
  const emailName = (n: number) => listed?.templates.find((one) => one._id === campaign.steps[n - 1]?.templateId)?.name;
  const waitingLine = people
    ? (Object.entries(people.waiting) as Array<[WaitingProblem, number]>).map(([problem, n]) => `${WAITING_WORDS[problem]} (${n})`).join(" · ")
    : "";

  return (
    <section aria-labelledby="campaign-people" className="space-y-4">
      {/* Focusable from code only, so the button at the top of the page can land here. */}
      <h2 id="campaign-people" tabIndex={-1} className="font-display text-xl font-normal focus:outline-none">
        People in this campaign
      </h2>
      {canEdit ? <AddPeople campaignId={campaign._id} campaignOn={campaignOn} canSend={canSend} /> : null}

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
            {countLine(people, sending)}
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
              // The next email is in the line above; these are the ones after it.
              const later = emailDates(row, campaign.steps, sending, goes).slice(1);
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
                    <p className={`text-sm ${waiting ? "text-error" : "text-muted-foreground"}`}>{personWords(row, campaignOn, emailName)}</p>
                    {later.length > 0 ? (
                      <p className="text-sm text-muted-foreground">Then {later.map(({ email, date }) => `email ${email}: ${date}`).join(" · ")}</p>
                    ) : null}
                  </div>
                  {canEdit && (row.state === "in" || row.state === "paused") ? (
                    <div className="flex gap-2">
                      {row.state === "in" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-10"
                          disabled={busy}
                          aria-label={`Pause ${name}`}
                          onClick={() => void act(`Paused ${name}.`, () => pause({ id: row._id }))}
                        >
                          Pause
                        </Button>
                      ) : row.problem === "unsubscribed" ? null : (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-10"
                          disabled={busy || row.name === null}
                          aria-label={`Resume ${name}`}
                          onClick={() => void act(`Resumed ${name}: email ${row.emailNumber} is next.`, () => resume({ id: row._id }))}
                        >
                          Resume
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" className="min-h-10" disabled={busy} aria-label={`Take out ${name}`} onClick={() => setAsking(row)}>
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

/** Someone picked: their name, and the tag they were found by, when they were found by one. */
type Pick = { name: string; tag: string };

/** More than this many at once are added only after a confirm that says how many. */
const ADD_WITHOUT_ASKING = 5;
/** How long after the last keystroke the search is made. */
const TYPING_MS = 300;

/** What was typed, once the typing has stopped; an emptied box at once. */
function useTyped(typed: string): string {
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), typed ? TYPING_MS : 0);
    return () => clearTimeout(timer);
  }, [typed]);
  return typed ? settled : "";
}

/** Under the search box: when someone added now gets their first email, as the campaign stands. */
function firstEmailLine(campaignOn: boolean, canSend: boolean | undefined): string {
  if (!campaignOn) return "The campaign is off: nobody you add is emailed until you turn it on, and their wait for the first email starts then.";
  if (canSend === undefined) return "";
  return canSend
    ? "Their first email goes at the first morning's send after you add them, unless it waits longer."
    : "Nothing can be sent yet: the top of this page says what is missing. Nobody you add is emailed before that is done.";
}

/**
 * Find people by name, email or tag and add the ones picked; those in the campaign already are not listed, so people
 * just added leave the list by themselves. Anyone who was in it before is marked and only ever picked by hand.
 * People found by tag, and more than a few found any way, are added after a confirm that says how many. Anyone the
 * server refuses is listed with why.
 */
function AddPeople({ campaignId, campaignOn, canSend }: { campaignId: Id<"dripCampaigns">; campaignOn: boolean; canSend: boolean | undefined }) {
  const add = useMutation(api.enrollments.enrollMany);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [picked, setPicked] = useState<Map<Id<"contacts">, Pick>>(new Map());
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const [addedLine, setAddedLine] = useState("");
  const term = search.trim();
  const sent = useTyped(term);
  const looking = Boolean(term || tag);
  const answer = useAuthedQuery(
    api.enrollments.toAdd,
    sent || (tag && !term) ? { campaignId, ...(sent ? { search: sent } : {}), ...(tag ? { tag } : {}) } : "skip",
  ) as { people: PersonToAdd[]; more: boolean } | null | undefined;
  // Never the people found for something typed before: "Pick all" would pick them.
  const result = sent === term ? answer : undefined;
  const tagList = useAuthedQuery(api.tags.list, {}) as { tags: Array<{ name: string; count: number }>; complete: boolean } | undefined;
  const found = result?.people ?? [];
  const full = picked.size >= PEOPLE_ADD_MAX;
  // Never someone who was in it before: adding them again is the agent's own tick.
  const canPick = found.filter((one) => !one.problem && !one.before && !picked.has(one._id)).slice(0, PEOPLE_ADD_MAX - picked.size);
  const before = found.filter((one) => one.before && !one.problem).length;
  const what = `${term ? ` matches “${term}”` : ""}${tag ? `${term ? " and" : ""} has the tag “${tag}”` : ""}`;

  const toggle = (one: PersonToAdd) =>
    setPicked((now) => {
      const next = new Map(now);
      if (next.has(one._id)) next.delete(one._id);
      else next.set(one._id, { name: one.name, tag });
      return next;
    });
  const pickAll = () => setPicked((now) => new Map([...now, ...canPick.map((one) => [one._id, { name: one.name, tag }] as const)]));

  const picks = [...picked.values()];
  const asks = picks.some((one) => one.tag) || picks.length > ADD_WITHOUT_ASKING;
  const oneTag = picks.length > 0 && picks.every((one) => one.tag === picks[0].tag) ? picks[0].tag : "";
  const people = picked.size === 1 ? "1 person" : `${picked.size} people`;

  async function addPicked() {
    setConfirming(false);
    setBusy(true);
    setRefused([]);
    try {
      const done = await add({ campaignId, contactIds: [...picked.keys()] });
      // Said in the box, where it stays until the next search or pick; the search is cleared, so nothing under it
      // reads as "nobody found" straight after people were added.
      if (done.added > 0) {
        setAddedLine(`Added ${done.added === 1 ? "1 person" : `${done.added} people`}.${campaignOn ? "" : " Next: turn the campaign on."}`);
        setSearch("");
        setTag("");
      }
      setRefused(done.refused.map((one) => `${one.name} ${JOIN_PROBLEM_WORDS[one.problem]}.`));
      setPicked(new Map());
    } catch (cause) {
      toast.error(serverMessage(cause, "Nobody was added. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/[0.07]">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="campaign-people-find">Add people: find them by name or email</Label>
          <Input
            id="campaign-people-find"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setAddedLine("");
            }}
            aria-describedby="campaign-people-find-example"
            autoComplete="off"
          />
          <p id="campaign-people-find-example" className="text-xs text-muted-foreground">
            For example: Ana, or ana@example.com. {firstEmailLine(campaignOn, canSend)}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="campaign-people-tag">Or by tag</Label>
          <NativeSelect
            id="campaign-people-tag"
            value={tag}
            onChange={(event) => {
              setTag(event.target.value);
              setAddedLine("");
            }}
          >
            <option value="">Any tag</option>
            {tagList?.tags
              .filter((one) => one.count > 0 || one.name === tag)
              .map((one) => (
                <option key={one.name} value={one.name}>
                  {tagList.complete ? `${one.name} (${one.count})` : one.name}
                </option>
              ))}
          </NativeSelect>
        </div>
      </div>
      {looking ? (
        <p role="status" className="text-sm text-muted-foreground">
          {result === undefined
            ? "Looking…"
            : found.length === 0
              ? `Nobody else${what}${result?.more ? " among the contacts that could be looked through" : ""}. People already in this campaign are not shown here.`
              : result?.more
                ? `Showing the first ${found.length}. Once you add some, the next ones come up; or type more of the name.`
                : ""}
        </p>
      ) : null}
      {/* Nobody found: where a new person is added. No contact form here; leaving with changes not saved asks first. */}
      {looking && result !== undefined && found.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Not in your contacts yet?{" "}
          <Link href="/dashboard/contacts" className="font-medium text-primary underline underline-offset-2">
            Add them in Contacts
          </Link>
          , then come back here to add them to this campaign.
        </p>
      ) : null}
      {looking && found.length > 0 ? (
        <>
          {canPick.length > 0 || before > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              {canPick.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={pickAll}>
                  {canPick.length === 1 ? "Pick the 1 who can be added" : `Pick all ${canPick.length} who can be added`}
                </Button>
              ) : null}
              {before > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {before === 1 ? "1 person was" : `${before} people were`} in this campaign before. To send it to them again from the first
                  email, tick them yourself.
                </p>
              ) : null}
            </div>
          ) : null}
          <ul aria-label="People found" className="max-h-64 space-y-1 overflow-y-auto">
            {found.map((one) => {
              const id = `campaign-pick-${one._id}`;
              const checked = picked.has(one._id);
              const note = one.problem
                ? `Cannot be added: ${JOIN_PROBLEM_WORDS[one.problem]}.`
                : one.before
                  ? "Was in this campaign before."
                  : null;
              return (
                <li key={one._id} className="flex items-start gap-2 text-sm">
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={checked}
                    disabled={one.problem !== null || (full && !checked)}
                    aria-describedby={note ? `${id}-note` : undefined}
                    onChange={() => toggle(one)}
                  />
                  <label htmlFor={id} className="min-w-0 break-words">
                    {one.name}
                    {one.email ? <span className="text-muted-foreground"> · {one.email}</span> : null}
                    {note ? (
                      <span id={`${id}-note`} className="block text-xs text-muted-foreground">
                        {note}
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={busy || picked.size === 0}
          aria-describedby="campaign-people-add-why"
          onClick={() => (asks ? setConfirming(true) : void addPicked())}
        >
          {busy ? "Adding…" : picked.size === 0 ? "Add people" : `Add ${people}`}
        </Button>
        {picked.size > 0 && !busy ? (
          <Button type="button" variant="ghost" onClick={() => setPicked(new Map())}>
            Pick nobody
          </Button>
        ) : null}
        <p id="campaign-people-add-why" className="min-w-0 text-xs text-muted-foreground">
          {picked.size === 0
            ? "Tick the people to add first."
            : `${full ? `${PEOPLE_ADD_MAX} picked, the most at a time: ` : "Picked: "}${picks.map((one) => one.name).join(", ")}`}
        </p>
      </div>
      {/* Always there, so what is put in it is read out. */}
      <p role="status" className="text-sm font-medium empty:hidden">
        {addedLine}
      </p>
      <AlertDialog open={confirming} onOpenChange={(open) => (open ? undefined : setConfirming(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Add {people}
              {oneTag ? ` tagged ${oneTag}` : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {picked.size === 1 ? "They get" : "Each of them gets"} every email in this campaign, starting with the first.{" "}
              {!campaignOn
                ? "It is off now, so nobody is emailed until you turn it on."
                : canSend === false
                  ? "Nothing can be sent yet: the top of this page says what is missing."
                  : canSend
                    ? "The first email goes at the next morning's send, unless it waits longer."
                    : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="outline">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void addPicked();
              }}
            >
              Add {people}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
