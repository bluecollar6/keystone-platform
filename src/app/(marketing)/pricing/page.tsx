"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";
import { PlanSelection } from "@/components/dashboard/plan-selection";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const COMPARISON_FEATURES = [
  { category: "Core", features: [
    { name: "Unlimited contacts", solo: true, team: true, brokerage: true },
    { name: "Contact behavioral scoring", solo: true, team: true, brokerage: true },
    { name: "Communication timeline", solo: true, team: true, brokerage: true },
    { name: "CSV contact import", solo: true, team: true, brokerage: true },
  ]},
  { category: "Website & Portal", features: [
    { name: "Branded subdomain website", solo: true, team: true, brokerage: true },
    { name: "Custom domain", solo: "$10/mo add-on", team: true, brokerage: true },
    { name: "Client portal with IDX search", solo: true, team: true, brokerage: true },
    { name: "Blog", solo: true, team: true, brokerage: true },
  ]},
  { category: "Communication", features: [
    { name: "Email campaigns", solo: true, team: true, brokerage: true },
    { name: "SMS messaging", solo: true, team: true, brokerage: true },
    { name: "Drip campaigns", solo: true, team: true, brokerage: true },
    { name: "SMS per month", solo: "500", team: "1,500", brokerage: "5,000" },
    { name: "Emails per month", solo: "5,000", team: "15,000", brokerage: "50,000" },
  ]},
  { category: "Transactions", features: [
    { name: "Transaction management", solo: true, team: true, brokerage: true },
    { name: "Document storage", solo: true, team: true, brokerage: true },
    { name: "Checklists & deadlines", solo: true, team: true, brokerage: true },
  ]},
  { category: "Team & Brokerage", features: [
    { name: "Team member management", solo: false, team: true, brokerage: true },
    { name: "Lead routing", solo: false, team: true, brokerage: true },
    { name: "Shared pipelines", solo: false, team: true, brokerage: true },
    { name: "Brokerage-wide reporting", solo: false, team: false, brokerage: true },
    { name: "API access", solo: false, team: false, brokerage: true },
    { name: "White-label branding", solo: false, team: false, brokerage: true },
    { name: "Priority support", solo: false, team: false, brokerage: true },
  ]},
];

const FAQ_ITEMS = [
  {
    question: "Can I switch plans later?",
    answer: "Yes. Upgrade or downgrade at any time from your billing settings. Changes take effect on your next billing cycle. When upgrading, you get immediate access to new features.",
  },
  {
    question: "What happens after the free trial?",
    answer: "After 14 days, you'll be prompted to enter payment information to continue. If you don't subscribe, your account will be paused (not deleted) and your data preserved for 30 days.",
  },
  {
    question: "Are there any setup fees?",
    answer: "No. There are no setup fees, no contracts, and no hidden charges. You pay the listed price plus any optional add-ons.",
  },
  {
    question: "How does per-seat pricing work?",
    answer: "For Team and Brokerage plans, the base price covers the account owner. Each additional team member is billed at the per-seat rate shown. You can add or remove seats at any time.",
  },
  {
    question: "Do you offer annual discounts?",
    answer: "Yes! The Solo plan offers an annual option that saves you 2 months (pay for 10, get 12). Team and Brokerage annual pricing is coming soon.",
  },
];

function CellValue({ value }: { value: boolean | string }) {
  if (value === true) {
    return <span className="text-gold-deep">&#10003;</span>;
  }
  if (value === false) {
    return <span className="text-muted-foreground/60">&mdash;</span>;
  }
  return <span className="text-sm tabular-nums text-foreground">{value}</span>;
}

export default function PricingPage() {
  const router = useRouter();
  const handlePlanSelect = (_tier: string, _isAnnual: boolean) => {
    // TODO: Redirect to Stripe Checkout or onboarding
    router.push("/sign-up");
  };

  return (
    <div>
      {/* Header */}
      <section className="mx-auto flex max-w-3xl flex-col items-center px-6 pb-14 pt-20 text-center sm:px-8 sm:pb-16 sm:pt-28">
        <p className="eyebrow">Plans</p>
        <span className="gold-rule mt-4" aria-hidden="true" />
        <h1 className="mt-7 text-display-xl text-foreground">Pricing</h1>
        <p className="mt-6 text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          Simple, transparent pricing for agents, teams, and brokerages. Start free for 14 days.
        </p>
      </section>

      {/* Plan Selection */}
      <section className="mx-auto max-w-5xl px-6 pb-20 sm:px-8 sm:pb-28">
        <PlanSelection onSelect={handlePlanSelect} />
      </section>

      {/* Feature Comparison Table */}
      <section className="border-y bg-linen px-6 py-20 sm:px-8 sm:py-24 lg:py-28">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-col items-center text-center">
            <p className="eyebrow">Compare</p>
            <span className="gold-rule mt-4" aria-hidden="true" />
            <h2 className="mt-6 text-display-lg text-foreground">Full Feature Comparison</h2>
          </div>

          <div className="mt-14 overflow-x-auto rounded-xl bg-card shadow-soft ring-1 ring-border">
            <Table className="w-full text-sm">
              <TableHeader>
                <TableRow className="border-b">
                  <TableHead className="px-5 py-4 text-left">Feature</TableHead>
                  <TableHead className="px-5 py-4 text-center">{SUBSCRIPTION_TIERS.solo.name}</TableHead>
                  <TableHead className="px-5 py-4 text-center">{SUBSCRIPTION_TIERS.team.name}</TableHead>
                  <TableHead className="px-5 py-4 text-center">{SUBSCRIPTION_TIERS.brokerage.name}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {COMPARISON_FEATURES.map((group) => (
                  <TableBody key={group.category}>
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="bg-muted/60 px-5 pb-2.5 pt-6 text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-gold-deep"
                      >
                        {group.category}
                      </TableCell>
                    </TableRow>
                    {group.features.map((feat) => (
                      <TableRow key={feat.name} className="border-b">
                        <TableCell className="px-5 py-3.5 text-foreground">{feat.name}</TableCell>
                        <TableCell className="px-5 py-3.5 text-center">
                          <CellValue value={feat.solo} />
                        </TableCell>
                        <TableCell className="px-5 py-3.5 text-center">
                          <CellValue value={feat.team} />
                        </TableCell>
                        <TableCell className="px-5 py-3.5 text-center">
                          <CellValue value={feat.brokerage} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-6 py-20 sm:px-8 sm:py-24 lg:py-28">
        <div className="flex flex-col items-center text-center">
          <p className="eyebrow">Questions</p>
          <span className="gold-rule mt-4" aria-hidden="true" />
          <h2 className="mt-6 text-display-lg text-foreground">Pricing FAQ</h2>
        </div>
        <div className="mt-14 border-t">
          {FAQ_ITEMS.map((faq) => (
            <div key={faq.question} className="border-b py-8">
              <h3 className="text-xl leading-7 text-foreground">{faq.question}</h3>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">{faq.answer}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="surface-forest px-6 py-24 sm:px-8 lg:py-32">
        <div className="mx-auto max-w-3xl text-center">
          <span className="gold-rule mx-auto" aria-hidden="true" />
          <h2 className="mt-8 text-display-lg text-cream">Ready to Get Started?</h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-cream/75 sm:text-lg sm:leading-8">
            Start your 14-day free trial today. No credit card required.
          </p>
          <div className="mt-10">
            <Link
              href="/sign-up"
              className="inline-flex h-12 items-center justify-center rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream"
            >
              Start Free Trial
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
