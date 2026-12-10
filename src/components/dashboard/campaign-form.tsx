"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  CAMPAIGN_LIMITS,
  campaignNameProblem,
  campaignVersion,
  delayProblem,
  partWayWarning,
  stepsProblem,
  WAS_TEXT_STEP,
  waitWords,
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
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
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
const toRows = (steps: Step[], firstKey = 0): Row[] =>
  steps.map((step, at) => ({ key: firstKey + at, templateId: step.templateId, delay: String(step.delayDays), wasText: step.channel !== "email" }));

/** Whether a save changes which email sits at a place people may already be past or on (removed, moved or swapped). */
const reshapes = (saved: Step[], rows: Row[]) => saved.some((step, at) => rows[at]?.templateId !== step.templateId);
const copyOf = (campaign: SavedCampaign | undefined): Copy =>
  campaign ? { name: campaign.name, rows: toRows(campaign.steps) } : { name: "", rows: [] };
const asText = (copy: Copy) => JSON.stringify([copy.name, copy.rows.map((row) => [row.templateId, row.delay])]);
const parsedDelay = (delay: string) => (delay.trim() === "" ? Number.NaN : Number(delay));
const toSteps = (rows: Row[]): Step[] =>
  rows.map((row) => ({ delayDays: parsedDelay(row.delay), templateId: row.templateId as Id<"emailTemplates">, channel: "email" }));

/** "{{a}}", "{{a}} and {{b}}", "{{a}}, {{b}} and {{c}}". */
const listFields = (fields: string[]) =>
  fields.length === 1 ? fields[0] : `${fields.slice(0, -1).join(", ")} and ${fields[fields.length - 1]}`;

/** Under an email whose template uses a field that cannot be filled in: it waits and is not sent. */
export function WaitingTemplateNote({ template }: { template: TemplateChoice | undefined }) {
  if (!template || template.cannotFill.length === 0) return null;
  return (
    <p className="text-xs text-error">
      This template uses {listFields(template.cannotFill)}, which cannot be filled in, so this email waits and is not sent.{" "}
      <Link href={`/dashboard/templates/${template._id}`} className="font-medium underline underline-offset-2">
        Fix the template &ldquo;{template.name}&rdquo;
      </Link>
    </p>
  );
}

/**
 * The one form for a new campaign and for changing one: its name and its emails (which template, and how long to
 * wait before each), with the same checks the server makes. Leaving with changes not saved asks first; a save made
 * elsewhere is shown or said as on templates. Someone who may not edit sees the emails, read only.
 */
