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
    <div className="space-y-6">
      {/* Monthly/Annual Toggle */}
      <div className="flex items-center justify-center gap-3">
        <span
          className={`text-sm ${!isAnnual ? "font-semibold" : "text-muted-foreground"}`}
        >
          Monthly
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsAnnual(!isAnnual)}
          className={`relative h-6 w-11 rounded-md p-0 transition-colors ${isAnnual ? "bg-primary" : "bg-muted"}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-md bg-background transition-transform ${isAnnual ? "translate-x-5" : ""}`}
          />
        </Button>
        <span
          className={`text-sm ${isAnnual ? "font-semibold" : "text-muted-foreground"}`}
        >
          Annual{" "}
          <span className="text-success text-xs">(2 months free)</span>
        </span>
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = currentTier === plan.key;
          const price = isAnnual && "annual" in plan
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ? Math.round((plan as any).annual / 12)
            : plan.monthly;

          return (
            <div
              key={plan.key}
              className={`relative rounded-lg border p-6 ${
                plan.popular ? "border-primary ring-1 ring-primary" : ""
              }`}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-md bg-primary px-3 py-0.5 text-xs text-primary-foreground">
                  Most Popular
                </span>
              )}

              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <div className="mt-2">
                <span className="text-3xl font-semibold">${price}</span>
                <span className="text-muted-foreground">/mo</span>
                {"seatPrice" in plan && (
                  <p className="text-sm text-muted-foreground">
                    + ${plan.seatPrice}/seat/mo
                  </p>
                )}
              </div>

              <ul className="mt-4 space-y-2">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm">
                    <span className="text-success mt-0.5">✓</span>
                    {feature}
                  </li>
                ))}
              </ul>

              <Button
                className="mt-6 w-full"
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
