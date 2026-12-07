"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";

const PLANS = [
  {
    key: "solo" as const,
    name: SUBSCRIPTION_TIERS.solo.name,
    monthly: SUBSCRIPTION_TIERS.solo.price,
    annual: SUBSCRIPTION_TIERS.solo.annualPrice,
    features: [
      "CRM with unlimited contacts",
      "Branded subdomain website",
      "Client portal with IDX search",
      "Email & SMS (500 SMS / 5K emails)",
      "Drip campaigns",
      "Transaction management",
    ],
  },
  {
    key: "team" as const,
    name: SUBSCRIPTION_TIERS.team.name,
    monthly: SUBSCRIPTION_TIERS.team.basePrice,
    seatPrice: SUBSCRIPTION_TIERS.team.seatPrice,
    features: [
      "Everything in Solo, plus:",
      "Custom domain included",
      "Team member management",
      "Lead routing",
      "Shared pipelines",
      "1,500 SMS / 15K emails per month",
    ],
    popular: true,
  },
  {
    key: "brokerage" as const,
    name: SUBSCRIPTION_TIERS.brokerage.name,
    monthly: SUBSCRIPTION_TIERS.brokerage.basePrice,
    seatPrice: SUBSCRIPTION_TIERS.brokerage.seatPrice,
    features: [
      "Everything in Team, plus:",
      "Brokerage-wide reporting",
      "API access",
      "White-label branding",
      "5,000 SMS / 50K emails per month",
      "Priority support",
    ],
  },
];

interface PlanSelectionProps {
  currentTier?: string;
  onSelect: (tier: string, isAnnual: boolean) => void;
}

export function PlanSelection({ currentTier, onSelect }: PlanSelectionProps) {
  const [isAnnual, setIsAnnual] = useState(false);

  return (
    <div className="space-y-8">
      {/* Monthly/Annual Toggle */}
      <div className="flex items-center justify-center gap-3">
        <span
          className={`text-sm ${!isAnnual ? "font-medium text-foreground" : "text-muted-foreground"}`}
        >
          Monthly
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsAnnual(!isAnnual)}
          className={`relative h-6 min-h-6 w-11 rounded-full border border-input p-0 transition-colors hover:bg-surface-container-high ${isAnnual ? "border-primary bg-primary hover:bg-forest-soft" : "bg-muted"}`}
        >
          <span
            className={`absolute left-0.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 rounded-full bg-paper shadow-sm transition-transform ${isAnnual ? "translate-x-5" : ""}`}
          />
        </Button>
        <span
          className={`text-sm ${isAnnual ? "font-medium text-foreground" : "text-muted-foreground"}`}
        >
          Annual{" "}
          <span className="text-xs text-gold-deep">(2 months free)</span>
        </span>
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = currentTier === plan.key;
          const price = isAnnual && "annual" in plan
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ? Math.round((plan as any).annual / 12)
            : plan.monthly;

          return (
            <div
              key={plan.key}
              className={`relative flex flex-col overflow-hidden rounded-xl bg-card p-6 ring-1 sm:p-7 ${
                plan.popular ? "shadow-md ring-gold/50" : "shadow-soft ring-foreground/[0.07]"
              }`}
            >
              {plan.popular && (
                <span aria-hidden="true" className="gold-hairline absolute inset-x-0 top-0" />
              )}
              <p className="eyebrow min-h-4">
                {plan.popular ? "Most Popular" : isCurrent ? <span aria-hidden="true">Your plan</span> : null}
              </p>

              <h3 className="mt-3 text-2xl">{plan.name}</h3>
              <div className="mt-4 border-b pb-5">
                <span className="font-display text-4xl tabular-nums">${price}</span>
                <span className="ml-1 text-sm text-muted-foreground">/mo</span>
                {"seatPrice" in plan && (
                  <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                    + ${plan.seatPrice}/seat/mo
                  </p>
                )}
              </div>

              <ul className="mt-5 flex-1 space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5 text-sm leading-6">
                    <span aria-hidden="true" className="text-gold-deep">✓</span>
                    {feature}
                  </li>
                ))}
              </ul>

              <Button
                className="mt-7 w-full"
                variant={isCurrent ? "outline" : "default"}
                disabled={isCurrent}
                onClick={() => onSelect(plan.key, isAnnual)}
              >
                {isCurrent ? "Current Plan" : "Select Plan"}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
