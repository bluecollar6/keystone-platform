"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";
import { PlanSelection } from "@/components/dashboard/plan-selection";
import { EngravedMonogram } from "@/components/shared/engraved";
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
    return <span className="text-base text-gold-deep">&#10003;</span>;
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
      <section className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
          <EngravedMonogram className="watermark -right-[4%] top-1/2 hidden h-[150%] w-auto -translate-y-1/2 md:block" />
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-40 pt-20 sm:px-10 sm:pb-44 sm:pt-28 lg:pt-32">
          <p className="eyebrow !text-gold-bright">Plans</p>
          <span className="gold-rule rule-draw mt-5" aria-hidden="true" />
          <h1 className="mt-9 text-[clamp(3.25rem,8vw,6.5rem)] leading-[0.95] tracking-[-0.02em] text-cream">Pricing</h1>
          <p className="mt-8 max-w-lg text-base leading-7 text-cream/80 sm:text-lg sm:leading-8">
            Simple, transparent pricing for agents, teams, and brokerages. Start free for 14 days.
          </p>
        </div>
      </section>

      {/* Plan Selection: the cards rise onto the forest; the switch above them sits on a paper strip so it stays readable. */}
      <section className="relative mx-auto -mt-28 max-w-5xl px-6 pb-24 sm:px-8 sm:pb-32">
        <div className="rounded-2xl bg-background p-4 shadow-soft ring-1 ring-border sm:p-6">
          {/* For screen readers: the plan names below are h3s, so the page's outline needs this step between. */}
          <h2 className="sr-only">Choose a plan</h2>
          <PlanSelection onSelect={handlePlanSelect} />
        </div>
      </section>

      {/* Feature Comparison Table */}
      <section className="border-t border-border bg-card px-6 py-24 sm:px-10 sm:py-32">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,8fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="eyebrow">Compare</p>
            <span className="gold-rule mt-4" aria-hidden="true" />
            <h2 className="mt-8 font-display text-[clamp(2.25rem,4vw,3.25rem)] font-normal leading-[1.04] tracking-[-0.015em] text-foreground">
              Full Feature Comparison
            </h2>
          </div>

          <div className="overflow-x-auto rounded-xl bg-background ring-1 ring-border">
            <Table className="w-full text-sm">
              <TableHeader>
                <TableRow className="border-b border-foreground/15 hover:bg-transparent">
                  <TableHead className="px-5 py-4 text-left text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Feature</TableHead>
                  <TableHead className="px-5 py-4 text-center font-display text-base font-normal normal-case tracking-normal text-foreground">{SUBSCRIPTION_TIERS.solo.name}</TableHead>
                  <TableHead className="px-5 py-4 text-center font-display text-base font-normal normal-case tracking-normal text-foreground">{SUBSCRIPTION_TIERS.team.name}</TableHead>
                  <TableHead className="px-5 py-4 text-center font-display text-base font-normal normal-case tracking-normal text-foreground">{SUBSCRIPTION_TIERS.brokerage.name}</TableHead>
                </TableRow>
              </TableHeader>
              {/* One body per group: a table may hold several, but never one inside another. */}
              {COMPARISON_FEATURES.map((group) => (
                  <TableBody key={group.category}>
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={4}
                        className="px-5 pb-2.5 pt-8 text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-gold-deep"
                      >
                        {group.category}
                      </TableCell>
                    </TableRow>
                    {group.features.map((feat) => (
                      <TableRow key={feat.name} className="border-b border-border">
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
            </Table>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-border px-6 py-24 sm:px-10 sm:py-32">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-24">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="eyebrow">Questions</p>
            <span className="gold-rule mt-4" aria-hidden="true" />
            <h2 className="mt-8 font-display text-[clamp(2.25rem,4vw,3.25rem)] font-normal leading-[1.04] tracking-[-0.015em] text-foreground">
              Pricing FAQ
            </h2>
          </div>
          <div className="border-t border-foreground/15">
            {FAQ_ITEMS.map((faq) => (
              <div key={faq.question} className="border-b border-border py-8 sm:py-9">
                <h3 className="font-display text-2xl font-normal leading-8 text-foreground">{faq.question}</h3>
                <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">{faq.answer}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="surface-forest relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <div className="engraved" />
        </div>
        <div className="gold-hairline absolute inset-x-0 top-0" aria-hidden="true" />
        <div className="mx-auto max-w-3xl px-6 py-24 text-center sm:px-10 sm:py-32">
          <span className="gold-rule mx-auto" aria-hidden="true" />
          <h2 className="mt-8 font-display text-[clamp(2.25rem,4.4vw,3.5rem)] font-normal leading-[1.06] tracking-[-0.015em] text-cream">
            Ready to Get Started?
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-cream/75 sm:text-lg sm:leading-8">
            Start your 14-day free trial today. No credit card required.
          </p>
          <div className="mt-11">
            <Link
              href="/sign-up"
              className="inline-flex h-12 items-center justify-center rounded-md bg-paper px-7 text-base font-medium text-forest shadow-soft transition-colors hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-bright"
            >
              Start Free Trial
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
