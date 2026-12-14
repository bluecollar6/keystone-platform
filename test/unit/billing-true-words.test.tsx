import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import SentAndBillingPage from "@/app/(dashboard)/dashboard/settings/billing/page";
import { PlanSelection, SEATS_NOT_BILLED } from "@/components/dashboard/plan-selection";
import type * as Readiness from "@/lib/feature-readiness";

/**
 * The plan and payments part of Billing says only what is true: nothing is blocked at a plan's amount, a trial is the
 * plan it is, cancelling happens on Stripe's page, and the buttons that only the owner can use are only the owner's.
 * Every action here is a stand-in: nothing reaches Stripe.
 */

const state = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  act: vi.fn(),
  /** Who the sign-in service says is signed in; undefined while it is still loading. */
  userId: "owner" as string | undefined,
  texting: false,
}));
vi.mock("convex/react", () => ({ useAction: () => state.act }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: state.userId }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => state.answers[getFunctionName(ref)],
}));
vi.mock("@/lib/feature-readiness", async (importOriginal) => {
  const real = await importOriginal<typeof Readiness>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0]) => (key === "contactTexting" ? state.texting : real.featureOn(key)) };
});

/**
 * Exactly what organizations.getCurrent can send (convex/lib/workspaceRow.ts FOR_EVERYONE and FOR_ADMINS, and the two
 * it adds): a stand-in with anything else, such as the Stripe subscription's id, would test a page the server never feeds.
 */
const ROW_FIELDS = new Set([
  "_id", "_creationTime", "name", "ownerId", "tier", "status", "trialEndsAt", "subscriptionCanceledAt", "createdAt",
  "subdomain", "customDomain", "customDomainVerified", "resendDomainVerified", "physicalAddress",
  "logoUrl", "primaryColor", "heroHeadline", "agentBio", "agentLicense", "agentBrokerage",
  "onboardingProgress", "onboardingStep", "onboardingCompletedAt", "stripeCustomerId",
]);

const DAY = 86_400_000;
const USAGE = { tier: "solo", emailsSent: 120, smsSent: 0, emailsLimit: 5000, smsLimit: 500, billingPeriodStart: 1, billingPeriodEnd: 2 };
/** `me`: who is signed in ("owner", someone else, or null while the sign-in service loads); `row`: whether they have a users row. */
const open = (
  org: Record<string, unknown> = {},
  { me = "owner", row = true, usage = {}, sent = {} }: { me?: string | null; row?: boolean; usage?: Partial<typeof USAGE>; sent?: Record<string, unknown> } = {},
) => {
  const workspace = { _id: "o", name: "Reyes Realty", status: "active", tier: "solo", ownerId: "owner", ...org };
  for (const field of Object.keys(workspace)) if (!ROW_FIELDS.has(field)) throw new Error(`The server never sends ${field}`);
  state.userId = me ?? undefined;
  state.answers = {
    "usage:getSent": { emailsSent: 120, smsSent: 0, since: Date.UTC(2026, 11, 1), billingSetUp: true, trialEndsAt: null, neverPaid: false, ...sent },
    "usage:getCurrent": { ...USAGE, ...usage },
    "organizations:getCurrent": workspace,
    "users:getCurrent": row && me ? { clerkUserId: me, role: me === "owner" ? "owner" : "agent" } : null,
  };
  return render(<SentAndBillingPage />);
};
const page = () => document.body.textContent ?? "";
const button = (name: string | RegExp) => screen.queryByRole("button", { name });

beforeEach(() => {
  Object.assign(state, { answers: {}, userId: "owner", texting: false });
  state.act.mockReset().mockResolvedValue({});
});
const OWNERS_BUTTONS = [/change plan/i, /manage payment/i, /cancel plan/i, /receipts/i, /update the card/i];
afterEach(cleanup);

it("a trial says when it ends and that nothing is charged unless a plan is chosen; it never promises another plan's access", () => {
  const last = Date.now() + 5 * DAY;
  open({ status: "trialing" }, { sent: { trialEndsAt: last, neverPaid: true } });
  expect(screen.getByText("Free trial active")).toBeInTheDocument();
  expect(page()).toContain(`Your trial ends on ${new Date(last).toLocaleDateString()}. Nothing is charged unless you choose a plan.`);
  expect(page()).not.toMatch(/Team-tier|full .* access/i);
});

