"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAnotherWorkspaceOpen, useKeptWhile } from "@/hooks/use-another-workspace";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { api } from "../../../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../../../convex/_generated/dataModel";
import { REMOVE_RECORDS_MAX, SEND_TIME_LINE } from "../../../../../../convex/lib/campaignText";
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
import { CampaignForm, sameRecord } from "@/components/dashboard/campaign-form";
import { CampaignSendingNotice, useSendingProblems } from "@/components/dashboard/campaign-sending-notice";
import { CampaignPeople, inItCount, type People } from "@/components/dashboard/campaign-people";
import { serverMessage } from "@/lib/server-message";

/** What to do next with this campaign, from where it stands; null when there is nothing left to do. */
function nextStep(campaign: Doc<"dripCampaigns">, inIt: number | undefined): string | null {
  if (inIt === undefined) return null;
  if (campaign.steps.length === 0) return "add an email.";
  if (inIt === 0) return campaign.isActive ? "add people." : "add people, then turn it on.";
  return campaign.isActive ? null : "turn it on. Nobody is emailed until you do.";
}

/** Down to the people, in the box that finds them. Not a "#" link: that would leave an entry of this page behind Back. */
/** At the top of the page while another workspace is open; every control it switches off points here. */
const HELD =
  "Another workspace is open now, so nothing on this page can be saved or changed. Anything you changed is still here. In the tab where you changed workspace, go back to the one this campaign is in: it all comes on again by itself.";

function goToAddPeople() {
  document.getElementById("campaign-people")?.scrollIntoView({ block: "start" });
  document.getElementById("campaign-people-find")?.focus({ preventScroll: true });
}

