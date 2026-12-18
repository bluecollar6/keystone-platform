"use client";

import { useState } from "react";

import { PlanAndPayments } from "@/components/dashboard/plan-and-payments";
import { Card } from "@/components/ui/card";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";

export default function SentAndBillingPage() {
  const [now] = useState(() => Date.now());
  const sent = useAuthedQuery(api.usage.getSent, { now });
  if (!sent) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>;
  // The server counts by the calendar month in UTC, so the first day is named in UTC too.
  const since = new Date(sent.since).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-display-lg">What you have sent this month</h1>
      {sent.billingSetUp ? null : (
        <p className="text-sm leading-6 text-muted-foreground">You are not being charged. There is no plan to choose yet.</p>
      )}

      <Card className="gap-5 p-6 sm:p-7">
        <div>
          <h2 className="eyebrow">Sent this month</h2>
          <p className="mt-2 text-sm text-muted-foreground">To your clients, by everyone in your workspace, since {since}.</p>
        </div>
        <dl className="grid grid-cols-2 gap-6">
          {[["Emails", sent.emailsSent], ["Texts", sent.smsSent]].map(([label, count]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-display text-3xl tabular-nums">{count.toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {sent.billingSetUp ? <PlanAndPayments trialEndsAt={sent.trialEndsAt} neverPaid={sent.neverPaid} /> : null}
    </div>
  );
}
