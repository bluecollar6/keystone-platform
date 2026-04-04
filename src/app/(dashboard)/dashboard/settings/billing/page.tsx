"use client";

import { useQuery, useAction } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const pct = limit > 0 ? Math.min((used / limit) * 100, 100) : 0;
  const isWarning = pct >= 80;
  const isLimit = pct >= 100;

  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span
          className={
            isLimit
              ? "text-red-600 font-bold"
              : isWarning
                ? "text-yellow-600"
                : "text-muted-foreground"
          }
        >
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-1 h-3 w-full rounded-full bg-muted">
        <div
          className={`h-3 rounded-full transition-all ${
            isLimit
              ? "bg-red-500"
              : isWarning
                ? "bg-yellow-500"
                : "bg-primary"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {isLimit && (
        <p className="mt-1 text-xs text-red-600">
          Limit reached — sends blocked. Upgrade your plan.
        </p>
      )}
      {isWarning && !isLimit && (
        <p className="mt-1 text-xs text-yellow-600">
          Approaching limit — consider upgrading.
        </p>
      )}
    </div>
  );
}

export default function BillingPage() {
  const usage = useQuery(api.usage.getCurrent);
  const org = useQuery(api.organizations.getCurrent);
  const createPortalSession = useAction(api.stripeActions.createPortalSession);

  const handleManageBilling = async () => {
    try {
      const result = await createPortalSession({});
      if (result?.url) {
        window.location.href = result.url;
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to open billing portal");
    }
  };

  if (!usage || !org) {
    return <p className="text-muted-foreground">Loading...</p>;
  }

  const tierInfo =
    usage.tier === "team"
      ? SUBSCRIPTION_TIERS.team
      : usage.tier === "brokerage"
        ? SUBSCRIPTION_TIERS.brokerage
        : SUBSCRIPTION_TIERS.solo;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Billing & Usage</h1>

      {/* Current Plan */}
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase">
          Current Plan
        </h2>
        <p className="mt-1 text-lg font-bold capitalize">{tierInfo.name}</p>
        <p className="text-sm text-muted-foreground">
          Status:{" "}
          <span
            className={
              org.status === "active"
                ? "text-green-600"
                : org.status === "past_due"
                  ? "text-red-600"
                  : "text-muted-foreground"
            }
          >
            {org.status}
          </span>
        </p>
        {org.stripeCustomerId && (
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={handleManageBilling}
          >
            Manage Billing
          </Button>
        )}
      </div>

      {/* Usage */}
      <div className="rounded-lg border p-4 space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase">
            Usage This Period
          </h2>
          <span className="text-xs text-muted-foreground">
            {new Date(usage.billingPeriodStart).toLocaleDateString()} —{" "}
            {new Date(usage.billingPeriodEnd).toLocaleDateString()}
          </span>
        </div>

        <UsageBar
          label="Emails"
          used={usage.emailsSent}
          limit={usage.emailsLimit}
        />
        <UsageBar
          label="SMS"
          used={usage.smsSent}
          limit={usage.smsLimit}
        />
      </div>
    </div>
  );
}
