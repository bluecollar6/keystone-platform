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
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span
          className={
            isLimit
              ? "font-medium tabular-nums text-error"
              : isWarning
                ? "tabular-nums text-warning"
                : "tabular-nums text-muted-foreground"
          }
        >
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-1.5 rounded-full transition-all ${
            isLimit
              ? "bg-error"
              : isWarning
                ? "bg-warning"
                : "bg-primary"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {isLimit && (
        <p className="mt-2 text-xs text-error">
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
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  }

  const tierInfo =
    usage.tier === "team"
      ? SUBSCRIPTION_TIERS.team
      : usage.tier === "brokerage"
        ? SUBSCRIPTION_TIERS.brokerage
        : SUBSCRIPTION_TIERS.solo;

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-xl">Billing & Usage</h1>

      {/* Payment Failed Banner */}
      {org.status === "past_due" && (
        <div className="rounded-lg bg-error-container px-5 py-4 text-error">
          <p className="font-medium">Payment failed</p>
          <p className="mt-1 text-sm leading-6">
            Please update your payment method to avoid service interruption.
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={handleManageBilling}
          >
            Update Payment Method
          </Button>
        </div>
      )}

      {/* Trial Banner */}
      {org.status === "trialing" && org.trialEndsAt && (
        <div className="rounded-lg bg-info-container px-5 py-4 text-info">
          <p className="font-medium">Free Trial Active</p>
          <p className="mt-1 text-sm leading-6">
            Your trial ends on{" "}
            {new Date(org.trialEndsAt).toLocaleDateString()}. You have full
            Team-tier access during your trial.
          </p>
        </div>
      )}

      {/* Cancellation Notice */}
      {org.subscriptionCanceledAt && org.status === "active" && (
        <div className="rounded-lg bg-warning-container px-5 py-4 text-warning">
          <p className="font-medium">Cancellation Scheduled</p>
          <p className="mt-1 text-sm leading-6">
            Your plan remains active until the end of the current billing period.
          </p>
        </div>
      )}

      {/* Current Plan */}
      <Card className="gap-0 p-6 sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:p-7">
        <div className="min-w-0">
        <h2 className="eyebrow">
          Current Plan
        </h2>
        <span aria-hidden="true" className="gold-rule mt-3" />
        <p className="mt-4 font-display text-3xl capitalize">{tierInfo.name}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Status:{" "}
          <span
            className={`inline-flex h-5 items-center rounded-md px-2 text-xs font-medium capitalize ${
              org.status === "active"
                ? "bg-success-container text-success"
                : org.status === "past_due"
                  ? "bg-error-container text-error"
                  : org.status === "trialing"
                    ? "bg-info-container text-info"
                    : "bg-muted text-muted-foreground"
            }`}
          >
            {org.status}
          </span>
        </p>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 sm:mt-0">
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
        <Card className="gap-3 p-6 sm:p-7">
          <h3 className="text-lg">Receipts for your records</h3>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Every payment has an invoice showing the date, the amount and
            who was paid. Download them for your bookkeeper or your tax
            return.
          </p>
          <Button variant="outline" size="sm" className="self-start" onClick={handleManageBilling}>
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
        <Card className="gap-3 p-6 ring-destructive/30 sm:p-7">
          <h3 className="text-lg">Cancel Subscription?</h3>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Your plan will remain active until the end of the current billing
            period. You can reactivate anytime.
          </p>
          <div className="flex flex-wrap gap-2">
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
      <Card className="gap-6 p-6 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="eyebrow">
            Usage This Period
          </h2>
          <span className="text-xs tabular-nums text-muted-foreground">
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
        <div className="rounded-lg bg-warning-container px-5 py-4 text-sm leading-6 text-warning">
          Stripe is in bypass mode. Plan changes take effect immediately without payment processing. Connect Stripe when ready.
        </div>
      )}

      {/* Stripe Bypass Confirmation Dialog */}
      {bypassDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-deep/50 backdrop-blur-[2px]">
          <Card className="mx-4 max-w-md space-y-4 p-6 shadow-lg">
            <h3 className="text-lg">
              Activate {
                SUBSCRIPTION_TIERS[bypassDialog.tier as keyof typeof SUBSCRIPTION_TIERS]?.name
                ?? bypassDialog.tier
              } Plan
            </h3>
            <p className="text-sm leading-6 text-muted-foreground">
              Stripe billing is not connected yet. This will activate the plan
              immediately without payment processing.
            </p>
            <p className="text-sm leading-6 text-muted-foreground">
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
