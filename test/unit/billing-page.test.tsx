import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import SentAndBillingPage from "@/app/(dashboard)/dashboard/settings/billing/page";
import { standingWords } from "@/lib/trial-words";

const state = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, act: vi.fn() }));
vi.mock("convex/react", () => ({ useAction: () => state.act }));
// The payments part asks the sign-in service who is signed in (only the owner gets its buttons): nobody, here.
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: undefined }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => state.answers[getFunctionName(ref)],
}));

const DAY = 86_400_000;
const SENT = { emailsSent: 1234, smsSent: 0, since: Date.UTC(2026, 11, 1), billingSetUp: false, trialEndsAt: null as number | null, neverPaid: true };
const ORG = { status: "trialing", tier: "solo", trialEndsAt: Date.now() - DAY };
const open = (sent: Partial<typeof SENT> = {}, org: Record<string, unknown> = {}) => {
  state.answers = {
    "usage:getSent": { ...SENT, ...sent },
    "usage:getCurrent": { tier: "solo", emailsSent: 1234, smsSent: 0, emailsLimit: 5000, smsLimit: 500, billingPeriodStart: 1, billingPeriodEnd: 2 },
    "organizations:getCurrent": { ...ORG, ...org },
  };
  return render(<SentAndBillingPage />);
};
const page = () => document.body.textContent ?? "";

beforeEach(() => { state.answers = {}; state.act.mockReset(); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("the settings page about what was sent", () => {
  it.each(["trialing", "past_due", "active"])("with no payment account on the server: the counts, and no plan, price, limit or button (%s)", (status) => {
    vi.stubEnv("NEXT_PUBLIC_STRIPE_BYPASS_MODE", "true"); // a browser setting changes nothing
    open({}, { status, stripeCustomerId: "cus_1", subscriptionCanceledAt: 5 });
    expect(screen.getByText("You are not being charged. There is no plan to choose yet.")).toBeInTheDocument();
    expect(screen.getByText("Emails").nextSibling).toHaveTextContent("1,234");
    expect(screen.getByText("Texts").nextSibling).toHaveTextContent("0");
    expect(screen.getByText(/since December 1\./)).toBeInTheDocument();
    expect(page()).not.toMatch(/\$|%|limit|upgrade|payment|trial|subscri|5,000/i);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("shows nothing until the server has answered", () => {
    render(<SentAndBillingPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(page()).not.toMatch(/charged|plan/i);
  });

  it("once the server can take payments: a trial that ran out is never a failed payment, nor still to come", () => {
    for (const status of ["past_due", "trialing"]) {
      open({ billingSetUp: true, trialEndsAt: Date.now() - DAY }, { status });
      expect(screen.getByText("Your free trial has ended")).toBeInTheDocument();
      expect(screen.getByText("Trial ended, not charged")).toBeInTheDocument();
      expect(page()).not.toMatch(/payment failed|not being charged|trial active|trial ends on/i);
      cleanup();
    }
  });

  it("once it can: a payment that did fail says so, and a trial still running gives its last day", () => {
    open({ billingSetUp: true, trialEndsAt: Date.now() - DAY, neverPaid: false }, { status: "past_due", stripeCustomerId: "cus_1" });
    expect(screen.getByText("Payment failed")).toBeInTheDocument();
    cleanup();
    const last = Date.now() + DAY;
    open({ billingSetUp: true, trialEndsAt: last });
    expect(page()).toContain(`Your trial ends on ${new Date(last).toLocaleDateString()}`);
  });

  it("past due with nothing ever paid is an ended trial, also where this computer's clock is behind", () => {
    open({ billingSetUp: true, trialEndsAt: Date.now() + DAY, neverPaid: true }, { status: "past_due" });
    expect(screen.getByText("Your free trial has ended")).toBeInTheDocument();
    expect(page()).not.toMatch(/payment failed|trial ends on/i);
  });

  it("the trial's end passing while the page is open: its date is no longer given as one to come", () => {
    vi.useFakeTimers();
    try {
      open({ billingSetUp: true, trialEndsAt: Date.now() + 30_000 });
      expect(page()).toContain("Your trial ends on");
      act(() => void vi.advanceTimersByTime(60_000));
      expect(page()).not.toContain("Your trial ends on");
      expect(screen.getByText("Your free trial has ended")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("how the platform's own lists word a trial", () => {
  it("a past date is never one to come", () => {
    const past = Date.now() - DAY;
    const coming = Date.now() + DAY;
    expect(standingWords({ status: "trialing", trialEndsAt: past })).toBe(`trial ended ${new Date(past).toLocaleDateString()}, not charged`);
    expect(standingWords({ status: "trialing", trialEndsAt: coming })).toBe(`trial until ${new Date(coming).toLocaleDateString()}`);
    expect(standingWords({ status: "past_due", trialEndsAt: past })).toBe("past due");
    expect(standingWords({ status: "trialing" })).toBe("trialing");
  });
});
