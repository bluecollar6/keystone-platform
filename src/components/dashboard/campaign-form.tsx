"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  CAMPAIGN_LIMITS,
  campaignNameProblem,
  campaignVersion,
  delayProblem,
  movesEmails,
  movingEmailsWarning,
  sendDelay,
  stepsProblem,
  WAS_TEXT_STEP,
  waitWords,
  type PeopleInItRefusal,
  type PersonRow,
} from "../../../convex/lib/campaignText";
import { Button } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useKeptWhile } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { TemplateReader } from "@/components/dashboard/template-preview";
import {
  campaignBeingMade,
  clearCampaignDraft,
  followCampaignBeingMade,
  readCampaignDraft,
  signedOutSince,
  waitForCampaignBeingMade,
  writeCampaignDraft,
  type CampaignDraft,
} from "@/lib/campaign-drafts";
import { emailDates } from "@/lib/campaign-dates";
import { serverMessage } from "@/lib/server-message";

type Step = { delayDays: number; templateId: Id<"emailTemplates">; channel: "email" | "sms" };
export type SavedCampaign = { _id: Id<"dripCampaigns">; name: string; steps: Step[] };
export type TemplateChoice = { _id: Id<"emailTemplates">; name: string; cannotFill: string[] };

/**
 * One email as typed: the wait is kept as typed so a half-typed number is not replaced under the caret. `wasText`
 * marks a step saved as a text message (old data), which saving turns into an email.
 */
type Row = { key: number; templateId: string; delay: string; wasText: boolean };
type Copy = { name: string; rows: Row[] };

const LIST = "/dashboard/campaigns";
/** The Add an email button, the box to go to when a campaign has no emails. */
const ADD_EMAIL = "campaign-add-email";
/** The one toast with Undo for a removed email: a newer one takes its place. */
const UNDO_REMOVE = "campaign-undo-remove";
/** The key of the email added on coming back from writing a template here. */
const ADDED_KEY = -1;
/** The line saying why Add an email is off, the place to go instead while it is. */
const ADD_REASON = "campaign-add-reason";
/** Under the wait of an email after the first, when it is not a whole number of days from 1 to 365. */
const LATER_WAIT = `Type a wait of 1 to ${CAMPAIGN_LIMITS.delayDays} days: every email after the first waits at least a day.`;
/**
 * From email 3 on, how long after email 1 this one goes: the waits of emails 2 to this one, each as it is sent (a later
 * 0 goes as 1). Each wait counts from the email before's send, and anything that holds one up only makes it later, so
 * it is true of everyone, however far along, as "at the soonest". `typed`: waits being typed, where a total is said only
 * while every one of them is a wait that can be saved.
 */
function sinceFirst(rows: Row[], at: number, typed: boolean): string {
  if (at < 2) return "";
  const waits = rows.slice(1, at + 1).map((row) => parsedDelay(row.delay));
  if (waits.some((days) => (typed ? delayProblem(days, false) !== null : delayProblem(days, true) !== null))) return "";
  const days = waits.reduce((sum, days, n) => sum + sendDelay(days, n + 1), 0);
  return ` (${days} days after email 1 at the soonest)`;
}
/** "X", "X and Y", "X, Y and Z". */
const listOf = (parts: string[]) => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);
/** After the number of people who had finished: it is the server's, as of the save it refused. */
const RETURNING_AS_OF = "That count is from when you pressed Save. If more have finished since, you are asked again.";
const toRows = (steps: Step[], firstKey = 0): Row[] =>
  steps.map((step, at) => ({ key: firstKey + at, templateId: step.templateId, delay: String(step.delayDays), wasText: step.channel !== "email" }));

/** The server's refusal of a save that moves emails while people are in the campaign, or null for any other answer. */
function peopleInIt(cause: unknown): PeopleInItRefusal | null {
  const data: unknown = cause instanceof ConvexError ? cause.data : null;
  return typeof data === "object" && data !== null && "code" in data && data.code === "people_in_it" ? (data as PeopleInItRefusal) : null;
}
/** Whether a save changes how long an email that stays in its place waits. */
const rewaits = (saved: Step[], rows: Row[]) => saved.some((step, at) => rows[at] !== undefined && parsedDelay(rows[at].delay) !== step.delayDays);
const copyOf = (campaign: SavedCampaign | undefined): Copy =>
  campaign ? { name: campaign.name, rows: toRows(campaign.steps) } : { name: "", rows: [] };
const fromDraft = (draft: CampaignDraft): Copy => ({
  name: draft.name,
  rows: draft.rows.map((row, at) => ({ ...row, key: at, wasText: false })),
});
const toDraft = (copy: Copy): CampaignDraft => ({ name: copy.name, rows: copy.rows.map(({ templateId, delay }) => ({ templateId, delay })) });

/** Judged by everything they say, not by being the same object: one read twice must not count as a change, over and over. */
export const sameRecord = (one: unknown, other: unknown) => one === other || JSON.stringify(one) === JSON.stringify(other);
/** Whether each email of a campaign would go, not wait: its template is here and every field in it can be filled in. */
export const goesWith = (templates: TemplateChoice[] | undefined) => (step: { templateId: string }) =>
  templates?.some((template) => template._id === step.templateId && template.cannotFill.length === 0) ?? false;
