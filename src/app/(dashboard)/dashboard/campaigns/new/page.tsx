"use client";

import { useState } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { ArrowLeft } from "lucide-react";
import { api } from "../../../../../../convex/_generated/api";
import type { Doc } from "../../../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";
import { CampaignForm } from "@/components/dashboard/campaign-form";
import { CampaignSendingNotice } from "@/components/dashboard/campaign-sending-notice";
import { campaignDraftOwner } from "@/lib/campaign-drafts";

export default function NewCampaignPage() {
  const accessNow = useEditAccess();
  const { user } = useUser();
  const org = useAuthedQuery(api.organizations.getCurrent, {}) as Doc<"organizations"> | null | undefined;
  const orgIdNow = org === undefined ? undefined : (org?._id ?? null);
  // Once open, the form stays while the sign-in is being checked again: one just made is not kept in the tab.
  const [known, setKnown] = useState({ access: accessNow, orgId: orgIdNow });
  const access = accessNow ?? known.access;
  const orgId = orgIdNow === undefined ? known.orgId : orgIdNow;
  if (known.access !== access || known.orgId !== orgId) setKnown({ access, orgId });
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/dashboard/campaigns" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to campaigns
      </Link>
      <div>
        <h1 className="text-2xl text-primary">New campaign</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A set of emails sent to a person one after another, a few days apart, after you add them. Make the campaign, add
          people on the next screen, then turn it on. Nothing is sent until you do.
        </p>
      </div>
      <CampaignSendingNotice />
      {access === undefined || !user || orgId === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      ) : access && orgId ? (
        // Made afresh for each workspace; the one it is for is sent with it, and the server refuses it if another is open by then.
        <CampaignForm key={orgId} canEdit draftFor={campaignDraftOwner(user.id, orgId)} workspace={orgId} />
      ) : (
        <p className="text-sm text-muted-foreground">Only people who can edit can change campaigns.</p>
      )}
    </div>
  );
}