it("at a plan's monthly amount nothing is said to be blocked, and nobody is told to upgrade", () => {
  open({}, { usage: { emailsSent: 5000 } });
  expect(screen.getByText("You have used this plan's monthly amount of emails.")).toBeInTheDocument();
  expect(page()).not.toMatch(/blocked|upgrade/i);
  expect(page()).not.toMatch(/\bSMS\b/);
});

it("the texts' monthly amount is shown only once texting is switched on, and then as texts", () => {
  open();
  expect(screen.queryByText("Texts", { selector: "span" })).toBeNull();
  expect(page()).not.toContain("0 / 500");
  cleanup();
  state.texting = true;
  open();
  expect(screen.getByText("Texts", { selector: "span" })).toBeInTheDocument();
  expect(page()).toContain("0 / 500");
});

it("cancelling says plainly that it is done on Stripe's page, which opens next, and only then opens it", async () => {
  // A paying workspace as the server sends it: active, with a payment account, and never the subscription's id.
  open({ stripeCustomerId: "cus_1" });
  fireEvent.click(button("Cancel plan")!);
  expect(state.act).not.toHaveBeenCalled();
  expect(page()).toContain("You cancel on Stripe's payment page, which opens next: confirm it there.");
  expect(page()).toContain("Your plan stays active until the end of the period you have paid for.");
  expect(page()).not.toMatch(/reactivate/i);
  expect(button("Confirm Cancellation")).toBeNull();
  fireEvent.click(button("Open the payment page to cancel")!);
  expect(state.act).toHaveBeenCalledTimes(1);
  fireEvent.click(button("Keep my plan")!);
});

it("an admin who is not the owner (sent the payment account) sees the plan, none of the owner's buttons, and who can change it", () => {
  open({ stripeCustomerId: "cus_1" }, { me: "someone" });
  expect(screen.getByText("Current plan")).toBeInTheDocument();
  for (const name of OWNERS_BUTTONS) expect(button(name)).toBeNull();
  expect(screen.getByText("Only the workspace's owner can change the plan or the payment details.")).toBeInTheDocument();
});

it("while the sign-in service has not said who they are, no owner's button is offered, and nobody is told they are not the owner", () => {
  open({ stripeCustomerId: "cus_1" }, { me: null });
  for (const name of OWNERS_BUTTONS) expect(button(name)).toBeNull();
  expect(page()).not.toContain("Only the workspace's owner");
});

it("the owner is the owner even without a record of their own in the workspace's people", () => {
  open({ stripeCustomerId: "cus_1" }, { row: false });
  expect(button("Change plan")).toBeInTheDocument();
  expect(button("Cancel plan")).toBeInTheDocument();
  expect(page()).not.toContain("Only the workspace's owner");
});

it("a paying owner's plan is marked as theirs, cannot be chosen again, and changing plan is said to finish on Stripe's page", () => {
  open({ tier: "team", stripeCustomerId: "cus_1" });
  fireEvent.click(button("Change plan")!);
  expect(button("Your current plan")).toBeDisabled();
  expect(button("Choose Team")).toBeNull();
  expect(page()).toContain("To change plan, you finish on Stripe's payment page.");
});

it("a failed payment after paying: the owner can update the card and still cancel; a member is told to ask the owner", () => {
  open({ status: "past_due", stripeCustomerId: "cus_1" });
  expect(screen.getByText("Payment failed")).toBeInTheDocument();
  expect(page()).toContain("Stripe could not take the last payment. Update the card on the payment page.");
  expect(page()).not.toMatch(/service interruption/i);
  expect(button("Update the card")).toBeInTheDocument();
  expect(button("Cancel plan")).toBeInTheDocument();
  cleanup();
  open({ status: "past_due" }, { me: "someone" });
  expect(page()).toContain("Ask the workspace's owner to update the card.");
  expect(button("Update the card")).toBeNull();
});