/** Said of a new one refused after its form was left. */
const notMade = (name: string, cause: unknown) => `"${name.trim()}" was not made. ${serverMessage(cause, "The server did not accept it.")}`;
const asText = (copy: Copy) => JSON.stringify([copy.name, copy.rows.map((row) => [row.templateId, row.delay])]);
const parsedDelay = (delay: string) => (delay.trim() === "" ? Number.NaN : Number(delay));
const toSteps = (rows: Row[]): Step[] =>
  rows.map((row) => ({ delayDays: parsedDelay(row.delay), templateId: row.templateId as Id<"emailTemplates">, channel: "email" }));

/** A wait as it is kept once saved: "03" is 3. */
const tidyDelay = (delay: string) => String(parsedDelay(delay));
/** What the server has of a form that was saved. */
const asSaved = (sent: Copy): Copy => ({
  name: sent.name.trim(),
  rows: sent.rows.map((row) => ({ ...row, delay: tidyDelay(row.delay), wasText: false })),
});
/** The form once `sent` was saved: what was sent reads as it was saved, what was changed since stays as it is. */
const onceSaved = (sent: Copy, now: Copy): Copy => {
  const were = new Map(sent.rows.map((row) => [row.key, row.delay]));
  return {
    name: now.name === sent.name ? sent.name.trim() : now.name,
    rows: now.rows.map((row) =>
      were.has(row.key) ? { ...row, delay: were.get(row.key) === row.delay ? tidyDelay(row.delay) : row.delay, wasText: false } : row,
    ),
  };
};

/** "{{a}}", "{{a}} and {{b}}", "{{a}}, {{b}} and {{c}}". */
const listFields = (fields: string[]) =>
  fields.length === 1 ? fields[0] : `${fields.slice(0, -1).join(", ")} and ${fields[fields.length - 1]}`;

/** Under an email whose template uses a field that cannot be filled in: it waits and is not sent. `back`: see TemplateLinks. */
export function WaitingTemplateNote({ template, back = "" }: { template: TemplateChoice | undefined; back?: string }) {
  if (!template || template.cannotFill.length === 0) return null;
  return (
    <p className="text-xs text-error">
      This template uses {listFields(template.cannotFill)}, which cannot be filled in, so this email waits and is not sent.{" "}
      <Link href={`/dashboard/templates/${template._id}${back}`} className="font-medium underline underline-offset-2">
        Fix the template &ldquo;{template.name}&rdquo;
      </Link>
    </p>
  );
}

/**
 * When a save changes a wait while people are in the campaign. Someone added while it is off has no wait counted yet:
 * it starts, with the wait saved then, when the campaign is turned on (campaignEligibility.backInDueList).
 */
const rewaitLine = (on: boolean) =>
  on
    ? "People already waiting for an email keep the wait they have. The new wait is for those who have not got that far."
    : "People who were waiting for an email when it was turned off keep the wait they had left. Everyone else gets the new wait, anyone added while it is off included.";

/** Under each email: read it as it will look, or (for someone who can edit) change it and come back here. */
function TemplateLinks({
  template,
  number,
  onRead,
  editBack,
}: {
  template: TemplateChoice | undefined;
  number: number;
  onRead: (template: TemplateChoice) => void;
  editBack?: string;
}) {
  if (!template) return null;
  // At least 44px each way on a phone.
  const look =
    "inline-flex min-h-11 min-w-11 items-center text-xs font-medium text-primary underline underline-offset-2 sm:min-h-8 sm:min-w-0";
  return (
    <div className="flex gap-4">
      <button type="button" className={look} aria-label={`Read it: email ${number}`} onClick={() => onRead(template)}>
        Read it
      </button>
      {editBack ? (
        <Link href={`/dashboard/templates/${template._id}${editBack}`} className={look} aria-label={`Edit the template of email ${number}`}>
          Edit
        </Link>
      ) : null}
    </div>
  );
}

/**
 * The one form for a new campaign and for changing one: its name and its emails (which template, and how long to
 * wait before each), with the same checks the server makes. Leaving with changes not saved asks first; one not made
 * yet is kept in the tab instead, so the agent can go off to write a template and find it as it was. A save made
 * elsewhere is shown or said as on templates. Someone who may not edit sees the emails, read only.
 *
 * What is changed while a save is on its way stays in the form, not saved yet. A new campaign then goes on here as the
 * one it made (nothing is kept in the tab any more, so leaving asks), and its page opens once everything is saved.
 * Left while it is being made, and opened again before the answer came, it waits for that same campaign.
 *
 * `campaign`: undefined for a new one, null when it is not there. One deleted while it was open here keeps the form as
 * long as there are changes in it that were not saved, to save as a new campaign; with none, `otherwise` is shown.
 *
 * `elsewhere`: another workspace is open than the one this was opened in. Nothing is saved then, since it would land
 * there, and nothing the server says then is taken for this one's: the form goes on as this workspace last had it.
 * `workspace`: the one it was opened in, sent with a new one, which the server refuses if another is open by then.
 */
