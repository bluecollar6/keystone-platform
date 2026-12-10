"use client";

import Link from "next/link";
import { Megaphone, Plus } from "lucide-react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { api } from "../../../../../convex/_generated/api";
import type { Doc } from "../../../../../convex/_generated/dataModel";
import { CAMPAIGNS_MAX, SEND_TIME_LINE } from "../../../../../convex/lib/campaignText";
import { Button } from "@/components/ui/button";
import { CampaignSendingNotice, useSendingProblems } from "@/components/dashboard/campaign-sending-notice";
import { WaitingTemplateNote, type TemplateChoice } from "@/components/dashboard/campaign-form";

export default function CampaignsPage() {
  const read = useAuthedQuery(api.campaigns.list, {}) as Doc<"dripCampaigns">[] | undefined;
  const listed = useAuthedQuery(api.templates.list, {}) as { templates: TemplateChoice[] } | undefined;
  const access = useEditAccess();
  const blocked = Boolean(useSendingProblems()?.length);
  const byId = (id: string) => listed?.templates.find((template) => template._id === id);
  // The list reads one past the most there can be: more than that (old data) is said, never hidden silently.
  const more = read !== undefined && read.length > CAMPAIGNS_MAX;
  const campaigns = read?.slice(0, CAMPAIGNS_MAX);
  const full = campaigns !== undefined && campaigns.length >= CAMPAIGNS_MAX;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Campaigns</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            A set of emails sent to a person one after another, a few days apart, after you add them.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{SEND_TIME_LINE}</p>
        </div>
        {access && full ? (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button disabled aria-describedby="campaigns-full">
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              New campaign
            </Button>
            <p id="campaigns-full" className="max-w-xs text-xs text-muted-foreground sm:text-right">
              {more
                ? "You have more campaigns than there can be now. Delete ones you no longer use to add another."
                : `You have ${CAMPAIGNS_MAX} campaigns, the most there can be. Delete one you no longer use to add another.`}
            </p>
          </div>
        ) : access ? (
          <Link
            href="/dashboard/campaigns/new"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            New campaign
          </Link>
        ) : null}
      </div>
      <CampaignSendingNotice />
      {more ? (
        <p role="status" className="text-sm text-muted-foreground">
          Only your newest {CAMPAIGNS_MAX} campaigns are shown here. Delete ones you no longer use to see the older ones.
        </p>
      ) : null}
      {access === false ?<p className="text-sm text-muted-foreground">Only people who can edit can change campaigns.</p> : null}

      {campaigns === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your campaigns…
        </p>
      ) : campaigns.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-16 text-center">
          <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
            <Megaphone className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
          </div>
          <h2 className="font-display text-xl font-normal">No campaigns yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            {!access
              ? "None have been made yet."
              : listed && listed.templates.length === 0
                ? "Each email in a campaign is one of your email templates. Write a template first, then make a campaign with New campaign."
                : "Make your first one with New campaign."}
          </p>
          {access && listed && listed.templates.length === 0 ? (
            <Link href="/dashboard/templates/new" className="mt-4 text-sm font-medium text-primary underline underline-offset-2">
              Write a template
            </Link>
          ) : null}
        </div>
      ) : (
        <ul aria-label="Campaigns" className="space-y-4">
          {campaigns.map((campaign) => (
            <li key={campaign._id} className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="min-w-0 break-words font-display text-lg font-normal">
                  <Link href={`/dashboard/campaigns/${campaign._id}`} className="text-primary hover:underline">
                    {campaign.name}
                  </Link>
                </h2>
                <span
                  className={`inline-flex h-6 items-center rounded-md px-2 text-xs font-medium ${
                    campaign.isActive && !blocked ? "bg-success-container text-success" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {!campaign.isActive ? "Off" : blocked ? "On, but nothing can be sent yet" : "On"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {campaign.steps.length === 1 ? "1 email" : `${campaign.steps.length} emails`}
                {campaign.isActive ? "" : ". Off: nobody is emailed"}
              </p>
              {[...new Set(campaign.steps.map((step) => step.templateId))].map((templateId) => (
                <div key={templateId} className="mt-1">
                  <WaitingTemplateNote template={byId(templateId)} />
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
