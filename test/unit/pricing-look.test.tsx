import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import PricingPage from "@/app/(marketing)/pricing/page";

beforeEach(() => void render(<PricingPage />));
afterEach(cleanup);
const words = () => (document.body.textContent ?? "").replace(/\s+/g, " ").trim();

/* The redesign may change how Pricing looks, never what it says or where it leads. */
describe("the Pricing page's look", () => {
  it("says exactly what it said before, word for word", () => {
    expect(words()).toMatchInlineSnapshot(`"PlansPricingSimple, transparent pricing for agents, teams, and brokerages. Start free for 14 days.Choose a planMonthlyAnnual (2 months free)Solo Agent$49/mo✓CRM with unlimited contacts✓Branded subdomain website✓Client portal with IDX search✓Email & SMS (500 SMS / 5K emails)✓Drip campaigns✓Transaction managementSelect PlanMost PopularTeam$99/mo+ $29/seat/mo✓Everything in Solo, plus:✓Custom domain included✓Team member management✓Lead routing✓Shared pipelines✓1,500 SMS / 15K emails per monthSelect PlanBrokerage$249/mo+ $19/seat/mo✓Everything in Team, plus:✓Brokerage-wide reporting✓API access✓White-label branding✓5,000 SMS / 50K emails per month✓Priority supportSelect PlanCompareFull Feature ComparisonFeatureSolo AgentTeamBrokerageCoreUnlimited contacts✓✓✓Contact behavioral scoring✓✓✓Communication timeline✓✓✓CSV contact import✓✓✓Website & PortalBranded subdomain website✓✓✓Custom domain$10/mo add-on✓✓Client portal with IDX search✓✓✓Blog✓✓✓CommunicationEmail campaigns✓✓✓SMS messaging✓✓✓Drip campaigns✓✓✓SMS per month5001,5005,000Emails per month5,00015,00050,000TransactionsTransaction management✓✓✓Document storage✓✓✓Checklists & deadlines✓✓✓Team & BrokerageTeam member management—✓✓Lead routing—✓✓Shared pipelines—✓✓Brokerage-wide reporting——✓API access——✓White-label branding——✓Priority support——✓QuestionsPricing FAQCan I switch plans later?Yes. Upgrade or downgrade at any time from your billing settings. Changes take effect on your next billing cycle. When upgrading, you get immediate access to new features.What happens after the free trial?After 14 days, you'll be prompted to enter payment information to continue. If you don't subscribe, your account will be paused (not deleted) and your data preserved for 30 days.Are there any setup fees?No. There are no setup fees, no contracts, and no hidden charges. You pay the listed price plus any optional add-ons.How does per-seat pricing work?For Team and Brokerage plans, the base price covers the account owner. Each additional team member is billed at the per-seat rate shown. You can add or remove seats at any time.Do you offer annual discounts?Yes! The Solo plan offers an annual option that saves you 2 months (pay for 10, get 12). Team and Brokerage annual pricing is coming soon.Ready to Get Started?Start your 14-day free trial today. No credit card required.Start Free Trial"`);
  });

  it("keeps its headings in order, its one link, and its comparison table", () => {
    expect(screen.getAllByRole("heading").map((one) => `${one.tagName} ${one.textContent}`)).toEqual([
      "H1 Pricing",
      "H2 Choose a plan",
      "H3 Solo Agent",
      "H3 Team",
      "H3 Brokerage",
      "H2 Full Feature Comparison",
      "H2 Pricing FAQ",
      "H3 Can I switch plans later?",
      "H3 What happens after the free trial?",
      "H3 Are there any setup fees?",
      "H3 How does per-seat pricing work?",
      "H3 Do you offer annual discounts?",
      "H2 Ready to Get Started?",
    ]);
    expect(screen.getAllByRole("link").map((one) => [one.textContent, one.getAttribute("href")])).toEqual([["Start Free Trial", "/sign-up"]]);
    expect(screen.getAllByRole("columnheader").map((one) => one.textContent)).toEqual(["Feature", "Solo Agent", "Team", "Brokerage"]);
  });

  it("wears the engraved look, kept away from screen readers", () => {
    const ornament = [...document.body.querySelectorAll(".engraved, .watermark")];
    expect(ornament.length).toBeGreaterThan(0);
    for (const one of ornament) expect(one.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(document.body.querySelector("img")).toBeNull();
  });
});
