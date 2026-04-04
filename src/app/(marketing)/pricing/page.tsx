"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SUBSCRIPTION_TIERS } from "@/lib/constants";
import { PlanSelection } from "@/components/dashboard/plan-selection";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Card } from "@/components/ui/card";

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
    return <span className="text-green-600 font-medium">&#10003;</span>;
  }
  if (value === false) {
    return <span className="text-muted-foreground">&mdash;</span>;
  }
  return <span className="text-sm">{value}</span>;
}

export default function PricingPage() {
  const router = useRouter();
  const handlePlanSelect = (_tier: string, _isAnnual: boolean) => {
    // TODO: Redirect to Stripe Checkout or onboarding
    router.push("/dashboard/onboarding");
  };

  return (
    <div>
      {/* Header */}
      <section className="mx-auto max-w-4xl px-6 py-16 text-center">
        <h1 className="text-4xl font-bold">Pricing</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Simple, transparent pricing for agents, teams, and brokerages. Start free for 14 days.
        </p>
      </section>

      {/* Plan Selection */}
      <section className="mx-auto max-w-5xl px-6 pb-16">
        <PlanSelection onSelect={handlePlanSelect} />
      </section>

      {/* Feature Comparison Table */}
      <section className="border-t bg-muted/30 py-16">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-center text-2xl font-bold">Full Feature Comparison</h2>

          <div className="mt-8 overflow-x-auto">
            <Table className="w-full text-sm">
              <TableHeader>
                <TableRow className="border-b">
                  <TableHead className="px-4 py-3 text-left">Feature</TableHead>
                  <TableHead className="px-4 py-3 text-center">{SUBSCRIPTION_TIERS.solo.name}</TableHead>
                  <TableHead className="px-4 py-3 text-center">{SUBSCRIPTION_TIERS.team.name}</TableHead>
                  <TableHead className="px-4 py-3 text-center">{SUBSCRIPTION_TIERS.brokerage.name}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {COMPARISON_FEATURES.map((group) => (
                  <TableBody key={group.category}>
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                      >
                        {group.category}
                      </TableCell>
                    </TableRow>
                    {group.features.map((feat) => (
                      <TableRow key={feat.name} className="border-b">
                        <TableCell className="px-4 py-2.5">{feat.name}</TableCell>
                        <TableCell className="px-4 py-2.5 text-center">
                          <CellValue value={feat.solo} />
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-center">
                          <CellValue value={feat.team} />
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-center">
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
      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className="text-center text-2xl font-bold">Pricing FAQ</h2>
        <div className="mt-8 space-y-6">
          {FAQ_ITEMS.map((faq) => (
            <Card key={faq.question} className="p-6">
              <h3 className="font-semibold">{faq.question}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{faq.answer}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="border-t bg-primary py-12 text-primary-foreground">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-2xl font-bold">Ready to Get Started?</h2>
          <p className="mt-2 text-primary-foreground/80">
            Start your 14-day free trial today. No credit card required.
          </p>
          <div className="mt-6">
            <Link href="/dashboard/onboarding" className={buttonVariants({ size: "lg", variant: "secondary" })}>
              Start Free Trial
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
