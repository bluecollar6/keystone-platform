"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { api } from "../../../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../../../convex/_generated/dataModel";
import { REMOVE_RECORDS_MAX, SEND_TIME_LINE, sendingProblemLine } from "../../../../../../convex/lib/campaignText";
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
import { CampaignForm } from "@/components/dashboard/campaign-form";
import { CampaignSendingNotice, useSendingProblem } from "@/components/dashboard/campaign-sending-notice";
import { CampaignPeople, type People } from "@/components/dashboard/campaign-people";
import { serverMessage } from "@/lib/server-message";

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const campaign = useAuthedQuery(api.campaigns.get, { id: id as Id<"dripCampaigns"> }) as Doc<"dripCampaigns"> | null | undefined;
  const access = useEditAccess();
  const problem = useSendingProblem();
  const people = useAuthedQuery(api.enrollments.people, { campaignId: id as Id<"dripCampaigns"> }) as People | null | undefined;
  const setOn = useMutation(api.campaigns.toggleActive);
  const removeCampaign = useMutation(api.campaigns.remove);
  const [asking, setAsking] = useState<"on" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);

  if (campaign === undefined || access === undefined) {
    return (
      <p role="status" className="mx-auto max-w-3xl text-sm text-muted-foreground">
        Loading the campaign…
      </p>
    );
  }
  if (campaign === null) {
    return (
      <div className="mx-auto max-w-3xl py-20 text-center">
        <p className="text-muted-foreground">This campaign is not here. It may have been deleted.</p>
        <Link href="/dashboard/campaigns" className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> Back to campaigns
        </Link>
      </div>
    );
  }

  const current = campaign;
  async function turn(on: boolean) {
    setBusy(true);
    try {
      await setOn({ id: current._id, on });
      toast.success(on ? "Turned on." : "Turned off. Nobody is emailed until you turn it back on.");
      setAsking(null);
    } catch (cause) {
      setAsking(null);
      toast.error(serverMessage(cause, "That could not be changed. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const { done } = await removeCampaign({ id: current._id });
      toast.success(
        done
          ? `Deleted "${current.name}"`
          : `Deleting "${current.name}". It has records for more than ${REMOVE_RECORDS_MAX.toLocaleString("en-US")} people, so clearing them takes a few minutes. If anyone is still in it, it comes back to your list, turned off, and a notification says so.`,
      );
      router.push("/dashboard/campaigns");
    } catch (cause) {
      setAsking(null);
      toast.error(serverMessage(cause, "The campaign could not be deleted. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const on = campaign.isActive;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <Link href="/dashboard/campaigns" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to campaigns
      </Link>
      <h1 className="break-words text-2xl text-primary">{campaign.name}</h1>
      <CampaignSendingNotice />

      <section aria-labelledby="campaign-state" className="space-y-3 rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07]">
        <h2 id="campaign-state" className="font-display text-xl font-normal">
          {on ? "On" : "Off"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {on ? `The people in it are emailed. ${SEND_TIME_LINE}` : "Nobody is emailed. People in it wait where they are, and go on when it is turned on."}
        </p>
        {access ? (
          <Button variant={on ? "outline" : "default"} disabled={busy} onClick={() => (on ? void turn(false) : setAsking("on"))}>
            {on ? "Turn off" : "Turn on"}
          </Button>
        ) : null}
      </section>

      <CampaignForm
        key={campaign._id}
        campaign={campaign}
        canEdit={access}
        partWay={people ? { people: people.counts.in + people.counts.paused, more: !people.complete } : undefined}
      />

      <CampaignPeople campaignId={campaign._id} campaignOn={on} people={people} canEdit={access} />

      {access ? (
        <section aria-labelledby="campaign-delete" className="space-y-2 border-t border-border pt-6">
          <h2 id="campaign-delete" className="text-sm font-medium">
            Delete this campaign
          </h2>
          <p className="text-xs text-muted-foreground">Only when nobody is in it any more.</p>
          <Button variant="outline" onClick={() => setAsking("delete")}>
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
                  {problem ? ` ${sendingProblemLine(problem)}` : ""}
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
                <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel variant="default" disabled={busy}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={busy}
                  onClick={(event) => {
                    event.preventDefault();
                    void remove();
                  }}
                >
                  {busy ? "Deleting…" : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