export function CampaignForm({
  campaign: given,
  otherwise,
  canEdit,
  partWay,
  rows: personRows,
  on = false,
  sending = false,
  next = null,
  draftFor,
  elsewhere = false,
  workspace,
}: {
  campaign?: SavedCampaign | null;
  otherwise?: ReactNode;
  canEdit: boolean;
  /**
   * People in it now (running or paused), from its people list: a save that reshapes its emails asks first. Undefined
   * while that is not known: such a save then waits, and is never taken as "nobody is in it".
   */
  partWay?: { people: number; more: boolean };
  /** The people's rows: with one person waiting for emails, each email says the date they get it. */
  rows?: PersonRow[];
  /** It is on. */
  on?: boolean;
  /** It is on and emails can be sent. */
  sending?: boolean;
  /** What to do next, said again beside a save. */
  next?: string | null;
  /** A new campaign: whose it is, to keep it in the tab. */
  draftFor?: string;
  /** Another workspace is open now: the page says so, with the id `campaign-elsewhere`. */
  elsewhere?: boolean;
  workspace?: Id<"organizations">;
}) {
  const router = useRouter();
  const [madeId, setMadeId] = useState<Id<"dripCampaigns"> | null>(null);
  // Not asked for while another workspace is open: it is not there, which says nothing of it, and kept, that answer
  // would read as deleted on coming back until its own came.
  const madeNow = useAuthedQuery(api.campaigns.get, madeId && !elsewhere ? { id: madeId } : "skip") as SavedCampaign | null | undefined;
  // Once it has come back it stays known while the sign-in is being checked again.
  const [madeSeen, setMadeSeen] = useState<{ id: string; campaign: SavedCampaign | null } | null>(null);
  const madeBefore = madeSeen !== null && madeSeen.id === madeId ? madeSeen.campaign : undefined;
  const madeHere = madeNow === undefined ? madeBefore : madeNow;
  if (madeId !== null && madeHere !== undefined && !sameRecord(madeBefore, madeHere)) setMadeSeen({ id: madeId, campaign: madeHere });
  // Not in the workspace open now says nothing of whether it was deleted or changed in its own.
  const record = useKeptWhile(madeId ? madeHere : given, elsewhere);
  const campaign = record ?? undefined;
  const gone = record === null;
  const create = useMutation(api.campaigns.create);
  const update = useMutation(api.campaigns.update);
  // Not asked for while another workspace is open: its templates are not this one's to choose from.
  const listed = useKeptWhile(
    useAuthedQuery(api.templates.list, elsewhere ? "skip" : {}) as { templates: TemplateChoice[] } | undefined,
    elsewhere,
  );
  const templates = listed?.templates;
  const editing = campaign !== undefined;

  // What this tab keeps of a new one, and one sent from here a moment ago whose answer has not come yet.
  const [kept] = useState(() => ({
    draft: draftFor ? readCampaignDraft(draftFor) : null,
    making: draftFor ? campaignBeingMade(draftFor) : null,
  }));
  // The page was closed or reloaded while it was being made, so nobody here knows whether it was.
  const [unsure, setUnsure] = useState(kept.draft?.making === true && kept.making === null);

  const [loaded, setLoaded] = useState<Copy>(() => copyOf(given ?? undefined));
  const [form, setForm] = useState<Copy>(() => {
    const typed = kept.draft ?? kept.making?.sent;
    return typed ? fromDraft(typed) : copyOf(given ?? undefined);
  });
  // The form as it is now, for an answer that comes later.
  const latest = useRef(form);
  useEffect(() => {
    latest.current = form;
  }, [form]);
  const [tried, setTried] = useState(false);
  /** Just saved, and nothing changed since: what that did to people already waiting. */
  const [saved, setSaved] = useState<{ rewaited: boolean } | null>(null);
  const [reading, setReading] = useState<TemplateChoice | null>(null);
  const [saving, setSaving] = useState<"making" | "saving" | null>(kept.making ? "making" : null);
  // Set at once, where `saving` waits for the next drawing: two quick presses make one campaign.
  const working = useRef(false);
  const [error, setError] = useState("");
  const nextKey = useRef(1000);
  const changed = asText(form) !== asText(loaded);
  // A new one was saved: its own page opens when nothing was changed while that was on its way. This page then stays on
  // the screen until it has loaded, and nothing can be changed or saved in it.
  const [opening, setOpening] = useState(false);
  const edit = (change: (now: Copy) => Copy) => {
    setForm(change);
    // Still changing after a save: only the next save leads away.
    setOpening(false);
    setNote(null);
  };

  // A template written from here comes back as ?added=<id> (template-form): it is added as the next email, once this
  // workspace's own templates show it is one of them (the address is never trusted on its own), and never while
  // another workspace is open. Read in the effect below, not while drawing: Next puts the new address in only once the
  // page has been drawn, so at the first drawing the address is still the template's.
  const [added, setAdded] = useState<string | null>(null);
  // Said beside the button until the next change.
  const [note, setNote] = useState<string | null>(null);
  // Opened as a saved campaign's page (not New campaign), as it was first drawn.
  const onSavedPage = useRef(editing);
  // A box to bring into view once it is drawn (set by a move), then forgotten.
  const showBox = useRef<string | null>(null);
  // The email the newest Remove took away, while its Undo can still put it back.
  const undoable = useRef<number | null>(null);
  useEffect(() => {
    if (showBox.current === null) return;
    document.getElementById(showBox.current)?.scrollIntoView?.({ block: "nearest" });
    showBox.current = null;
  });
  if (added !== null && canEdit && !elsewhere && templates !== undefined) {
    setAdded(null);
    const template = templates.find((one) => one._id === added);
    if (template && form.rows.at(-1)?.templateId !== added) {
      if (form.rows.length >= CAMPAIGN_LIMITS.steps) {
        setNote(`“${template.name}” was not added: a campaign can have at most ${CAMPAIGN_LIMITS.steps} emails.`);
      } else {
        // Its own key, apart from the saved emails' (from 0) and Add an email's (from 1001): only one is ever added here,
        // and the key in the form itself says so, so a render run twice (development) cannot add it twice.
        setForm((now) =>
          now.rows.some((row) => row.key === ADDED_KEY)
            ? now
            : { ...now, rows: [...now.rows, { key: ADDED_KEY, templateId: template._id, delay: now.rows.length === 0 ? "0" : "3", wasText: false }] },
        );
        setNote(`Added “${template.name}” as email ${form.rows.length + 1}.`);
      }
    }
  }
  // Read once the page is in its address (after Next's own update of it), and taken out of it at once, so a reload or
  // Back to here adds nothing again.
  // `made` (a campaign just made here, whose page this is) is read the same way, and only says so.
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("added");
    const made = url.searchParams.get("made") === "1";
    if (id === null && !made) return;
    url.searchParams.delete("added");
    url.searchParams.delete("made");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    /* eslint-disable react-hooks/set-state-in-effect -- the address is the browser's, known only after drawing */
    // Only on a saved campaign's own page: typed on New campaign, it would say what is not so.
    if (made && onSavedPage.current) setNote("Campaign made.");
    if (id !== null) setAdded(id);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  // One that was made here and is gone has only its own page to say so, once there is nothing left to save.
  const leaving = (opening || gone) && madeId !== null && !changed && saving === null;
  useEffect(() => {
    // `made` only has its page say so (it is read for nothing else).
    if (leaving) router.push(`${LIST}/${madeId}?made=1`);
  }, [leaving, madeId, router]);
  // Until the campaign just made has come back, a save would make a second one.
  const busy = saving !== null || leaving || (madeId !== null && madeHere === undefined);

  /** Takes what was sent as saved, keeps what was changed since as not saved yet, and says whether there is any. */
  const settle = useCallback((sent: Copy): boolean => {
    setLoaded(asSaved(sent));
    setForm((now) => onceSaved(sent, now));
    return asText(onceSaved(sent, latest.current)) !== asText(asSaved(sent));
  }, []);
  // Opened again while the one sent before is still being made: its answer is this form's too.
  useEffect(() => {
    if (!kept.making) return;
    let here = true;
    const notWaiting = waitForCampaignBeingMade(kept.making);
    const { sent, answer } = kept.making;
    answer
      .then(
        (id) => {
          if (!here) return;
          setOpening(!settle(fromDraft(sent)));
          setMadeId(id as Id<"dripCampaigns">);
        },
        (cause) => {
          if (here) setError(serverMessage(cause, "The campaign could not be made. Try again."));
        },
      )
      .finally(() => {
        if (here) setSaving(null);
      });
    return () => {
      here = false;
      notWaiting();
    };
  }, [kept, settle]);
  /** This form is on the screen: what is refused after it was left is said in a toast. */
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  // Saved somewhere else since it was opened: shown at once with nothing changed here; said, with changes here.
  const server = copyOf(campaign);
  const savedElsewhere = editing && !busy && asText(server) !== asText(loaded);
  if (savedElsewhere && !changed) {
    setLoaded(server);
    setForm(server);
  }
  // One not made yet is kept in the tab, through a reload too, so nothing is lost and nothing is asked. Once made it is
  // not: New campaign would open filled in with it, and make a second one.
  const toKeep = draftFor !== undefined && madeId === null;
  const away = madeId === null && gone && !changed;
  const beingMade = saving === "making";
  // Only with the form on the screen: without it there is nowhere to ask, and links must work.
  const leaveWarning = useLeaveWarning(
    canEdit && !away && (toKeep ? beingMade : changed),
    beingMade
      ? "Your campaign is still being made. If you leave now, look for it in your campaigns before you make it again."
      : "What you changed in this campaign is lost if you leave now.",
  );
  const notKnown = beingMade || unsure;
  useEffect(() => {
    if (!draftFor) return;
    if (changed && toKeep) writeCampaignDraft(draftFor, { ...toDraft(form), ...(notKnown ? { making: true } : {}) });
    else clearCampaignDraft(draftFor);
  }, [draftFor, changed, toKeep, form, notKnown]);

  const byId = (id: string) => templates?.find((template) => template._id === id);
  const nameProblem = campaignNameProblem(form.name);
  const templateProblemOf = (row: Row): string | null => {
    if (!row.templateId) return "Choose a template for this email.";
    if (templates && !byId(row.templateId)) return "This email's template is not here any more (it may have been deleted). Choose another.";
    return null;
  };
  // An email after the first says what to type, as a later wait of 0 (moved down, or old data) is refused on save.
  const waitProblemOf = (row: Row, at: number): string | null =>
    !delayProblem(parsedDelay(row.delay), at === 0) ? null : at === 0 ? delayProblem(parsedDelay(row.delay), true) : LATER_WAIT;
  const rowProblem = (row: Row, at: number): string | null => templateProblemOf(row) ?? waitProblemOf(row, at);
  const steps = toSteps(form.rows);
  const countProblem = form.rows.length === 0 || form.rows.length > CAMPAIGN_LIMITS.steps ? stepsProblem(steps) : null;
  const anyProblem = Boolean(nameProblem || countProblem || form.rows.some((row, at) => rowProblem(row, at)));
  /** Each box to fix, in the order they are on the page: its id, and what the campaign needs there, in a few words. */
  const needs: Array<{ box: string; words: string }> = [
    ...(nameProblem ? [{ box: "campaign-name", words: form.name.trim() ? "a shorter name" : "a name" }] : []),
    ...(countProblem && form.rows.length === 0 ? [{ box: ADD_EMAIL, words: "at least one email" }] : []),
    ...(countProblem && form.rows.length > CAMPAIGN_LIMITS.steps ? [{ box: ADD_EMAIL, words: `${CAMPAIGN_LIMITS.steps} emails or fewer` }] : []),
    ...form.rows.flatMap((row, at) => [
      ...(templateProblemOf(row) ? [{ box: `campaign-template-${row.key}`, words: `a template for email ${at + 1}` }] : []),
      ...(waitProblemOf(row, at) ? [{ box: `campaign-wait-${row.key}`, words: `a wait of ${at === 0 ? 0 : 1} to ${CAMPAIGN_LIMITS.delayDays} days for email ${at + 1}` }] : []),
    ]),
  ];
  // Beside the button after a refused save: the boxes' own lines may be off screen.
  const refusal =
    tried && needs.length > 0 ? `${editing || gone ? "Not saved" : "Not made"}: the campaign needs ${listOf(needs.map((need) => need.words))}.` : null;
  // Asked first when a save would change which email people get next: from the people known here, or
  // from the server when it found some this page did not know of. `basedOn`: the saved version it was asked about, so
  // the answer never replaces one saved somewhere else since.
  const [confirmingReshape, setConfirmingReshape] = useState(false);
  // `returning`: past the last email, who would get one again; `moved`: emails move, so people part-way count.
  type Asked = { people: number; more: boolean; returning: number; moved: boolean; basedOn: string };
  const [asked, setAsked] = useState<Asked | null>(null);
  const ask = (found: Omit<Asked, "basedOn">, basedOn: string) => {
    setAsked({ ...found, basedOn });
    setConfirmingReshape(true);
  };
  // What the question says: the number asked about, or more where this page has since seen more come in. Save anyway
  // answers for what it says.
  const question = asked && {
    ...asked,
    people: asked.moved ? Math.max(asked.people, partWay?.people ?? 0) : asked.people,
    more: asked.more || (asked.moved && Boolean(partWay?.more)),
  };
  // Nor can a question be answered while another workspace is open.
  if (elsewhere && confirmingReshape) setConfirmingReshape(false);
  // Once it is gone, or back again, whatever was asked or refused here is over.
  const [wasGone, setWasGone] = useState(gone);
  if (wasGone !== gone) {
    setWasGone(gone);
    setConfirmingReshape(false);
    setError("");
  }
  const goneNow = useRef(gone);
  useEffect(() => {
    goneNow.current = gone;
  }, [gone]);

  // Not known yet who is in it: a save that changes what they get waits, so that it can ask.
  const holding = Boolean(given) && campaign !== undefined && partWay === undefined && (movesEmails(campaign.steps, form.rows) || rewaits(campaign.steps, form.rows));
  const waiting = Boolean(partWay && partWay.people > 0);
  const rewaiting = changed && waiting && campaign !== undefined && rewaits(campaign.steps, form.rows);
  // With one person waiting for emails, the date each email reaches them; none for a campaign changed and not saved.
  const dated = (changed && canEdit) || !campaign ? [] : (personRows ?? [])
    .map((row) => ({ name: row.name, dates: emailDates(row, campaign.steps, sending, goesWith(templates)) }))
    .filter((one) => one.dates.length > 0);
  const only = dated.length === 1 ? dated[0] : null;
  const dateOf = (n: number) => only?.dates.find((one) => one.email === n)?.date;
  /** Where "Write a template" and "Edit" come back to. */
  const back = `?campaign=${campaign?._id ?? madeId ?? "new"}`;

  const setRows = (rows: Row[]) => edit((now) => ({ ...now, rows }));
  const setRow = (key: number, change: Partial<Row>) =>
    edit((now) => ({ ...now, rows: now.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) }));
  const move = (at: number, by: -1 | 1) => {
    const rows = [...form.rows];
    [rows[at], rows[at + by]] = [rows[at + by], rows[at]];
    setRows(rows);
    // The waits travel with their emails: one moved after the first with a wait of 0 needs a day, said at once beside
    // the button and shown on the screen (a phone may have it out of view), the keyboard staying on the button.
    const now = [at, at + by].filter((n) => n > 0 && delayProblem(parsedDelay(rows[n].delay), false) !== null).sort((a, b) => a - b)[0];
    if (now !== undefined) {
      // The box's own red line, in a sentence about that email: true of 0, 400 or nothing typed alike.
      setNote(`Email ${now + 1} needs a wait of 1 to ${CAMPAIGN_LIMITS.delayDays} days: every email after the first waits at least a day.`);
      showBox.current = `campaign-wait-${rows[now].key}`;
    }
  };
  const remove = (at: number) => {
    const removed = form.rows[at];
    setRows(form.rows.filter((other) => other.key !== removed.key));
    // Only the newest Remove can be undone (its toast takes the place of the one before), so two never come back in
    // another order. Put back where it was, with its template and wait; whatever else was changed meanwhile stays.
    undoable.current = removed.key;
    const undo = () => {
      if (undoable.current !== removed.key) return;
      undoable.current = null;
      edit((now) =>
        now.rows.some((row) => row.key === removed.key) ? now : { ...now, rows: [...now.rows.slice(0, at), removed, ...now.rows.slice(at)] },
      );
    };
    const name = byId(removed.templateId)?.name;
    toast.success(`Removed email ${at + 1}${name ? `, “${name}”` : ""}.`, { id: UNDO_REMOVE, action: { label: "Undo", onClick: undo } });
  };
  /** The form replaced as a whole (saved, or the saved version shown): a Remove before it is not undone into it. */
  const forgetRemove = () => {
    undoable.current = null;
    toast.dismiss(UNDO_REMOVE);
  };
  const addRow = () => {
    nextKey.current += 1;
    setRows([...form.rows, { key: nextKey.current, templateId: "", delay: form.rows.length === 0 ? "0" : "3", wasText: false }]);
  };
  const startOver = () => {
    const typed = form;
    const was = unsure;
    forgetRemove();
    edit(() => copyOf(undefined));
    setTried(false);
    setError("");
    setUnsure(false);
    const undo = () => {
      edit(() => typed);
      setUnsure(was);
    };
    toast.success("Cleared.", { action: { label: "Undo", onClick: undo } });
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setError("");
    if (busy || holding || elsewhere) return;
    if (anyProblem) {
      // Refused here: to the first box to fix, brought into view; why is said beside the button and under the box.
      // Add an email switched off cannot take focus: its line saying why does, as that says what to do.
      const box = needs[0]?.box === ADD_EMAIL && addReason ? ADD_REASON : needs[0]?.box;
      const first = box ? document.getElementById(box) : null;
      first?.focus({ preventScroll: true });
      first?.scrollIntoView?.({ block: "center" });
      return;
    }
    // Asked here only about people part-way through. A longer list may also bring back someone who reads as finished,
    // whom only the server can find: that save goes as it is, and its refusal says everyone.
    const longer = campaign !== undefined && form.rows.length > campaign.steps.length;
    if (campaign && !longer && partWay && (partWay.people > 0 || partWay.more) && movesEmails(campaign.steps, form.rows)) {
      ask({ people: partWay.people, more: partWay.more, returning: 0, moved: true }, campaignVersion(campaign));
      return;
    }
    void save(null);
  }

  /** `told`: what the agent was asked about the people in it, saving anyway: the server takes it to cover no one more. */
  async function save(told: Asked | null) {
    setConfirmingReshape(false);
    if (working.current || elsewhere) return;
    working.current = true;
    const sent = form;
    const signedOut = signedOutSince();
    // Based on the saved version on screen now: if another save lands first, the server refuses this one.
    const basedOn = told?.basedOn ?? (campaign ? campaignVersion(campaign) : "");
    const rewaited = rewaiting;
    const since = "What you changed since is not saved yet.";
    setSaving(campaign ? "saving" : "making");
    try {
      let more: boolean;
      if (campaign) {
        await update({
          id: campaign._id,
          name: sent.name,
          steps: toSteps(sent.rows),
          basedOn,
          ...(told ? { peopleShown: { moved: told.moved ? told.people : 0, returning: told.returning, more: told.more } } : {}),
        });
        more = settle(sent);
        // Saved: what is said about a refused save waits for the next press of Save.
        setTried(false);
        setNote(null);
        forgetRemove();
        setSaved({ rewaited });
        toast.success(more ? `Campaign saved. ${since}` : "Campaign saved");
      } else {
        const answer = create({ name: sent.name, steps: toSteps(sent.rows), ...(workspace ? { workspace } : {}) });
        // Followed there too, for when this page is left before the answer comes.
        if (draftFor) {
          followCampaignBeingMade(draftFor, toDraft(sent), answer, (cause, draftKept) => {
            if (onScreen.current) return;
            toast.error(`${notMade(sent.name, cause)}${draftKept ? " What you typed is kept in New campaign, in this tab." : ""}`);
          });
        }
        const id = await answer;
        more = settle(sent);
        setTried(false);
        forgetRemove();
        setUnsure(false);
        setMadeId(id);
        toast.success(more ? `Campaign made. ${since}` : "Campaign made. Next: add people, then turn it on.");
      }
      if (!given && !more) setOpening(true);
    } catch (cause) {
      const found = campaign ? peopleInIt(cause) : null;
      // Left before the answer: said in a toast, unless the tab was signed out meanwhile.
      if (!campaign && !draftFor && !onScreen.current && !signedOut()) toast.error(notMade(sent.name, cause));
      // One deleted while it was being saved: the form says that itself, and what to do with the changes.
      if (campaign && goneNow.current) return;
      if (found) ask({ people: found.people, more: found.more, returning: found.returning ?? 0, moved: found.moved ?? true }, basedOn);
      // Another workspace open now is said in the server's own words, which survive on a live server.
      else setError(serverMessage(cause, "The campaign could not be saved. Try again."));
    } finally {
      working.current = false;
      setSaving(null);
    }
  }

  if (away) return otherwise;

  if (!canEdit) {
    // The emails as they are saved, never changes that were made here and not saved.
    return (
      <section aria-labelledby="campaign-emails" className="space-y-3">
        <h2 id="campaign-emails" className="font-display text-xl font-normal">
          Emails
        </h2>
        <p className="text-sm text-muted-foreground">Only people who can edit can change campaigns.</p>
        <ol className="space-y-2">
          {server.rows.map((row, at) => (
            <li key={row.key} className="rounded-lg border border-border bg-card p-4 text-sm">
              <p className="font-medium">
                Email {at + 1}: {byId(row.templateId)?.name ?? "a template that is not here any more"}
              </p>
              <p className="text-muted-foreground">
                {waitWords(parsedDelay(row.delay), at === 0)}
                {sinceFirst(server.rows, at, false)}
              </p>
              {dateOf(at + 1) ? <p className="text-muted-foreground">{only?.name} gets it {dateOf(at + 1)}</p> : null}
              <TemplateLinks template={byId(row.templateId)} number={at + 1} onRead={setReading} />
              <WaitingTemplateNote template={byId(row.templateId)} />
            </li>
          ))}
        </ol>
        <TemplateReader template={reading} onClose={() => setReading(null)} />
      </section>
    );
  }

  /** A new one is being made, or its page is on its way. Saving it again from here is only a save. */
  const making = busy && saving !== "saving";
  const noTemplates = templates !== undefined && templates.length === 0;
  const full = form.rows.length >= CAMPAIGN_LIMITS.steps;
  const addReason = noTemplates
    ? "Add an email is off until you have a template: Write a template, and it comes back here as email 1."
    : full
      ? `A campaign can have at most ${CAMPAIGN_LIMITS.steps} emails.`
      : null;

  return (
    <form noValidate className="space-y-8" onSubmit={submit}>
      {given === null ? (
        <>
          <Link href={LIST} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            Back to campaigns
          </Link>
          <h1 className="break-words text-2xl text-primary">{loaded.name}</h1>
        </>
      ) : null}
      {gone && changed ? (
        <p role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          This campaign is not here any more. It may have been deleted somewhere else. What you changed is still here: save this as
          a new one to keep it. The new one is off and has nobody in it. Anyone you add starts from its first email, even if they had
          some of these before.
        </p>
      ) : null}
      {savedElsewhere && changed ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p>This campaign was saved somewhere else since you opened it. Saving here replaces that version with yours.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              forgetRemove();
              setLoaded(server);
              setForm(server);
            }}
          >
            Show the saved version instead
          </Button>
        </div>
      ) : null}
      <div className="space-y-1.5" inert={leaving}>
        <Label htmlFor="campaign-name">Name</Label>
        <Input
          id="campaign-name"
          value={form.name}
          onChange={(event) => edit((now) => ({ ...now, name: event.target.value }))}
          aria-invalid={tried && nameProblem ? true : undefined}
          aria-describedby={["campaign-name-example", tried && nameProblem ? "campaign-name-problem" : ""].filter(Boolean).join(" ")}
        />
        <p id="campaign-name-example" className="text-xs text-muted-foreground">
          For example: New buyer welcome. Only you and your team see it.
        </p>
        {tried && nameProblem ? (
          <p id="campaign-name-problem" className="text-xs font-medium text-error">
            {nameProblem}
          </p>
        ) : null}
      </div>

      <fieldset className="space-y-3" inert={leaving}>
        <legend className="text-sm font-medium">Emails</legend>
        <p className="text-xs text-muted-foreground">
          Each email is one of your templates. The first waits from when a person is added; each one after waits from the
          email before.
        </p>
        {tried && countProblem ? <p className="text-xs font-medium text-error">{countProblem}</p> : null}
        <ol className="space-y-3">
          {form.rows.map((row, at) => {
            const n = at + 1;
            const delay = parsedDelay(row.delay);
            // A later email with 0 days (old data, or moved down from first) says at once what to type: a save refuses it.
            const laterZero = at > 0 && delay === 0;
            const problem = tried || laterZero ? rowProblem(row, at) : null;
            // Said of the box it is about: the template until one is chosen that is here, then the wait.
            const about = !problem ? null : templates && !byId(row.templateId) ? "template" : "wait";
            return (
              <li key={row.key} className="space-y-2 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-end gap-3">
                  <p className="w-full text-sm font-medium sm:w-auto sm:self-center">Email {n}</p>
                  <div className="min-w-48 flex-1 space-y-1">
                    <Label htmlFor={`campaign-template-${row.key}`} className="text-xs">
                      Template
                    </Label>
                    <NativeSelect
                      id={`campaign-template-${row.key}`}
                      aria-label={`Template for email ${n}`}
                      aria-invalid={about === "template" ? true : undefined}
                      aria-describedby={about === "template" ? `campaign-row-problem-${row.key}` : undefined}
                      value={templates && byId(row.templateId) ? row.templateId : ""}
                      onChange={(event) => setRow(row.key, { templateId: event.target.value })}
                    >
                      <option value="" disabled>
                        Choose a template
                      </option>
                      {templates?.map((template) => (
                        <option key={template._id} value={template._id}>
                          {template.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="w-28 space-y-1">
                    <Label htmlFor={`campaign-wait-${row.key}`} className="text-xs">
                      Days to wait
                    </Label>
                    <Input
                      id={`campaign-wait-${row.key}`}
                      aria-label={`Days to wait before email ${n}`}
                      aria-describedby={about === "wait" ? `campaign-row-problem-${row.key}` : `campaign-wait-words-${row.key}`}
                      aria-invalid={about === "wait" ? true : undefined}
                      inputMode="numeric"
                      value={row.delay}
                      onChange={(event) => setRow(row.key, { delay: event.target.value })}
                    />
                  </div>
                  {/* Words to see, inside each button's whole name; tall enough to tap. */}
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-10"
                      aria-label={`Move email ${n} up`}
                      disabled={at === 0}
                      onClick={() => move(at, -1)}
                    >
                      <ArrowUp className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      Up
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-10"
                      aria-label={`Move email ${n} down`}
                      disabled={at === form.rows.length - 1}
                      onClick={() => move(at, 1)}
                    >
                      <ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      Down
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-10"
                      aria-label={`Remove email ${n}`}
                      onClick={() => remove(at)}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </div>
                {/* What the wait does; when its problem is said in red below, only that, so the two never disagree. */}
                <p id={`campaign-wait-words-${row.key}`} className="text-xs text-muted-foreground empty:hidden">
                  {!delayProblem(delay, at === 0)
                    ? `${waitWords(delay, at === 0)}${sinceFirst(form.rows, at, true)}`
                    : about === "wait"
                      ? ""
                      : `A whole number of days, from ${at === 0 ? 0 : 1} to ${CAMPAIGN_LIMITS.delayDays}.`}
                </p>
                {dateOf(n) ? (
                  <p className="text-xs font-medium">
                    {only?.name} gets it {dateOf(n)}
                  </p>
                ) : null}
                <TemplateLinks template={byId(row.templateId)} number={n} onRead={setReading} editBack={back} />
                {problem ? (
                  <p id={`campaign-row-problem-${row.key}`} className="text-xs font-medium text-error">
                    {problem}
                  </p>
                ) : null}
                {row.wasText ? <p className="text-xs font-medium text-error">{WAS_TEXT_STEP}</p> : null}
                <WaitingTemplateNote template={byId(row.templateId)} back={back} />
              </li>
            );
          })}
        </ol>
        {form.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-input p-6 text-center text-sm text-muted-foreground">No emails yet.</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            id={ADD_EMAIL}
            type="button"
            variant="outline"
            disabled={templates === undefined || Boolean(addReason)}
            aria-describedby={addReason ? ADD_REASON : undefined}
            onClick={addRow}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            Add an email
          </Button>
          {addReason ? (
            <p id={ADD_REASON} tabIndex={-1} className="text-xs text-muted-foreground focus:outline-none">
              {addReason}
            </p>
          ) : null}
          {templates !== undefined ? (
            <Link href={`/dashboard/templates/new${back}`} className="text-sm font-medium text-primary underline underline-offset-2">
              Write a template
            </Link>
          ) : null}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
          {error}
        </p>
      ) : null}
      {unsure && toKeep && !busy ? (
        <p role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          This campaign may have been made already: the page was closed while it was being made.{" "}
          <Link href={LIST} className="font-medium text-primary underline underline-offset-2">
            Look in your campaigns
          </Link>{" "}
          before you make it again.
        </p>
      ) : null}
      {holding && !busy ? (
        <p id="campaign-hold" role="status" className="text-sm">
          Checking who is in this campaign first, because this save changes what they get. One moment.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          disabled={busy || holding || elsewhere}
          aria-describedby={elsewhere ? "campaign-elsewhere" : holding && !busy ? "campaign-hold" : undefined}
        >
          {busy
            ? making
              ? "Making…"
              : "Saving…"
            : gone
              ? "Save as a new campaign"
              : editing
                ? savedElsewhere && changed
                  ? "Save mine over it"
                  : "Save campaign"
                : "Make campaign"}
        </Button>
        {toKeep && !busy && changed ? (
          <Button type="button" variant="ghost" onClick={startOver}>
            Start over
          </Button>
        ) : null}
        <span role="status" className="text-sm text-muted-foreground">
          {making
            ? "Making your campaign. It opens by itself; this can take a moment."
            : refusal
            ? refusal
            : [
                note,
                changed
                  ? toKeep
                    ? "Not made yet. It is kept in this tab while you look around or write a template."
                    : "Not saved yet."
                  : saved
                    ? `Saved.${saved.rewaited ? ` ${rewaitLine(on)}` : ""}${next ? ` Next: ${next}` : ""}`
                    : "",
              ]
                .filter(Boolean)
                .join(" ")}
        </span>
      </div>
      {rewaiting ? <p className="text-sm">{rewaitLine(on)}</p> : null}
      <TemplateReader template={reading} onClose={() => setReading(null)} />
      {leaveWarning}
      <AlertDialog open={confirmingReshape} onOpenChange={(open) => (open ? undefined : setConfirmingReshape(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save these changes to the emails?</AlertDialogTitle>
            <AlertDialogDescription>
              {question ? movingEmailsWarning(question.people, question.more, question.returning, question.moved) : ""}
              {/* This page cannot tell who of those it lists has finished and who reads as finished; the server can. */}
              {question && question.returning > 0 ? ` ${RETURNING_AS_OF}` : ""} Each person keeps their place by number: someone
              waiting for email 2 gets whatever is email 2 after this save.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default">Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={(event) => {
                event.preventDefault();
                if (question) void save(question);
              }}
            >
              Save anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
