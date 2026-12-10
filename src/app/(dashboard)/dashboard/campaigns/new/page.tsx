"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useEditAccess } from "@/hooks/use-edit-access";
import { CampaignForm } from "@/components/dashboard/campaign-form";
import { CampaignSendingNotice } from "@/components/dashboard/campaign-sending-notice";

export default function NewCampaignPage() {
  const access = useEditAccess();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/dashboard/campaigns" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        Back to campaigns
      </Link>
      <div>
        <h1 className="text-2xl text-primary">New campaign</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A set of emails sent to a person one after another, a few days apart, after you add them. It starts off: nothing
          is sent until you turn it on.
        </p>
      </div>
      <CampaignSendingNotice />
      {access === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      ) : access ? (
        <CampaignForm canEdit />
      ) : (
        <p className="text-sm text-muted-foreground">Only people who can edit can change campaigns.</p>
      )}
    </div>
  );
}
