"use client";

import { useState } from "react";
import { useAction } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";
import { PlanSelection } from "@/components/dashboard/plan-selection";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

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
    </div>
  );
}

export default function BillingPage() {
  const usage = useAuthedQuery(api.usage.getCurrent);
  const org = useAuthedQuery(api.organizations.getCurrent);
  const createCheckout = useAction(api.stripeActions.createCheckoutSession);
  const createPortalSession = useAction(api.stripeActions.createPortalSession);

  const [showChangePlan, setShowChangePlan] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const handleManageBilling = async () => {
    try {
      const result = await createPortalSession({});
      if (result?.url) window.location.href = result.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to open billing portal");
    }
  };

  const handleSelectPlan = async (tier: string, isAnnual: boolean) => {
    try {
      // In production, you'd use real Stripe Price IDs from constants
      const result = await createCheckout({
        priceId: `price_${tier}_${isAnnual ? "annual" : "monthly"}`,
        isAnnual,
      });
      if (result?.url) window.location.href = result.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start checkout");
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
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">Billing & Usage</h1>

      {/* Payment Failed Banner */}
      {org.status === "past_due" && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-700">
          <p className="font-medium">Payment failed</p>
          <p className="text-sm mt-1">
            Please update your payment method to avoid service interruption.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={handleManageBilling}
          >
            Update Payment Method
          </Button>
        </div>
      )}

      {/* Trial Banner */}
      {org.status === "trialing" && org.trialEndsAt && (
        <div className="rounded-lg bg-blue-50 border border-blue-200 p-4 text-blue-700">
          <p className="font-medium">Free Trial Active</p>
          <p className="text-sm mt-1">
            Your trial ends on{" "}
            {new Date(org.trialEndsAt).toLocaleDateString()}. You have full
            Team-tier access during your trial.
          </p>
        </div>
      )}

      {/* Cancellation Notice */}
      {org.subscriptionCanceledAt && org.status === "active" && (
        <div className="rounded-lg bg-yellow-50 border border-yellow-200 p-4 text-yellow-700">
          <p className="font-medium">Cancellation Scheduled</p>
          <p className="text-sm mt-1">
            Your plan remains active until the end of the current billing period.
          </p>
        </div>
      )}

      {/* Current Plan */}
      <Card className="p-4">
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
                  : org.status === "trialing"
                    ? "text-blue-600"
                    : "text-muted-foreground"
            }
          >
            {org.status}
          </span>
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowChangePlan(!showChangePlan)}
          >
            {showChangePlan ? "Hide Plans" : "Change Plan"}
          </Button>
          {org.stripeCustomerId && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleManageBilling}
              >
                Manage Payment
              </Button>
              {!org.subscriptionCanceledAt && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCancelConfirm(true)}
                >
                  Cancel Plan
                </Button>
              )}
            </>
          )}
        </div>
      </Card>

      {/* Plan Selection */}
      {showChangePlan && (
        <PlanSelection
          currentTier={org.tier}
          onSelect={handleSelectPlan}
        />
      )}

      {/* Cancel Confirmation */}
      {showCancelConfirm && (
        <Card className="border-red-200 p-4 space-y-3">
          <h3 className="font-semibold">Cancel Subscription?</h3>
          <p className="text-sm text-muted-foreground">
            Your plan will remain active until the end of the current billing
            period. You can reactivate anytime.
          </p>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              onClick={handleManageBilling}
            >
              Confirm Cancellation
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowCancelConfirm(false)}
            >
              Keep Plan
            </Button>
          </div>
        </Card>
      )}

      {/* Usage */}
      <Card className="p-4 space-y-4">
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
      </Card>
    </div>
  );
}
