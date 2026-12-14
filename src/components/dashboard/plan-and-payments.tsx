"use client";

import { useEffect, useState } from "react";
import { useAction } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api as _api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";
import { PlanSelection } from "@/components/dashboard/plan-selection";
import { Card } from "@/components/ui/card";
import { serverMessage } from "@/lib/server-message";
import { featureOn } from "@/lib/feature-readiness";
import { useAuth } from "@clerk/nextjs";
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
        // Nothing is stopped at a plan's amount (usage.ts): this only says where it stands.
        <p className="mt-2 text-xs text-error">
          You have used this plan&apos;s monthly amount of {label.toLowerCase()}.
        </p>
      )}
    </div>
  );
}

/**
 * The plan, the prices and the payments. Only for a server that can take payments (usage.getSent says so): the settings
 * page never renders it otherwise. `trialEndsAt` may have passed, also while the page is open: the clock here says.
 * `neverPaid`: nothing was ever paid, so no payment can have failed.
 */
export function PlanAndPayments({ trialEndsAt, neverPaid }: { trialEndsAt: number | null; neverPaid: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const trialPassed = trialEndsAt !== null && trialEndsAt <= now;
  const usage = useAuthedQuery(api.usage.getCurrent);
  const org = useAuthedQuery(api.organizations.getCurrent);
  // Only the owner can open checkout or Stripe's payment page (stripeActions, which compare the sign-in with ownerId):
  // nobody else is offered them, nor anyone while the sign-in service has not said who they are.
  const { userId } = useAuth();
  const isOwner = Boolean(org && userId && userId === org.ownerId);
  const createCheckout = useAction(api.stripeActions.createCheckoutSession);
  const createPortalSession = useAction(api.stripeActions.createPortalSession);

  const [showChangePlan, setShowChangePlan] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const handleManageBilling = async () => {
    try {
      const result = await createPortalSession({});
      if (result?.url) window.location.href = result.url;
    } catch (err) {
      toast.error(serverMessage(err, "The payment page did not open. Try again."));
    }
  };

  const handleSelectPlan = async (tier: string, isAnnual: boolean) => {
    try {
      if (tier !== "solo" && tier !== "team" && tier !== "brokerage") throw new Error("Invalid plan");
      const result = await createCheckout({ tier, isAnnual });
      if (result?.url) window.location.href = result.url;
    } catch (err) {
      toast.error(serverMessage(err, "The payment page did not open. Try again."));
    }
  };

  if (!usage || !org) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  // Past due with nothing ever paid is a trial that ended, also where this computer's clock has not got there yet.
  const trialEnded = neverPaid && (trialPassed || org.status === "past_due");

  const tierInfo =
    usage.tier === "team"
      ? SUBSCRIPTION_TIERS.team
      : usage.tier === "brokerage"
        ? SUBSCRIPTION_TIERS.brokerage
        : { ...SUBSCRIPTION_TIERS.solo, name: "Solo" };
  // A plan is theirs once they pay for it: on a trial, every plan can still be chosen, Solo too. Read from the status,
  // as the subscription's own id is never sent to the browser (convex/lib/workspaceRow.ts); a payment that failed after
  // paying is still their plan, an ended trial (nothing ever paid) is not.
  const paying = org.status === "active" || (org.status === "past_due" && !neverPaid);

  return (
    <div className="space-y-6">
      {trialEnded && (
        <div className="rounded-lg bg-info-container px-5 py-4 text-info">
          <p className="font-medium">Your free trial has ended</p>
          <p className="mt-1 text-sm leading-6">
            {isOwner ? "No payment was taken. To subscribe, press Change plan." : "No payment was taken."}
          </p>
        </div>
      )}

      {/* Payment Failed Banner */}
      {org.status === "past_due" && !trialEnded && (
        <div className="rounded-lg bg-error-container px-5 py-4 text-error">
          <p className="font-medium">Payment failed</p>
          <p className="mt-1 text-sm leading-6">
            {isOwner
              ? "Stripe could not take the last payment. Update the card on the payment page."
              : "Stripe could not take the last payment. Ask the workspace's owner to update the card."}
          </p>
          {isOwner && (
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={handleManageBilling}
            >
              Update the card
            </Button>
          )}
        </div>
      )}

      {/* Trial Banner */}
      {org.status === "trialing" && trialEndsAt !== null && !trialPassed && (
        <div className="rounded-lg bg-info-container px-5 py-4 text-info">
          <p className="font-medium">Free trial active</p>
          <p className="mt-1 text-sm leading-6">
            Your trial ends on{" "}
            {new Date(trialEndsAt).toLocaleDateString()}. Nothing is charged
            unless you choose a plan.
          </p>
        </div>
      )}

      {/* Cancellation Notice */}
      {org.subscriptionCanceledAt && org.status === "active" && (
        <div className="rounded-lg bg-warning-container px-5 py-4 text-warning">
          <p className="font-medium">Cancellation scheduled</p>
          <p className="mt-1 text-sm leading-6">
            Your plan stays active until the end of the period you have paid for.
          </p>
        </div>
      )}

      {/* Current Plan */}
      <Card className="gap-0 p-6 sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:p-7">
        <div className="min-w-0">
        <h2 className="eyebrow">
          Current plan
        </h2>
        <span aria-hidden="true" className="gold-rule mt-3" />
        <p className="mt-4 font-display text-3xl capitalize">{tierInfo.name}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Status:{" "}
          <span
            className={`inline-flex h-5 items-center rounded-md px-2 text-xs font-medium first-letter:uppercase ${
              org.status === "active"
                ? "bg-success-container text-success"
                : org.status === "past_due" && !trialEnded
                  ? "bg-error-container text-error"
                  : org.status === "trialing" && !trialEnded
                    ? "bg-info-container text-info"
                    : "bg-muted text-muted-foreground"
            }`}
          >
            {trialEnded ? "Trial ended, not charged" : org.status.replace("_", " ")}
          </span>
        </p>
        {!isOwner && userId && (
          <p className="mt-3 text-sm text-muted-foreground">
            Only the workspace&apos;s owner can change the plan or the payment details.
          </p>
        )}
        </div>
        {isOwner && (
        <div className="mt-5 flex flex-wrap gap-2 sm:mt-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowChangePlan(!showChangePlan)}
          >
            {showChangePlan ? "Hide plans" : "Change plan"}
          </Button>
          {org.stripeCustomerId && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleManageBilling}
              >
                Manage payment
              </Button>
              {paying && !org.subscriptionCanceledAt && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCancelConfirm(true)}
                >
                  Cancel plan
                </Button>
              )}
            </>
          )}
        </div>
        )}
      </Card>

      {/* Receipts */}
      {isOwner && org.stripeCustomerId && (
        <Card className="gap-3 p-6 sm:p-7">
          <h3 className="text-lg">Receipts for your records</h3>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Your invoices are on Stripe&apos;s payment page, which opens next.
            Download them for your bookkeeper or your tax return.
          </p>
          <Button variant="outline" size="sm" className="self-start" onClick={handleManageBilling}>
            View and download receipts
          </Button>
        </Card>
      )}

      {/* Plan Selection */}
      {isOwner && showChangePlan && paying && (
        <p className="text-sm text-muted-foreground">To change plan, you finish on Stripe&apos;s payment page.</p>
      )}
      {isOwner && showChangePlan && (
        <PlanSelection
          features="built"
          currentTier={paying ? org.tier : undefined}
          onSelect={handleSelectPlan}
        />
      )}

      {/* Cancel Confirmation */}
      {isOwner && showCancelConfirm && (
        <Card className="gap-3 p-6 ring-destructive/30 sm:p-7">
          <h3 className="text-lg">Cancel your plan?</h3>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            You cancel on Stripe&apos;s payment page, which opens next: confirm it there.
            Your plan stays active until the end of the period you have paid for.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              size="sm"
              onClick={handleManageBilling}
            >
              Open the payment page to cancel
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowCancelConfirm(false)}
            >
              Keep my plan
            </Button>
          </div>
        </Card>
      )}

      {/* Usage */}
      <Card className="gap-6 p-6 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="eyebrow">
            Usage this period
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
        {/* Texts cannot be sent until texting is switched on: no amount of them is shown before. */}
        {featureOn("contactTexting") && (
          <UsageBar
            label="Texts"
            used={usage.smsSent}
            limit={usage.smsLimit}
          />
        )}
      </Card>
    </div>
  );
}