export function CampaignForm({
  campaign,
  canEdit,
  partWay,
}: {
  campaign?: SavedCampaign;
  canEdit: boolean;
  /** People in it now (running or paused), from its people list: a save that reshapes its emails asks first. */
  partWay?: { people: number; more: boolean };
}) {
  const router = useRouter();
  const create = useMutation(api.campaigns.create);
  const update = useMutation(api.campaigns.update);
  const listed = useAuthedQuery(api.templates.list, {}) as { templates: TemplateChoice[] } | undefined;
  const templates = listed?.templates;
  const editing = campaign !== undefined;

  const [loaded, setLoaded] = useState<Copy>(() => copyOf(campaign));
  const [form, setForm] = useState<Copy>(() => copyOf(campaign));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const nextKey = useRef(1000);
  const changed = asText(form) !== asText(loaded);

  // Saved somewhere else since it was opened: shown at once with nothing changed here; said, with changes here.
  const server = copyOf(campaign);
  const savedElsewhere = editing && !saving && asText(server) !== asText(loaded);
  if (savedElsewhere && !changed) {
    setLoaded(server);
    setForm(server);
  }
  const leaveWarning = useLeaveWarning(changed, "What you changed in this campaign is lost if you leave now.");

  const byId = (id: string) => templates?.find((template) => template._id === id);
  const nameProblem = campaignNameProblem(form.name);
  const rowProblem = (row: Row, at: number): string | null => {
    if (!row.templateId) return "Choose a template for this email.";
    if (templates && !byId(row.templateId)) return "This email's template is not here any more (it may have been deleted). Choose another.";
    return delayProblem(parsedDelay(row.delay), at === 0);
  };
  const steps = toSteps(form.rows);
  const countProblem = form.rows.length === 0 || form.rows.length > CAMPAIGN_LIMITS.steps ? stepsProblem(steps) : null;
  const anyProblem = Boolean(nameProblem || countProblem || form.rows.some((row, at) => rowProblem(row, at)));
  // Asked first when a save would change which email people part-way through get next.
  const [confirmingReshape, setConfirmingReshape] = useState(false);

  const setRows = (rows: Row[]) => setForm((now) => ({ ...now, rows }));
  const setRow = (key: number, change: Partial<Row>) =>
    setForm((now) => ({ ...now, rows: now.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) }));
  const move = (at: number, by: -1 | 1) => {
    const rows = [...form.rows];
    [rows[at], rows[at + by]] = [rows[at + by], rows[at]];
    setRows(rows);
  };
  const addRow = () => {
    nextKey.current += 1;
    setRows([
      ...form.rows,
      { key: nextKey.current, templateId: templates?.[0]?._id ?? "", delay: form.rows.length === 0 ? "0" : "3", wasText: false },
    ]);
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setError("");
    if (anyProblem) return;
    if (campaign && partWay && partWay.people > 0 && reshapes(campaign.steps, form.rows)) {
      setConfirmingReshape(true);
      return;
    }
    void save();
  }

  async function save() {
    setConfirmingReshape(false);
    const sent = form;
    setSaving(true);
    try {
      if (campaign) {
        await update({
          id: campaign._id,
          name: sent.name,
          steps: toSteps(sent.rows),
          // Based on the saved version on screen now: if another save lands first, the server refuses this one.
          basedOn: campaignVersion(campaign),
        });
        const stored = { name: sent.name.trim(), rows: sent.rows.map((row) => ({ ...row, wasText: false })) };
        setLoaded(stored);
        setForm(stored);
        toast.success("Campaign saved");
      } else {
        const id = await create({ name: sent.name, steps: toSteps(sent.rows) });
        setLoaded(sent);
        toast.success("Campaign made. It is off: turn it on when you are ready.");
        router.push(`${LIST}/${id}`);
      }
    } catch (cause) {
      setError(serverMessage(cause, "The campaign could not be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  if (!canEdit) {
    return (
      <section aria-labelledby="campaign-emails" className="space-y-3">
        <h2 id="campaign-emails" className="font-display text-xl font-normal">
          Emails
        </h2>
        <p className="text-sm text-muted-foreground">Only people who can edit can change campaigns.</p>
        <ol className="space-y-2">
          {form.rows.map((row, at) => (
            <li key={row.key} className="rounded-lg border border-border bg-card p-4 text-sm">
              <p className="font-medium">
                Email {at + 1}: {byId(row.templateId)?.name ?? "a template that is not here any more"}
              </p>
              <p className="text-muted-foreground">{waitWords(parsedDelay(row.delay), at === 0)}</p>
              <WaitingTemplateNote template={byId(row.templateId)} />
            </li>
          ))}
        </ol>
      </section>
    );
  }

  const noTemplates = templates !== undefined && templates.length === 0;
  const full = form.rows.length >= CAMPAIGN_LIMITS.steps;
  const addReason = noTemplates
    ? "Write a template first: each email in a campaign is one of your templates."
    : full
      ? `A campaign can have at most ${CAMPAIGN_LIMITS.steps} emails.`
      : null;

  return (
    <form noValidate className="space-y-8" onSubmit={submit}>
      {savedElsewhere && changed ? (
        <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          <p>This campaign was saved somewhere else since you opened it. Saving here replaces that version with yours.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              setLoaded(server);
              setForm(server);
            }}
          >
            Show the saved version instead
          </Button>
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="campaign-name">Name</Label>
        <Input
          id="campaign-name"
          value={form.name}
          onChange={(event) => setForm((now) => ({ ...now, name: event.target.value }))}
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

      <fieldset className="space-y-3">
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
            // A later email with 0 days (old data, or typed) says why at once: it is sent as 1 until changed.
            const laterZero = at > 0 && delay === 0;
            const problem = tried || laterZero ? rowProblem(row, at) : null;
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
                      aria-describedby={`campaign-wait-words-${row.key}${problem ? ` campaign-row-problem-${row.key}` : ""}`}
                      aria-invalid={problem ? true : undefined}
                      inputMode="numeric"
                      value={row.delay}
                      onChange={(event) => setRow(row.key, { delay: event.target.value })}
                    />
                  </div>
                  <div className="flex gap-1">
                    <Button type="button" variant="ghost" size="sm" aria-label={`Move email ${n} up`} disabled={at === 0} onClick={() => move(at, -1)}>
                      <ArrowUp className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Move email ${n} down`}
                      disabled={at === form.rows.length - 1}
                      onClick={() => move(at, 1)}
                    >
                      <ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove email ${n}`}
                      onClick={() => setRows(form.rows.filter((other) => other.key !== row.key))}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <p id={`campaign-wait-words-${row.key}`} className="text-xs text-muted-foreground">
                  {laterZero || !delayProblem(delay, at === 0)
                    ? waitWords(delay, at === 0)
                    : `A whole number of days, from ${at === 0 ? 0 : 1} to ${CAMPAIGN_LIMITS.delayDays}.`}
                </p>
                {problem ? (
                  <p id={`campaign-row-problem-${row.key}`} className="text-xs font-medium text-error">
                    {problem}
                  </p>
                ) : null}
                {row.wasText ? <p className="text-xs font-medium text-error">{WAS_TEXT_STEP}</p> : null}
                <WaitingTemplateNote template={byId(row.templateId)} />
              </li>
            );
          })}
        </ol>
        {form.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-input p-6 text-center text-sm text-muted-foreground">No emails yet.</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={templates === undefined || Boolean(addReason)}
            aria-describedby={addReason ? "campaign-add-reason" : undefined}
            onClick={addRow}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            Add an email
          </Button>
          {addReason ? (
            <p id="campaign-add-reason" className="text-xs text-muted-foreground">
              {addReason}
              {noTemplates ? (
                <>
                  {" "}
                  <Link href="/dashboard/templates/new" className="font-medium text-primary underline underline-offset-2">
                    Write a template
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : editing ? (savedElsewhere && changed ? "Save mine over it" : "Save campaign") : "Make campaign"}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {changed ? "Not saved yet." : ""}
        </span>
      </div>
      {leaveWarning}
      <AlertDialog open={confirmingReshape} onOpenChange={(open) => (open ? undefined : setConfirmingReshape(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save these changes to the emails?</AlertDialogTitle>
            <AlertDialogDescription>
              {partWay ? partWayWarning(partWay.people, partWay.more) : ""} Each person keeps their place by number: someone
              waiting for email 2 gets whatever is email 2 after this save.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="default">Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={(event) => {
                event.preventDefault();
                void save();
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