/** Down to the people's heading, the same way and for the same reason. */
function goToPeople() {
  const heading = document.getElementById("campaign-people");
  heading?.scrollIntoView({ block: "start" });
  heading?.focus({ preventScroll: true });
}

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const campaignNow = useAuthedQuery(api.campaigns.get, { id: id as Id<"dripCampaigns"> }) as Doc<"dripCampaigns"> | null | undefined;
  const accessNow = useEditAccess();
  // While another workspace is open in another tab, what the server says is about that one: the page holds still as
  // its own workspace last had it, and nothing on it can be changed.
  const { elsewhere, openedIn } = useAnotherWorkspaceOpen(id);
  const problems = useKeptWhile(useSendingProblems(), elsewhere);
  const peopleNow = useAuthedQuery(api.enrollments.people, { campaignId: id as Id<"dripCampaigns"> }) as People | null | undefined;
  // Once open, the page stays while the sign-in is being checked again: what is changed in its form is not saved yet.
  // The people stay with it, so a save still asks before it changes what they get.
  const [known, setKnown] = useState({ id, campaign: campaignNow, access: accessNow, people: peopleNow, editing: false });
  const before = known.id === id ? known : undefined;
  const campaign = campaignNow === undefined || (elsewhere && before) ? before?.campaign : campaignNow;
  const access = elsewhere && before ? before.access : (accessNow ?? before?.access);
  const people = peopleNow === undefined || (elsewhere && before) ? before?.people : peopleNow;
  // Its form was open to change it: if it is deleted somewhere else, only the form knows of changes not saved yet. With
  // none, the form shows what this page says of it.
  const editing = access === true && (Boolean(campaign) || before?.editing === true);
  if (
    known.id !== id ||
    !sameRecord(known.campaign, campaign) ||
    known.access !== access ||
    !sameRecord(known.people, people) ||
    known.editing !== editing
  ) {
    setKnown({ id, campaign, access, people, editing });
  }
  const setOn = useMutation(api.campaigns.toggleActive);
  const removeCampaign = useMutation(api.campaigns.remove);
  const [asking, setAsking] = useState<"on" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  /** Being deleted from here: once gone, the page is on its way back to the list, not "not here". */
  const [deleting, setDeleting] = useState(false);
  // Gone, or another workspace open: what was asked about it is over, also if it comes back.
  if ((campaign === null || elsewhere) && asking !== null && !deleting && !busy) setAsking(null);

  if (campaign === undefined || access === undefined || (campaign === null && deleting)) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        {deleting ? "Deleted. Going back to your campaigns…" : "Loading the campaign…"}
      </p>
    );
  }
  if (campaign === null) {
    const notHere = (
      <div className="mx-auto max-w-3xl py-20 text-center">
        <p className="text-muted-foreground">This campaign is not here. It may have been deleted.</p>
        <Link href="/dashboard/campaigns" className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Back to campaigns
        </Link>
      </div>
    );
    // In the same place and with the same key as below, so it is the same form, with what was changed in it.
    return editing ? (
      <div className="mx-auto max-w-3xl space-y-8">
        <CampaignForm key={id} campaign={null} otherwise={notHere} canEdit elsewhere={elsewhere} workspace={openedIn} />
      </div>
    ) : (
      notHere
    );
  }

  const current = campaign;
  const on = campaign.isActive;
  const blocked = Boolean(problems?.length);
  const canSend = problems === undefined ? undefined : !blocked;
  // People in it now (running or paused), each once; "more than" when not everyone could be counted.
  const inIt = people ? { people: people.counts.in + people.counts.paused, more: !people.complete } : undefined;
  // For the button at the top: the number the list beside the people shows, so the two never disagree. The question
  // before a save keeps the count above, as an unsubscribed person's record still running is still moved by a save.
  const listed = people ? inItCount(people) : undefined;
  const next = nextStep(campaign, inIt?.people);
  const stillIn = !inIt
    ? "Checking who is in it…"
    : inIt.people === 0
      ? "Nobody is in it now."
      : `${inIt.more ? "More than " : ""}${inIt.people === 1 && !inIt.more ? "1 person is" : `${inIt.people.toLocaleString("en-US")} people are`} in it. They are taken out and get no more of its emails.`;

  async function turn(to: boolean) {
    setBusy(true);
    try {
      await setOn({ id: current._id, on: to });
      toast.success(
        !to
          ? "Turned off. Nobody is emailed until you turn it back on."
          : blocked
            ? "Turned on, but nothing can be sent yet. The top of the page says what is missing."
            : "Turned on.",
      );
      setAsking(null);
    } catch (cause) {
      setAsking(null);
      toast.error(serverMessage(cause, "That could not be changed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(takeOut: boolean) {
    setBusy(true);
    setDeleting(true);
    try {
      const { done } = await removeCampaign({ id: current._id, ...(takeOut ? { takeOut } : {}) });
      toast.success(
        done
          ? "Campaign deleted"
          : `Deleting "${current.name}". It has records for more than ${REMOVE_RECORDS_MAX.toLocaleString("en-US")} people, so clearing them takes a few minutes. ${
              takeOut
                ? "Nobody gets any more of its emails."
                : "If anyone is still in it, it comes back to your list, turned off, and a notification says so."
            }`,
      );
      router.push("/dashboard/campaigns");
    } catch (cause) {
      setDeleting(false);
      setAsking(null);
      toast.error(serverMessage(cause, "The campaign could not be deleted. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link href="/dashboard/campaigns" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to campaigns
      </Link>
      <h1 className="break-words text-2xl text-primary">{campaign.name}</h1>
      {/* The people are below the whole editor: on a phone, screens down. Counted as the list below counts them. */}
      <button
        type="button"
        onClick={goToPeople}
        className="-mt-6 inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-2"
      >
        People in this campaign{listed ? ` (${listed.more ? "more than " : ""}${listed.people.toLocaleString("en-US")})` : ""}
      </button>
      {elsewhere ? (
        <p id="campaign-elsewhere" role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm">
          {HELD}
        </p>
      ) : (
        <CampaignSendingNotice />
      )}

      <section aria-labelledby="campaign-state" className="space-y-3 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
        <h2 id="campaign-state" className="font-display text-xl font-normal">
          {!on ? "Off" : blocked ? "On, but nothing can be sent yet" : "On"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {!on
            ? "Nobody is emailed. People in it wait where they are, and go on when it is turned on."
            : canSend === undefined
              ? "Checking whether emails can be sent…"
              : canSend
                ? `The people in it are emailed. ${SEND_TIME_LINE}`
                : "Nobody is emailed until everything listed above is done."}
        </p>
        {access && next ? (
          <p className="text-sm">
            <span className="font-medium">Next:</span> {next}
          </p>
        ) : null}
        {access ? (
          <div className="flex flex-wrap items-center gap-4">
            <Button
              variant={on ? "outline" : "default"}
              disabled={busy || elsewhere}
              aria-describedby={elsewhere ? "campaign-elsewhere" : undefined}
              onClick={() => (on ? void turn(false) : setAsking("on"))}
            >
              {on ? "Turn off" : "Turn on"}
            </Button>
            <button
              type="button"
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-2 disabled:opacity-50"
              disabled={elsewhere}
              aria-describedby={elsewhere ? "campaign-elsewhere" : undefined}
              onClick={goToAddPeople}
            >
              Find people to add
            </button>
          </div>
        ) : null}
      </section>

      <CampaignForm
        key={id}
        campaign={campaign}
        canEdit={access}
        partWay={inIt}
        rows={people?.rows}
        on={on}
        sending={on && canSend === true}
        next={next}
        elsewhere={elsewhere}
        workspace={openedIn}
      />

      {/* Read only while another workspace is open: its search would find that workspace's contacts. */}
      <CampaignPeople campaign={campaign} canSend={canSend} people={people} canEdit={access && !elsewhere} elsewhere={elsewhere} />

      {access ? (
        <section aria-labelledby="campaign-delete" className="space-y-2 border-t border-border pt-6">
          <h2 id="campaign-delete" className="text-sm font-medium">
            Delete this campaign
          </h2>
          <Button
            variant="outline"
            disabled={elsewhere}
            aria-describedby={elsewhere ? "campaign-elsewhere" : undefined}
            onClick={() => setAsking("delete")}
          >
            Delete campaign
          </Button>
        </section>
      ) : null}

      <AlertDialog open={asking !== null} onOpenChange={(open) => (open || busy ? undefined : setAsking(null))}>
        <AlertDialogContent>
          {asking === "on" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Turn on &ldquo;{campaign.name}&rdquo;?</AlertDialogTitle>
                <AlertDialogDescription>
                  {SEND_TIME_LINE} It sends the campaign as last saved. People already in it carry on with the wait they had
                  left when it was turned off; anyone added while it was off starts their wait now.
                  {blocked ? " Nothing can be sent yet: the top of this page says what is missing." : ""}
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
                    void turn(true);
                  }}
                >
                  {busy ? "Turning on…" : "Turn on"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete &ldquo;{campaign.name}&rdquo;?</AlertDialogTitle>
                <AlertDialogDescription>
                  {stillIn} Emails already sent stay in each person&apos;s history. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel variant="default" disabled={busy}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={busy || !inIt}
                  onClick={(event) => {
                    event.preventDefault();
                    void remove(Boolean(inIt?.people));
                  }}
                >
                  {busy ? "Deleting…" : inIt?.people ? "Take everyone out and delete" : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