it("an ended trial is not said to stop anything, names the button to press, and is not a plan they pay for", () => {
  open({ status: "past_due" }, { sent: { trialEndsAt: Date.now() - DAY, neverPaid: true } });
  expect(screen.getByText("Your free trial has ended")).toBeInTheDocument();
  expect(page()).toContain("No payment was taken. To subscribe, press Change plan.");
  expect(page()).not.toMatch(/carry on|choose a plan/i);
  expect(button("Cancel plan")).toBeNull();
  fireEvent.click(button("Change plan")!);
  expect(button("Choose Solo")).toBeEnabled();
  expect(page()).not.toContain("you finish on Stripe's payment page");
});

it("headings and buttons are in sentence case", () => {
  open({ stripeCustomerId: "cus_1", subscriptionCanceledAt: 5 });
  for (const text of ["Current plan", "Usage this period", "Cancellation scheduled"]) expect(screen.getByText(text)).toBeInTheDocument();
  expect(button("Change plan")).toBeInTheDocument();
  expect(button("Manage payment")).toBeInTheDocument();
  expect(page()).not.toMatch(/Current Plan|Change Plan|Manage Payment|Usage This Period|Cancellation Scheduled|Free Trial Active/);
});

it("on a trial every plan can be chosen, Solo too: a plan is only theirs once they pay for it", () => {
  open({ status: "trialing", tier: "solo" }, { sent: { trialEndsAt: Date.now() + DAY, neverPaid: true } });
  fireEvent.click(button("Change plan")!);
  expect(button("Choose Solo")).toBeEnabled();
  expect(button("Your current plan")).toBeNull();
});

describe("the plan cards", () => {
  it("as Billing shows them: only what is built, the names, the true seat line, and yearly for Solo only", () => {
    const onSelect = vi.fn();
    render(<PlanSelection features="built" onSelect={onSelect} />);
    for (const name of ["Solo", "Team", "Brokerage"]) expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(page()).not.toMatch(/Solo Agent|Most Popular|IDX|SMS|Custom domain|Lead routing|Shared pipelines|reporting|API|White-label|Priority support|website/i);
    expect(screen.getAllByText(SEATS_NOT_BILLED)).toHaveLength(2);
    expect(page()).not.toMatch(/\/seat/);
    expect(screen.getByText("(Solo only: 2 months free)")).toBeInTheDocument();
    // One word for it: yearly, as on the button and the price.
    expect(screen.getByText(/^Yearly/)).toBeInTheDocument();
    expect(page()).not.toMatch(/annual/i);
    // One kind of button each: no plan is pushed as the main one.
    fireEvent.click(button("Choose Team")!);
    expect(onSelect).toHaveBeenLastCalledWith("team", false);
    fireEvent.click(button("Yearly prices")!);
    expect(button("Yearly prices")).toHaveAttribute("aria-pressed", "true");
    expect(page()).toContain("$490/yr");
    expect(screen.getAllByText("Monthly only")).toHaveLength(2);
    fireEvent.click(button("Choose Solo, yearly")!);
    expect(onSelect).toHaveBeenLastCalledWith("solo", true);
    fireEvent.click(button("Choose Brokerage")!);
    expect(onSelect).toHaveBeenLastCalledWith("brokerage", false);
  });

  it("as Billing shows them: the plan being paid for says so and cannot be chosen again", () => {
    render(<PlanSelection features="built" currentTier="team" onSelect={vi.fn()} />);
    expect(button("Your current plan")).toBeDisabled();
    expect(screen.getByText("Your plan")).toBeInTheDocument();
  });

  it("as the public pricing page and the old onboarding show them (no `features`): exactly as before", () => {
    render(<PlanSelection onSelect={vi.fn()} />);
    expect(page()).toContain("Solo Agent");
    expect(page()).toContain("Most Popular");
    expect(page()).toContain("Client portal with IDX search");
    expect(page()).toContain("+ $29/seat/mo");
    expect(page()).toContain("(2 months free)");
    expect(page()).toContain("Annual");
    expect(page()).not.toContain(SEATS_NOT_BILLED);
    expect(screen.getAllByRole("button", { name: "Select Plan" })).toHaveLength(3);
    // The switch is as it was: no name of its own, nothing pressed.
    const toggle = screen.getAllByRole("button").find((one) => !one.textContent);
    expect(toggle).not.toHaveAttribute("aria-label");
    expect(toggle).not.toHaveAttribute("aria-pressed");
    fireEvent.click(toggle!);
    expect(page()).toContain("$41");
    expect(page()).not.toContain("Monthly only");
  });
});
