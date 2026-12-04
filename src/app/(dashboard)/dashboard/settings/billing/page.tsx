"use client";

import { useState } from "react";
import { useAction } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { SUBSCRIPTION_TIERS, STRIPE_BYPASS_MODE } from "@/lib/constants";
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
              ? "text-error font-semibold"
              : isWarning
                ? "text-warning"
                : "text-on-surface-variant"
          }
        >
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-1 h-3 w-full rounded-md bg-surface-container-low">
        <div
          className={`h-3 rounded-md transition-all ${
            isLimit
              ? "bg-error-container0"
              : isWarning
                ? "bg-warning"
                : "bg-primary"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {isLimit && (
        <p className="mt-1 text-xs text-error">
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
  const bypassActivation = useAction(api.stripeActions.bypassActivation);

  const [showChangePlan, setShowChangePlan] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [bypassDialog, setBypassDialog] = useState<{
    tier: string;
    isAnnual: boolean;
  } | null>(null);

  const handleManageBilling = async () => {
    if (STRIPE_BYPASS_MODE) {
      toast.info("Stripe is in bypass mode. Billing portal is not available yet.");
      return;
    }
    try {
      const result = await createPortalSession({});
      if (result?.url) window.location.href = result.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to open billing portal");
    }
  };

  const handleSelectPlan = async (tier: string, isAnnual: boolean) => {
    if (STRIPE_BYPASS_MODE) {
      setBypassDialog({ tier, isAnnual });
      return;
    }
    try {
      if (tier !== "solo" && tier !== "team" && tier !== "brokerage") throw new Error("Invalid plan");
      const result = await createCheckout({ tier, isAnnual });
      if (result?.url) window.location.href = result.url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start checkout");
    }
  };

  const handleBypassConfirm = async () => {
    if (!bypassDialog) return;
    const validTier = bypassDialog.tier as "solo" | "team" | "brokerage";
    try {
      await bypassActivation({ tier: validTier });
      toast.success(`Plan activated: ${SUBSCRIPTION_TIERS[validTier]?.name ?? validTier}. Stripe billing will be connected later.`);
      setBypassDialog(null);
      setShowChangePlan(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to activate plan");
    }
  };

  if (!usage || !org) {
    return <p className="text-on-surface-variant">Loading...</p>;
  }

  const tierInfo =
    usage.tier === "team"
      ? SUBSCRIPTION_TIERS.team
      : usage.tier === "brokerage"
        ? SUBSCRIPTION_TIERS.brokerage
        : SUBSCRIPTION_TIERS.solo;

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="font-sans text-2xl font-semibold text-on-surface">Billing & Usage</h1>

      {/* Payment Failed Banner */}
      {org.status === "past_due" && (
        <div className="rounded-lg bg-error-container border border-error/30 p-4 text-error">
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
        <div className="rounded-lg bg-blue-50 border border-blue-200 p-4 text-info">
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
        <div className="rounded-lg bg-warning-container border border-yellow-200 p-4 text-warning">
          <p className="font-medium">Cancellation Scheduled</p>
          <p className="text-sm mt-1">
            Your plan remains active until the end of the current billing period.
          </p>
        </div>
      )}

      {/* Current Plan */}
      <Card className="p-4">
        <h2 className="text-xs font-medium text-on-surface-variant">
          Current Plan
        </h2>
        <p className="mt-1 text-lg font-semibold capitalize">{tierInfo.name}</p>
        <p className="text-sm text-on-surface-variant">
          Status:{" "}
          <span
            className={
              org.status === "active"
                ? "text-success"
                : org.status === "past_due"
                  ? "text-error"
                  : org.status === "trialing"
                    ? "text-info"
                    : "text-on-surface-variant"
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

      {/* Receipts */}
      {org.stripeCustomerId && !STRIPE_BYPASS_MODE && (
        <Card className="p-4 space-y-2">
          <h3 className="font-semibold">Receipts for your records</h3>
          <p className="text-sm text-on-surface-variant">
            Every payment has an invoice showing the date, the amount and
            who was paid. Download them for your bookkeeper or your tax
            return.
          </p>
          <Button variant="outline" size="sm" onClick={handleManageBilling}>
            View and download receipts
          </Button>
        </Card>
      )}

      {/* Plan Selection */}
      {showChangePlan && (
        <PlanSelection
          currentTier={org.tier}
          onSelect={handleSelectPlan}
        />
      )}

      {/* Cancel Confirmation */}
      {showCancelConfirm && (
        <Card className="border-error/30 p-4 space-y-3">
          <h3 className="font-semibold">Cancel Subscription?</h3>
          <p className="text-sm text-on-surface-variant">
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
          <h2 className="text-xs font-medium text-on-surface-variant">
            Usage This Period
          </h2>
          <span className="text-xs text-on-surface-variant">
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

      {/* Stripe Bypass Mode Banner */}
      {STRIPE_BYPASS_MODE && (
        <div className="rounded-lg bg-yellow-50 border border-yellow-200 p-3 text-sm text-yellow-800">
          Stripe is in bypass mode. Plan changes take effect immediately without payment processing. Connect Stripe when ready.
        </div>
      )}

      {/* Stripe Bypass Confirmation Dialog */}
      {bypassDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="mx-4 max-w-md p-6 space-y-4">
            <h3 className="font-sans text-lg font-semibold">
              Activate {
                SUBSCRIPTION_TIERS[bypassDialog.tier as keyof typeof SUBSCRIPTION_TIERS]?.name
                ?? bypassDialog.tier
              } Plan
            </h3>
            <p className="text-sm text-on-surface-variant">
              Stripe billing is not connected yet. This will activate the plan
              immediately without payment processing.
            </p>
            <p className="text-sm text-on-surface-variant">
              When Stripe is connected later, you can migrate to real billing.
              No charges will be made until then.
            </p>
            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setBypassDialog(null)}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={handleBypassConfirm}>
                Activate Plan
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
