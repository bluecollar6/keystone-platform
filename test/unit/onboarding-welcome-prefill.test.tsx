import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import OnboardingPage from "@/app/(dashboard)/dashboard/onboarding/page";

/**
 * The welcome question, asked late or on time, starts from what is already known about the person: what their own
 * record holds (a late answer must never wipe it), else what sign-up asked. The phone, hidden in the one-question
 * version, still reaches their record when they answer.
 */

type Clerk = { fullName: string | null; primaryPhoneNumber: { phoneNumber: string } | null };
const state = vi.hoisted(() => ({
  org: undefined as unknown,
  me: undefined as unknown,
  clerk: { fullName: null, primaryPhoneNumber: null } as Clerk,
  calls: [] as Array<[string, unknown]>,
  push: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ isLoaded: true, isSignedIn: true, user: state.clerk }),
  useOrganization: () => ({ organization: { name: "Reyes Realty" }, isLoaded: true }),
  useOrganizationList: () => ({ isLoaded: true }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push, replace: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: (ref: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref as never);
    if (name === "organizations:getCurrentOrNull") return state.org;
    if (name === "users:getCurrent") return state.me;
    return undefined;
  },
  useMutation: (ref: unknown) => async (args: unknown) => {
    state.calls.push([getFunctionName(ref as never), args]);
    return null;
  },
}));

beforeEach(() => {
  Object.assign(state, { org: undefined, me: undefined, clerk: { fullName: null, primaryPhoneNumber: null }, calls: [] });
  state.push.mockReset();
});
afterEach(cleanup);

/** A workspace whose row exists and whose owner has not answered yet. */
const owes = { _id: "o", name: "Reyes Realty", ownerId: "user_me", subdomain: "reyes" };
const nameBox = () => screen.getByLabelText("Your name") as HTMLInputElement;
const answer = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Open my workspace" }));
  });
};
const saved = () => state.calls.find(([name]) => name === "organizations:saveOnboardingProfile")?.[1];

it("someone who slipped through is asked with their own record's name and phone, and answering keeps them, then goes to Today", async () => {
  Object.assign(state, {
    org: owes,
    me: { name: "Jane Reyes", phone: "+12395550101", licenseNumber: "SL123", brokerageName: "Gulf Realty" },
    clerk: { fullName: "J. R.", primaryPhoneNumber: { phoneNumber: "+12395550199" } },
  });
  render(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane Reyes");
  await answer();
  expect(saved()).toEqual({ agentName: "Jane Reyes", phone: "+12395550101", licenseNumber: "SL123", brokerage: "Gulf Realty" });
  // Saved, then marked answered, then on to Today: in that order, and once.
  const order = state.calls.map(([name]) => name).filter((name) => name !== "organizations:bootstrapFromIdentity");
  expect(order).toEqual(["organizations:saveOnboardingProfile", "organizations:markOnboardingComplete"]);
  expect(state.push).toHaveBeenCalledTimes(1);
  expect(state.push).toHaveBeenCalledWith("/dashboard");
});

it("what the workspace itself holds (license, brokerage) is kept over their record's", async () => {
  Object.assign(state, {
    org: { ...owes, agentLicense: "BK999", agentBrokerage: "Reyes Group" },
    me: { name: "Jane Reyes", licenseNumber: "SL123", brokerageName: "Gulf Realty" },
  });
  render(<OnboardingPage />);
  await answer();
  expect(saved()).toMatchObject({ licenseNumber: "BK999", brokerage: "Reyes Group" });
});

it("an empty record falls back to what sign-up asked: the name and phone from the sign-in service", async () => {
  Object.assign(state, {
    org: owes,
    me: { name: "", phone: undefined },
    clerk: { fullName: "Jane Reyes", primaryPhoneNumber: { phoneNumber: "+12395550199" } },
  });
  render(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane Reyes");
  await answer();
  expect(saved()).toMatchObject({ agentName: "Jane Reyes", phone: "+12395550199" });
});

it("a record that holds the workspace's name as the person's (an old fault) is not offered as their name", () => {
  Object.assign(state, {
    org: owes,
    me: { name: "Reyes Realty" },
    clerk: { fullName: "Jane Reyes", primaryPhoneNumber: null },
  });
  render(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane Reyes");
});

it("their record is waited for, so the sign-in service's name never gets there first; what they type meanwhile is kept", () => {
  Object.assign(state, { org: owes, me: undefined, clerk: { fullName: "J. R.", primaryPhoneNumber: null } });
  const view = render(<OnboardingPage />);
  expect(nameBox().value).toBe("");
  state.me = { name: "Jane Reyes", phone: "+12395550101" };
  view.rerender(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane Reyes");
  // Typed over: a later answer from the server does not undo it.
  fireEvent.change(nameBox(), { target: { value: "Jane M. Reyes" } });
  state.me = { name: "Someone Else", phone: "+12395550101" };
  view.rerender(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane M. Reyes");
});

it("the answer cannot go before their record has arrived: a press or Enter meanwhile saves nothing and marks nothing", async () => {
  Object.assign(state, { org: owes, me: undefined, clerk: { fullName: null, primaryPhoneNumber: { phoneNumber: "+12395550199" } } });
  const view = render(<OnboardingPage />);
  fireEvent.change(nameBox(), { target: { value: "Jane Reyes" } });
  const waiting = screen.getByRole("button", { name: "Getting your details…" });
  expect(waiting).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Open my workspace" })).toBeNull();
  // Enter in the box submits the form: it must not go either.
  await act(async () => {
    fireEvent.submit(nameBox().closest("form")!);
  });
  expect(state.calls.filter(([name]) => name !== "organizations:bootstrapFromIdentity")).toEqual([]);
  expect(state.push).not.toHaveBeenCalled();
  // Their record arrives: what they typed stays, and the answer carries what was saved before.
  state.me = { name: "Someone Else", phone: "+12395550101", licenseNumber: "SL123", brokerageName: "Gulf Realty" };
  view.rerender(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane Reyes");
  await answer();
  expect(saved()).toEqual({ agentName: "Jane Reyes", phone: "+12395550101", licenseNumber: "SL123", brokerage: "Gulf Realty" });
});

it("someone brand new (no workspace row yet) is offered what sign-up asked, as before", async () => {
  Object.assign(state, { org: null, me: undefined, clerk: { fullName: "Jane Reyes", primaryPhoneNumber: { phoneNumber: "+12395550199" } } });
  render(<OnboardingPage />);
  expect(nameBox().value).toBe("Jane Reyes");
  await answer();
  expect(saved()).toMatchObject({ agentName: "Jane Reyes", phone: "+12395550199" });
});

it("an empty name is still refused, and nothing is saved or marked answered", async () => {
  Object.assign(state, { org: owes, me: { name: "" } });
  render(<OnboardingPage />);
  await answer();
  expect(screen.getByRole("alert")).toHaveTextContent("Enter your name to continue.");
  expect(saved()).toBeUndefined();
  expect(state.calls.some(([name]) => name === "organizations:markOnboardingComplete")).toBe(false);
  expect(state.push).not.toHaveBeenCalled();
});
