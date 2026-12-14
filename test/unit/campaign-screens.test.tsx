import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { useInsertionEffect, type ReactNode } from "react";
import CampaignsPage from "@/app/(dashboard)/dashboard/campaigns/page";
import NewCampaignPage from "@/app/(dashboard)/dashboard/campaigns/new/page";
import CampaignPage from "@/app/(dashboard)/dashboard/campaigns/[id]/page";
import { countLine, personWords } from "@/components/dashboard/campaign-people";
import { emailDates, sendMorning } from "@/lib/campaign-dates";
import { campaignDraftOwner, forgetCampaignDrafts, readCampaignDraft } from "@/lib/campaign-drafts";
import { CAMPAIGN_CHANGED_WHILE_SAVING, CANNOT_SEND_LINE, SEND_TIME_LINE, WAS_TEXT_STEP, campaignVersion } from "../../convex/lib/campaignText";

const state = vi.hoisted(() => ({
  campaigns: undefined as unknown,
  campaign: undefined as unknown,
  templates: [] as unknown[],
  problems: [] as string[] | undefined,
  role: "owner",
  failure: null as Error | null,
  /** Held back, a save's answer stays on its way. */
  saving: null as Promise<void> | null,
  /** The sign-in is being checked again: every query reads as still loading. */
  rechecking: false,
  calls: [] as Array<{ name: string; args: unknown }>,
  people: undefined as unknown,
  found: undefined as unknown,
  asked: undefined as unknown,
  template: undefined as unknown,
  removeDone: true,
  org: "o1",
  addResult: { added: 0, refused: [] } as unknown,
  /** Campaigns by their id, where a test has more than the one above. */
  others: {} as Record<string, unknown>,
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: state.toast }));
// One router for good, as the real one is.
vi.mock("next/navigation", () => {
  const router = { push: state.push };
  return { useRouter: () => router };
});
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (state.saving) await state.saving;
      if (state.failure) throw state.failure;
      if (name === "campaigns:create") return "c9";
      if (name === "campaigns:remove") return { done: state.removeDone };
      if (name === "enrollments:enrollMany") return state.addResult;
      return null;
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (state.rechecking) return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { _id: state.org, ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "campaigns:list") return state.campaigns;
    // What is read again is a new copy of the same: nothing may count on getting the same object back.
    const copy = (one: unknown) => (one ? structuredClone(one) : one);
    if (name === "campaigns:get") {
      if (args === "skip") return undefined;
      const { id } = args as { id: string };
      return copy(id in state.others ? state.others[id] : state.campaign);
    }
    // Another workspace has its own templates, and its own reasons nothing can be sent.
    if (name === "campaigns:sendingProblems") return state.org === "o1" ? state.problems : ["no_mailing_address"];
    if (name === "templates:list") {
      return { templates: state.org === "o1" ? state.templates : [{ _id: "tb", name: "Their template", cannotFill: [] }], full: false, usedInComplete: true };
    }
    if (name === "enrollments:people") return copy(state.people);
    if (name === "enrollments:toAdd") {
      state.asked = args;
      return args === "skip" ? undefined : state.found;
    }
    if (name === "tags:list") return { tags: [{ name: "Buyer", count: 37 }, { name: "Investor", count: 0 }], complete: true };
    if (name === "templates:get") return args === "skip" ? undefined : state.template;
    if (name === "templates:previewAgent") return { agentName: "Sam Agent", agentPhone: "", agentEmail: "sam@example.test", companyName: "Sam & Co" };
    return undefined;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.sessionStorage.clear();
  forgetCampaignDrafts();
  Object.assign(state, {
    others: {},
    campaigns: undefined, campaign: undefined, templates: [], problems: [], role: "owner", failure: null, saving: null, rechecking: false, calls: [],
    people: undefined, found: undefined, asked: undefined, template: undefined, removeDone: true, org: "o1", addResult: { added: 0, refused: [] },
  });
});

const templates = [
  { _id: "t1", name: "Welcome", cannotFill: [] },
  { _id: "t2", name: "Market update", cannotFill: ["{{propertyAddress}}"] },
];
const campaign = {
  _id: "c1",
  name: "New buyer welcome",
  isActive: false,
  createdAt: 1,
  steps: [
    { delayDays: 0, templateId: "t1", channel: "email" },
    { delayDays: 3, templateId: "t2", channel: "email" },
  ],
};
const nobody = {
  rows: [], counts: { in: 0, paused: 0, finished: 0, taken_out: 0, unsubscribed: 0 }, waiting: {}, complete: true, more: false,
};
const WRAPPED = (message: string) => new Error(`[CONVEX M(campaigns:x)] Server Error\nUncaught Error: ${message}\n    at handler (../convex/campaigns.ts:1:1)`);
/** Holds back what the server answers a save, until the returned call lets it go. */
const heldBack = () => {
  let go = () => {};
  state.saving = new Promise<void>((resolve) => (go = resolve));
  return async () => {
    state.saving = null;
    await act(async () => go());
  };
};
/** What the wait box of an email after the first says when it is not a whole number of days from 1 to 365. */
const LATER_WAIT = "Type a wait of 1 to 365 days: every email after the first waits at least a day.";
/** Three people in it, part-way through. */
const three = { ...nobody, counts: { ...nobody.counts, in: 2, paused: 1 } };
/** Whether closing or reloading the tab would ask now. */
const closingAsks = () => {
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  return unload.defaultPrevented;
};
// Another workspace opened meanwhile is not this: the page holds still for that.
const GONE =
  "This campaign is not here any more. It may have been deleted somewhere else. What you changed is still here: save this as a new one to keep it. The new one is off and has nobody in it. Anyone you add starts from its first email, even if they had some of these before.";
/** The server's refusal of a save that moves emails while people are in the campaign, as a live one arrives. */
const peopleInIt = (people: number, more = false, extra: { returning?: number; moved?: boolean } = {}) =>
  Object.assign(new ConvexError({ code: "people_in_it", message: "The server's own words.", people, more, ...extra }), { message: "Server Error" });
/** Another workspace opened in another tab, refused as a live server passes it on. */
const OTHER_WORKSPACE_REFUSAL = () =>
  Object.assign(new ConvexError({ code: "other_workspace", message: "Another workspace is open now, so this was not saved. What you wrote is still here." }), {
    message: "Server Error",
  });
const callNames = () => state.calls.map((call) => call.name);
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const params = Promise.resolve({ id: "c1" });
const renderCampaign = async () => {
  let view: ReturnType<typeof render> | undefined;
  await act(async () => {
    view = render(<CampaignPage params={params} />);
  });
  return view!;
};

describe("the campaigns list", () => {
  it("loads, then lists each with On or Off in words, links to its page, and says when emails go out; no tabs", () => {
    const { rerender } = render(<CampaignsPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your campaigns…");
    state.templates = templates;
    state.campaigns = [campaign, { ...campaign, _id: "c2", name: "Past clients", isActive: true, steps: [campaign.steps[0]] }];
    rerender(<CampaignsPage />);
    const cards = within(screen.getByRole("list", { name: "Campaigns" })).getAllByRole("listitem");
    expect(within(cards[0]).getByRole("link", { name: "New buyer welcome" })).toHaveAttribute("href", "/dashboard/campaigns/c1");
    expect(cards[0]).toHaveTextContent("Off2 emails. Off: nobody is emailed");
    expect(cards[1]).toHaveTextContent("On1 email");
    expect(within(cards[0]).getByText(/This template uses \{\{propertyAddress\}\}/)).toBeInTheDocument();
    expect(screen.getByText(SEND_TIME_LINE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(All|Active|Inactive)$/ })).toBeNull();
  });

  it("lists everything that stops emails, the mailing address with a link to it; a campaign that is on says nothing can be sent", () => {
    state.campaigns = [{ ...campaign, isActive: true }];
    state.problems = ["email_not_set_up", "web_address_not_set_up", "no_mailing_address"];
    const { unmount } = render(<CampaignsPage />);
    const notice = screen.getByText(CANNOT_SEND_LINE).parentElement!;
    expect(within(notice).getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      "The email service is not connected. This is ours to do, not yours.",
      "The product's own web address is not set up, so the unsubscribe link in your emails would not work. This is ours to do, not yours.",
      "Add your mailing address in Settings. The law requires it at the bottom of every marketing email. Open Settings",
    ]);
    expect(within(notice).getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/dashboard/settings#mailing-address");
    expect(screen.getByText("On, but nothing can be sent yet")).toBeInTheDocument();
    unmount();
    // Someone who may not change Settings is not sent there.
    state.role = "assistant";
    render(<CampaignsPage />);
    expect(screen.queryByRole("link", { name: "Open Settings" })).toBeNull();
  });

  it("with no campaigns and no templates, says to start with New campaign: its emails are written from inside it", () => {
    state.campaigns = [];
    render(<CampaignsPage />);
    expect(screen.getByText("No campaigns yet")).toBeInTheDocument();
    expect(screen.getByText("Start with New campaign: you write its emails as you go.")).toBeInTheDocument();
    expect(screen.queryByText(/Write a template first/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Write a template" })).toBeNull();
  });

  it("at the most there can be, New campaign is off and says why; someone who may not edit cannot add", () => {
    state.campaigns = Array.from({ length: 200 }, (_, at) => ({ ...campaign, _id: `c${at}` }));
    const { unmount } = render(<CampaignsPage />);
    expect(screen.getByRole("button", { name: "New campaign" })).toHaveAccessibleDescription(
      "You have 200 campaigns, the most there can be. Delete one you no longer use to add another.",
    );
    unmount();
    state.campaigns = [campaign];
    state.role = "assistant";
    render(<CampaignsPage />);
    expect(screen.getByText("Only people who can edit can change campaigns.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New campaign/ })).toBeNull();
  });
});

describe("a new campaign", () => {
  it("with no templates, Add an email is off and says why, with a link to write one; no placeholder text", () => {
    const { container } = render(<NewCampaignPage />);
    expect(screen.getByRole("button", { name: "Add an email" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add an email" })).toHaveAccessibleDescription(
      "Add an email is off until you have a template: Write a template, and it comes back here as email 1.",
    );
    // It comes back to this campaign, which is kept meanwhile.
    expect(screen.getByRole("link", { name: "Write a template" })).toHaveAttribute("href", "/dashboard/templates/new?campaign=new");
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("For example: New buyer welcome. Only you and your team see it.");
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
  });

  it("says what each wait means, shows problems under the boxes only after Make campaign, then makes it", async () => {
    state.templates = templates;
    render(<NewCampaignPage />);
    fireEvent.click(screen.getByRole("button", { name: "Make campaign" }));
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(/Give the campaign a name\.$/);
    expect(screen.getByText("Add at least one email.")).toBeInTheDocument();
    expect(state.calls).toEqual([]);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Welcome  " } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    expect(screen.getByLabelText("Days to wait before email 1")).toHaveAccessibleDescription("At the first morning's send after they are added");
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription("3 days after the email before it, in the morning");
    // Nothing is chosen for them, not even the newest.
    expect(screen.getByLabelText("Template for email 1")).toHaveDisplayValue("Choose a template");
    expect(screen.getByLabelText("Template for email 1")).toHaveAccessibleDescription("Choose a template for this email.");
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    fireEvent.change(screen.getByLabelText("Template for email 2"), { target: { value: "t2" } });
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Make campaign" }));
    // Said once, at the box, as what to do.
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription(LATER_WAIT);
    expect(state.calls).toEqual([]);
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "1" } });
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription("1 day after the email before it, in the morning");
    fireEvent.click(screen.getByRole("button", { name: "Make campaign" }));
    await waitFor(() =>
      expect(state.calls).toEqual([
        {
          name: "campaigns:create",
          args: {
            name: "  Welcome  ",
            steps: [
              { delayDays: 0, templateId: "t1", channel: "email" },
              { delayDays: 1, templateId: "t2", channel: "email" },
            ],
            // The workspace it was written in, which the server checks is still the one open.
            workspace: "o1",
          },
        },
      ]),
    );
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9?made=1"));
    expect(state.toast.success).toHaveBeenCalledWith("Campaign made. Next: add people, then turn it on.");
    // Made, and its page is still loading: that is said, and another press makes no second one.
    const button = screen.getByRole("button", { name: "Making…" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Making your campaign. It opens by itself; this can take a moment.")).toBeInTheDocument();
    await act(async () => void fireEvent.submit(button.closest("form")!));
    expect(state.calls).toHaveLength(1);
    await waitFor(() => expect(readCampaignDraft(campaignDraftOwner("member", "o1"))).toBeNull());
  });

  it("changes made while it is being made are saved onto the same campaign, and New campaign does not open filled in afterwards", async () => {
    const mine = campaignDraftOwner("member", "o1");
    state.templates = templates;
    const view = render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Welcome " } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    const answer = heldBack();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make campaign" })));
    // Nothing that empties the form while it is on its way.
    expect(screen.queryByRole("button", { name: "Start over" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "4" } });
    await answer();
    expect(state.push).not.toHaveBeenCalled();
    expect(state.toast.success).toHaveBeenCalledWith("Campaign made. What you changed since is not saved yet.");
    // It is a campaign now, not one to make: nothing is left to fill in New campaign with.
    expect(readCampaignDraft(mine)).toBeNull();
    // Until the one it made has come back, another press would make a second.
    expect(screen.getByRole("button", { name: "Making…" })).toBeDisabled();
    const made = { ...campaign, _id: "c9", name: "Welcome", steps: [campaign.steps[0]] };
    state.campaign = made;
    await act(async () => view.rerender(<NewCampaignPage />));
    expect(screen.getByLabelText("Days to wait before email 1")).toHaveValue("4");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Start over" })).toBeNull();
    expect(readCampaignDraft(mine)).toBeNull();
    // No longer kept in the tab, so leaving asks.
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save campaign" })));
    expect(state.calls.map((call) => call.name)).toEqual(["campaigns:create", "campaigns:update"]);
    expect(state.calls[1].args).toEqual({
      id: "c9", name: "Welcome", steps: [{ delayDays: 4, templateId: "t1", channel: "email" }], basedOn: campaignVersion(made as never),
    });
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9?made=1");
    expect(readCampaignDraft(mine)).toBeNull();
  });

  it("with something changed while it was being made, New campaign opens empty the next time", async () => {
    state.templates = templates;
    const view = render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    const answer = heldBack();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make campaign" })));
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "4" } });
    await answer();
    view.unmount();
    render(<NewCampaignPage />);
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByText("No emails yet.")).toBeInTheDocument();
  });

  it("left before the server answered, and made all the same: nothing is left to fill in New campaign with", async () => {
    const mine = campaignDraftOwner("member", "o1");
    state.templates = templates;
    const view = render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    const answer = heldBack();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make campaign" })));
    view.unmount();
    // Not known yet whether it was made, so it is still kept.
    expect(readCampaignDraft(mine)).toMatchObject({ name: "Welcome" });
    await answer();
    expect(readCampaignDraft(mine)).toBeNull();
  });

  const MAKING = "Making your campaign. It opens by itself; this can take a moment.";
  /** A new campaign with one email, filled in and ready to make. */
  const filledIn = () => {
    state.templates = templates;
    const view = render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    return { view, again: () => act(async () => view.rerender(<NewCampaignPage />)) };
  };
  const made = { ...campaign, _id: "c9", name: "Welcome", steps: [campaign.steps[0]] };

  it("left while it is being made: that is asked first, and coming back waits for the same one instead of making a second", async () => {
    const { view } = filledIn();
    expect(closingAsks()).toBe(false);
    const answer = heldBack();
    await click("Make campaign");
    expect(closingAsks()).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Back to campaigns" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Your campaign is still being made. If you leave now, look for it in your campaigns before you make it again.",
    );
    view.unmount();

    render(<NewCampaignPage />);
    expect(screen.getByLabelText("Name")).toHaveValue("Welcome");
    expect(screen.getByRole("button", { name: "Making…" })).toBeDisabled();
    expect(screen.getByText(MAKING)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start over" })).toBeNull();
    await act(async () => void fireEvent.submit(screen.getByLabelText("Name").closest("form")!));
    expect(callNames()).toEqual(["campaigns:create"]);
    await answer();
    expect(callNames()).toEqual(["campaigns:create"]);
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9?made=1");
    expect(readCampaignDraft(campaignDraftOwner("member", "o1"))).toBeNull();
  });

  it("left with something changed since it was sent: back here it is still changed, and is saved onto the one it made", async () => {
    const { view } = filledIn();
    const answer = heldBack();
    await click("Make campaign");
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "4" } });
    view.unmount();
    const back = render(<NewCampaignPage />);
    await answer();
    state.campaign = made;
    await act(async () => back.rerender(<NewCampaignPage />));
    expect(state.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Days to wait before email 1")).toHaveValue("4");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    await click("Save campaign");
    expect(callNames()).toEqual(["campaigns:create", "campaigns:update"]);
    expect(state.calls[1].args).toMatchObject({ id: "c9", steps: [{ delayDays: 4, templateId: "t1", channel: "email" }] });
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9?made=1");
  });

  it("left while it is being made, and it could not be made: the form that came back says why and can be tried again", async () => {
    const { view } = filledIn();
    const answer = heldBack();
    await click("Make campaign");
    view.unmount();
    render(<NewCampaignPage />);
    state.failure = WRAPPED("This workspace is read only.");
    await answer();
    expect(screen.getByRole("alert")).toHaveTextContent("This workspace is read only.");
    // Said once: in the form, not in a toast too.
    expect(state.toast.error).not.toHaveBeenCalled();
    expect(readCampaignDraft(campaignDraftOwner("member", "o1"))).toEqual({ name: "Welcome", rows: [{ templateId: "t1", delay: "0" }] });
    state.failure = null;
    await click("Make campaign");
    expect(callNames()).toEqual(["campaigns:create", "campaigns:create"]);
    expect(state.push).toHaveBeenCalledTimes(1);
  });

  it.each([["", false], [", also after coming back to it and leaving again", true]])(
    "left, and refused after that%s: a toast says it was not made and where what was typed is",
    async (_how, again) => {
      const { view } = filledIn();
      const answer = heldBack();
      await click("Make campaign");
      view.unmount();
      if (again) render(<NewCampaignPage />).unmount();
      state.failure = WRAPPED("This workspace is read only.");
      await answer();
      expect(state.toast.error).toHaveBeenCalledTimes(1);
      expect(state.toast.error).toHaveBeenCalledWith(
        '"Welcome" was not made. This workspace is read only. What you typed is kept in New campaign, in this tab.',
      );
      expect(readCampaignDraft(campaignDraftOwner("member", "o1"))).toEqual({ name: "Welcome", rows: [{ templateId: "t1", delay: "0" }] });
    },
  );

  it("refused with its form on the screen: said there, not in a toast", async () => {
    filledIn();
    state.failure = WRAPPED("This workspace is read only.");
    await click("Make campaign");
    expect(screen.getByRole("alert")).toHaveTextContent("This workspace is read only.");
    expect(state.toast.error).not.toHaveBeenCalled();
  });

  it.each([["made", null], ["refused", WRAPPED("No.")]])("signed out while it is being made: an answer after that (%s) puts nothing back in the tab", async (_how, failure) => {
    const { view } = filledIn();
    const answer = heldBack();
    await click("Make campaign");
    view.unmount();
    forgetCampaignDrafts();
    state.failure = failure;
    await answer();
    expect(window.sessionStorage).toHaveLength(0);
    expect(state.toast.error).not.toHaveBeenCalled();
    state.failure = null;
    render(<NewCampaignPage />);
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Making…" })).toBeNull();
  });

  it("reloaded while it was being made: nobody knows whether it was, so it says to look first", async () => {
    const mine = campaignDraftOwner("member", "o1");
    const line = /This campaign may have been made already: the page was closed while it was being made\./;
    const { view } = filledIn();
    heldBack();
    await click("Make campaign");
    const kept = window.sessionStorage.getItem(`realplatform.campaignDraft.v1:${mine}`)!;
    view.unmount();
    // A reload: what is in the tab stays, and nothing else.
    forgetCampaignDrafts();
    window.sessionStorage.setItem(`realplatform.campaignDraft.v1:${mine}`, kept);
    state.saving = null;
    const once = render(<NewCampaignPage />);
    expect(screen.getByText(line)).toHaveAttribute("role", "status");
    expect(within(screen.getByText(line)).getByRole("link", { name: "Look in your campaigns" })).toHaveAttribute("href", "/dashboard/campaigns");
    expect(screen.getByRole("button", { name: "Make campaign" })).toBeEnabled();
    // Still said after another reload, until it is made or started over.
    once.unmount();
    render(<NewCampaignPage />);
    expect(screen.getByText(line)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.queryByText(line)).toBeNull();
  });

  it("changed and put back while it is being made: it counts as nothing changed, and its page opens", async () => {
    filledIn();
    const answer = heldBack();
    await click("Make campaign");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome!" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome" } });
    await answer();
    expect(state.toast.success).toHaveBeenCalledWith("Campaign made. Next: add people, then turn it on.");
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9?made=1");
  });

  it("a wait typed as 03 is the 3 that was saved: nobody is told it was saved somewhere else", async () => {
    const { again } = filledIn();
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "03" } });
    const answer = heldBack();
    await click("Make campaign");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome 2" } });
    await answer();
    state.campaign = { ...made, steps: [{ ...campaign.steps[0], delayDays: 3 }] };
    await again();
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
    expect(screen.getByLabelText("Days to wait before email 1")).toHaveValue("3");
    expect(screen.getByRole("button", { name: "Save campaign" })).toBeEnabled();
  });

  it("made, with something changed since: a sign-in recheck does not say it is being made, and one deleted elsewhere can be made again", async () => {
    const { again } = filledIn();
    const answer = heldBack();
    await click("Make campaign");
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "4" } });
    await answer();
    state.campaign = made;
    await again();
    state.rechecking = true;
    await again();
    expect(screen.queryByText(MAKING)).toBeNull();
    expect(screen.getByRole("button", { name: "Save campaign" })).toBeEnabled();
    state.rechecking = false;
    state.campaign = null;
    await again();
    expect(screen.getByText(GONE)).toHaveAttribute("role", "status");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    await click("Save as a new campaign");
    expect(callNames()).toEqual(["campaigns:create", "campaigns:create"]);
    expect(state.calls[1].args).toEqual({ name: "Welcome", steps: [{ delayDays: 4, templateId: "t1", channel: "email" }], workspace: "o1" });
  });

  it("a sign-in recheck does not take the form away", () => {
    state.templates = templates;
    const view = render(<NewCampaignPage />);
    const name = screen.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Mine" } });
    state.rechecking = true;
    view.rerender(<NewCampaignPage />);
    // The same box, not a new one filled from the tab.
    expect(screen.getByLabelText("Name")).toBe(name);
    state.rechecking = false;
    state.role = "assistant";
    view.rerender(<NewCampaignPage />);
    expect(screen.getByText("Only people who can edit can change campaigns.")).toBeInTheDocument();
  });

  it("emails move and go with named buttons", () => {
    state.templates = templates;
    render(<NewCampaignPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    fireEvent.change(screen.getByLabelText("Template for email 2"), { target: { value: "t2" } });
    expect(screen.getByRole("button", { name: "Move email 1 up" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Move email 2 up" }));
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t1");
    expect(screen.queryByLabelText("Template for email 2")).toBeNull();
  });

  it("Remove takes an email away at once, and Undo puts it back in its place with its template and wait", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    await renderCampaign();
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "5" } });
    await click("Remove email 1");
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
    expect(screen.queryByLabelText("Template for email 2")).toBeNull();
    const [words, options] = state.toast.success.mock.calls.at(-1) as [string, { action: { label: string; onClick: () => void } }];
    expect(words).toBe("Removed email 1, “Welcome”.");
    expect(options.action.label).toBe("Undo");
    act(() => options.action.onClick());
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t1");
    expect(screen.getByLabelText("Days to wait before email 1")).toHaveValue("0");
    expect(screen.getByLabelText("Template for email 2")).toHaveValue("t2");
    // What was typed in the others stays.
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveValue("5");
    // Taken back with nothing else changed: nothing to save.
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "3" } });
    expect(screen.queryByText("Not saved yet.")).toBeNull();
    await click("Remove email 2");
    const [, again] = state.toast.success.mock.calls.at(-1) as [string, { action: { onClick: () => void } }];
    act(() => again.action.onClick());
    expect(screen.queryByText("Not saved yet.")).toBeNull();
    expect(screen.getByLabelText("Template for email 2")).toHaveValue("t2");
  });

  describe("only the newest Remove can be undone, so emails never come back in another order", () => {
    const three = { ...campaign, steps: [...campaign.steps, { delayDays: 2, templateId: "t1", channel: "email" }] };
    const undoOf = (call: number) => (state.toast.success.mock.calls[call] as [string, { id?: string; action: { onClick: () => void } }])[1];
    const order = () => [1, 2, 3].map((n) => screen.queryByLabelText(`Days to wait before email ${n}`)?.getAttribute("value") ?? null);
    const removeTwo = async () => {
      state.campaign = three;
      state.templates = templates;
      state.people = nobody;
      await renderCampaign();
      await click("Remove email 1");
      await click("Remove email 1");
      expect(order()).toEqual(["2", null, null]);
      // One Undo on the screen at a time: the newer one takes the older one's place.
      expect(undoOf(0).id).toBe(undoOf(1).id);
      expect(undoOf(0).id).toBeTruthy();
    };

    it("the older Undo, pressed first, does nothing; the newer one then puts its email back", async () => {
      await removeTwo();
      act(() => undoOf(0).action.onClick());
      expect(order()).toEqual(["2", null, null]);
      act(() => undoOf(1).action.onClick());
      expect(order()).toEqual(["3", "2", null]);
    });

    it("the newer Undo first, then the older: only the newer one does anything", async () => {
      await removeTwo();
      act(() => undoOf(1).action.onClick());
      expect(order()).toEqual(["3", "2", null]);
      act(() => undoOf(0).action.onClick());
      expect(order()).toEqual(["3", "2", null]);
    });
  });

  it("an Undo left over from before a save is put away and does nothing", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    // Email 2, so no email left on the page shares its place in the list with the one taken away.
    await click("Remove email 2");
    const undo = (state.toast.success.mock.calls.at(-1) as [string, { id: string; action: { onClick: () => void } }])[1];
    let release = () => {};
    state.saving = new Promise<void>((done) => {
      release = done;
    });
    await click("Save campaign");
    // What the server holds once the save is through: the one email left, so the page stays at one email.
    state.campaign = { ...campaign, steps: [campaign.steps[0]] };
    await act(async () => release());
    // Read again, as Convex sends the saved campaign back.
    await act(async () => view.rerender(<CampaignPage params={params} />));
    await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("Campaign saved"));
    expect(state.toast.dismiss).toHaveBeenCalledWith(undo.id);
    const emails = () => screen.queryAllByLabelText(/^Template for email/).map((box) => (box as HTMLSelectElement).value);
    expect(emails()).toEqual(["t1"]);
    // An Undo not put away would bring “Market update” back as email 2 here.
    act(() => undo.action.onClick());
    expect(emails()).toEqual(["t1"]);
    expect(screen.queryByText("Not saved yet.")).toBeNull();
  });

  it("a move that leaves a later email with a wait of 0 says so beside the button at once, and shows that box", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      state.campaign = campaign;
      state.templates = templates;
      state.people = nobody;
      await renderCampaign();
      const down = screen.getByRole("button", { name: "Move email 1 down" });
      act(() => down.focus());
      await click("Move email 1 down");
      // In the words of the box's own red line, true of whatever it holds.
      const said = "Email 2 needs a wait of 1 to 365 days: every email after the first waits at least a day.";
      expect(screen.getByText(`${said} Not saved yet.`)).toHaveAttribute("role", "status");
      expect(scrolled.mock.contexts.at(-1)).toBe(screen.getByLabelText("Days to wait before email 2"));
      // The button pressed keeps the keyboard.
      expect(screen.getByLabelText("Days to wait before email 2")).not.toHaveFocus();
      fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "2" } });
      expect(screen.queryByText(/needs a wait of/)).toBeNull();
      expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
      // A move that leaves every wait right says nothing of the kind.
      scrolled.mockClear();
      await click("Move email 2 up");
      expect(screen.queryByText(/needs a wait of/)).toBeNull();
      expect(scrolled).not.toHaveBeenCalled();
      // A box left at 400, moved down: the same words, which are true of it too.
      fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "400" } });
      await click("Move email 1 down");
      expect(screen.getByText(`${said} Not saved yet.`)).toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("from email 3 on, each wait also says how long after email 1 it goes at the soonest", async () => {
    state.templates = templates;
    render(<NewCampaignPage />);
    for (let n = 0; n < 4; n += 1) fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Days to wait before email 3"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Days to wait before email 4"), { target: { value: "1" } });
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription("3 days after the email before it, in the morning");
    expect(screen.getByLabelText("Days to wait before email 3")).toHaveAccessibleDescription(
      "7 days after the email before it, in the morning (10 days after email 1 at the soonest)",
    );
    expect(screen.getByLabelText("Days to wait before email 4")).toHaveAccessibleDescription(
      "1 day after the email before it, in the morning (11 days after email 1 at the soonest)",
    );
    // A wait that is not a number yet: no total that would be untrue.
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "" } });
    expect(screen.getByLabelText("Days to wait before email 3")).toHaveAccessibleDescription("7 days after the email before it, in the morning");
  });

  it("someone who may not edit reads the total too, with an old wait of 0 counted as the 1 day it is sent as", async () => {
    state.campaign = {
      ...campaign,
      steps: [campaign.steps[0], { ...campaign.steps[1], delayDays: 0 }, { delayDays: 4, templateId: "t1", channel: "email" }],
    };
    state.templates = templates;
    state.role = "assistant";
    await renderCampaign();
    expect(screen.getByText("4 days after the email before it, in the morning (5 days after email 1 at the soonest)")).toBeInTheDocument();
  });

  it("the move and remove buttons say so in words, inside their whole names, and are big enough to tap", () => {
    state.templates = templates;
    render(<NewCampaignPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    for (const [name, words] of [["Move email 1 up", "Up"], ["Move email 1 down", "Down"], ["Remove email 1", "Remove"]]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveTextContent(words);
      expect(name.toLowerCase()).toContain(words.toLowerCase());
      expect(button.className).toContain("min-h-10");
    }
  });

  describe("back from writing a template here", () => {
    const at = (address: string) => window.history.replaceState(null, "", address);
    afterEach(() => at("/"));
    /** As Next does it: the address changes in an insertion effect, after the new page is drawn at the old one. */
    function Arriving({ address, children }: { address: string; children: ReactNode }) {
      useInsertionEffect(() => {
        window.history.pushState(null, "", address);
      }, [address]);
      return <>{children}</>;
    }

    it("just made: its own page says so beside the button until something changes, and the address forgets it", async () => {
      state.campaign = campaign;
      state.templates = templates;
      state.people = nobody;
      at("/dashboard/campaigns/new");
      await act(async () => {
        render(
          <Arriving address="/dashboard/campaigns/c1?made=1">
            <CampaignPage params={params} />
          </Arriving>,
        );
      });
      expect(await screen.findByText("Campaign made.")).toHaveAttribute("role", "status");
      expect(window.location.pathname + window.location.search).toBe("/dashboard/campaigns/c1");
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
      expect(screen.queryByText("Campaign made.")).toBeNull();
      expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    });

    it("“made” typed by hand on New campaign says nothing there, and is taken out of the address", () => {
      state.templates = templates;
      at("/dashboard/campaigns/new?made=1");
      render(<NewCampaignPage />);
      expect(screen.queryByText("Campaign made.")).toBeNull();
      expect(window.location.search).toBe("");
    });

    it("as Next really arrives: drawn while the address is still the template's, the new one is still added", async () => {
      state.templates = templates;
      at("/dashboard/templates/new?campaign=new");
      render(
        <Arriving address="/dashboard/campaigns/new?added=t2">
          <NewCampaignPage />
        </Arriving>,
      );
      await waitFor(() => expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2"));
      expect(screen.getByText(/^Added “Market update” as email 1\./)).toHaveAttribute("role", "status");
      expect(window.location.pathname + window.location.search).toBe("/dashboard/campaigns/new");
    });

    it("as Next really arrives, on a saved campaign's page too", async () => {
      state.campaign = campaign;
      state.templates = templates;
      state.people = nobody;
      at("/dashboard/templates/new?campaign=c1");
      await act(async () => {
        render(
          <Arriving address="/dashboard/campaigns/c1?added=t1">
            <CampaignPage params={params} />
          </Arriving>,
        );
      });
      await waitFor(() => expect(screen.getByLabelText("Template for email 3")).toHaveValue("t1"));
      expect(screen.getByText("Added “Welcome” as email 3. Not saved yet.")).toHaveAttribute("role", "status");
      expect(window.location.pathname + window.location.search).toBe("/dashboard/campaigns/c1");
    });

    it("the new template is added as the next email, said in the status line, and the address forgets it", async () => {
      state.templates = templates;
      at("/dashboard/campaigns/new?added=t2");
      render(<NewCampaignPage />);
      expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
      expect(screen.getByLabelText("Days to wait before email 1")).toHaveValue("0");
      expect(screen.getByText(/^Added “Market update” as email 1\. Not made yet\./)).toHaveAttribute("role", "status");
      // A reload, or Back to here, adds nothing again.
      expect(window.location.search).toBe("");
      expect(screen.queryByLabelText("Template for email 2")).toBeNull();
      // Typing on: the note is done with.
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Buyers" } });
      expect(screen.queryByText(/^Added “/)).toBeNull();
    });

    it("after the emails already there it waits 3 days, as Add an email does", async () => {
      state.campaign = campaign;
      state.templates = templates;
      state.people = nobody;
      at("/dashboard/campaigns/c1?added=t1");
      await renderCampaign();
      expect(screen.getByLabelText("Template for email 3")).toHaveValue("t1");
      expect(screen.getByLabelText("Days to wait before email 3")).toHaveValue("3");
      expect(screen.getByText("Added “Welcome” as email 3. Not saved yet.")).toHaveAttribute("role", "status");
      expect(callNames()).not.toContain("campaigns:update");
    });

    it("an address naming a template that is not one of this workspace's adds nothing", async () => {
      state.templates = templates;
      at("/dashboard/campaigns/new?added=t999");
      render(<NewCampaignPage />);
      expect(screen.queryByLabelText("Template for email 1")).toBeNull();
      expect(screen.queryByText(/^Added/)).toBeNull();
      expect(window.location.search).toBe("");
    });

    it("waits for the templates, then adds it once", async () => {
      Object.assign(state, { templates: undefined });
      at("/dashboard/campaigns/new?added=t1");
      const view = render(<NewCampaignPage />);
      expect(screen.queryByLabelText("Template for email 1")).toBeNull();
      state.templates = templates;
      view.rerender(<NewCampaignPage />);
      view.rerender(<NewCampaignPage />);
      expect(screen.getByLabelText("Template for email 1")).toHaveValue("t1");
      expect(screen.queryByLabelText("Template for email 2")).toBeNull();
    });

    it("while another workspace is open, nothing is added; back in this one, it is", async () => {
      state.campaign = campaign;
      Object.assign(state, { templates: undefined });
      state.people = nobody;
      at("/dashboard/campaigns/c1?added=t1");
      const view = await renderCampaign();
      const show = () => act(async () => view.rerender(<CampaignPage params={params} />));
      // Another workspace opened before the templates came: that workspace's list is not this one's.
      Object.assign(state, { org: "o2", campaign: null, people: null, templates });
      await show();
      expect(screen.queryByLabelText("Template for email 3")).toBeNull();
      expect(screen.queryByText(/^Added/)).toBeNull();
      Object.assign(state, { org: "o1", campaign, people: nobody });
      await show();
      expect(screen.getByLabelText("Template for email 3")).toHaveValue("t1");
    });

    it("a campaign that has the most emails it may have says it could not be added", async () => {
      state.campaign = {
        ...campaign,
        steps: Array.from({ length: 20 }, (_, n) => ({ delayDays: n === 0 ? 0 : 1, templateId: "t1", channel: "email" })),
      };
      state.templates = templates;
      state.people = nobody;
      at("/dashboard/campaigns/c1?added=t2");
      await renderCampaign();
      expect(screen.queryByLabelText("Template for email 21")).toBeNull();
      expect(screen.getByText("“Market update” was not added: a campaign can have at most 20 emails.")).toHaveAttribute("role", "status");
    });
  });

  it("with no template yet, a refused Make goes to the line that says why Add an email is off", async () => {
    state.templates = [];
    render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Buyers" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make campaign" })));
    expect(screen.getByText("Not made: the campaign needs at least one email.")).toHaveAttribute("role", "status");
    // The button is off, so focus cannot go there: it goes to why, which says what to do.
    expect(document.getElementById("campaign-add-reason")).toHaveFocus();
    expect(state.calls).toEqual([]);
  });

  it("a refused Make says beside the button why nothing was made, and goes to the first box to fix", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      state.templates = templates;
      render(<NewCampaignPage />);
      const make = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make campaign" })));
      const why = (text: string) => expect(screen.getByText(text)).toHaveAttribute("role", "status");
      await make();
      why("Not made: the campaign needs a name and at least one email.");
      expect(screen.getByLabelText("Name")).toHaveFocus();
      expect(scrolled.mock.contexts.at(-1)).toBe(screen.getByLabelText("Name"));
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Buyers" } });
      await make();
      why("Not made: the campaign needs at least one email.");
      expect(screen.getByRole("button", { name: "Add an email" })).toHaveFocus();
      fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
      fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
      fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
      fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "0" } });
      await make();
      why("Not made: the campaign needs a template for email 2 and a wait of 1 to 365 days for email 2.");
      expect(screen.getByLabelText("Template for email 2")).toHaveFocus();
      fireEvent.change(screen.getByLabelText("Template for email 2"), { target: { value: "t1" } });
      await make();
      why("Not made: the campaign needs a wait of 1 to 365 days for email 2.");
      expect(screen.getByLabelText("Days to wait before email 2")).toHaveFocus();
      expect(scrolled.mock.contexts.at(-1)).toBe(screen.getByLabelText("Days to wait before email 2"));
      fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "400" } });
      await make();
      why("Not made: the campaign needs a wait of 0 to 365 days for email 1 and a wait of 1 to 365 days for email 2.");
      expect(screen.getByLabelText("Days to wait before email 1")).toHaveFocus();
      expect(callNames()).toEqual([]);
      fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "0" } });
      fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "2" } });
      expect(screen.queryByText(/^Not made:/)).toBeNull();
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("what was typed is kept in the tab, through a reload too, so nothing is asked; in another workspace it does not turn up", () => {
    const mine = campaignDraftOwner("member", "o1");
    state.templates = templates;
    const first = render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Drip" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "2" } });
    expect(screen.getByText("Not made yet. It is kept in this tab while you look around or write a template.")).toBeInTheDocument();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    fireEvent.click(screen.getByRole("link", { name: "Back to campaigns" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    first.unmount();

    state.org = "o2";
    const elsewhere = render(<NewCampaignPage />);
    expect(screen.getByLabelText("Name")).toHaveValue("");
    elsewhere.unmount();
    state.org = "o1";

    const back = render(<NewCampaignPage />);
    expect(screen.getByLabelText("Name")).toHaveValue("Drip");
    expect(screen.getByLabelText("Days to wait before email 1")).toHaveValue("2");
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(readCampaignDraft(mine)).toBeNull();
    // Cleared by mistake: Undo puts it back.
    const { action } = state.toast.success.mock.lastCall![1] as { action: { label: string; onClick: () => void } };
    expect(action.label).toBe("Undo");
    act(() => action.onClick());
    expect(screen.getByLabelText("Name")).toHaveValue("Drip");
    back.unmount();
    // Signing out forgets it; a broken one is ignored.
    expect(readCampaignDraft(mine)).toMatchObject({ name: "Drip" });
    forgetCampaignDrafts();
    expect(readCampaignDraft(mine)).toBeNull();
    window.sessionStorage.setItem(`realplatform.campaignDraft.v1:${mine}`, '{"name":"x","rows":[{"templateId":5}]}');
    expect(readCampaignDraft(mine)).toBeNull();
  });

  it("Read it shows the email as it goes out, signed with the agent's own details; Edit comes back here", () => {
    state.templates = templates;
    state.template = { subject: "Hi {{firstName}} from {{companyName}}", body: "<p>Call {{agentName}} on {{agentPhone}}</p>" };
    render(<NewCampaignPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    expect(screen.queryByRole("button", { name: /^Read it/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    expect(screen.getByRole("link", { name: "Edit the template of email 1" })).toHaveAttribute("href", "/dashboard/templates/t1?campaign=new");
    fireEvent.click(screen.getByRole("button", { name: "Read it: email 1" }));
    const dialog = screen.getByRole("dialog", { name: "Welcome" });
    expect(within(dialog).getByText("Hi John from Sam & Co")).toBeInTheDocument();
    expect(within(dialog).getByText(/^Call Sam Agent on/)).toBeInTheDocument();
    // The emails are signed with the workspace owner's details, and the owner here is someone else: they add it.
    expect(dialog).toHaveTextContent("The workspace owner has no phone number in Personalize, so that spot is left blank. They can add it there");
  });
});

describe("a campaign's page", () => {
  it("Off: says nobody is emailed; Turn on asks first, saying when emails go out and that nothing can be sent yet", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.problems = ["email_not_set_up"];
    await renderCampaign();
    expect(screen.getByRole("heading", { level: 2, name: "Off" })).toBeInTheDocument();
    expect(screen.getByText("Nobody is emailed. People in it wait where they are, and go on when it is turned on.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    const dialog = screen.getByRole("alertdialog", { name: "Turn on “New buyer welcome”?" });
    expect(dialog).toHaveTextContent(SEND_TIME_LINE);
    expect(dialog).toHaveTextContent("Nothing can be sent yet: the top of this page says what is missing.");
    expect(state.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "campaigns:toggleActive", args: { id: "c1", on: true } }]));
    expect(state.toast.success).toHaveBeenCalledWith("Turned on, but nothing can be sent yet. The top of the page says what is missing.");
  });

  it("On while nothing can go: never says the people in it are emailed, nor counts anyone as getting the emails", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.problems = ["email_not_set_up"];
    state.people = { ...nobody, counts: { ...nobody.counts, in: 1 }, rows: [{
      _id: "e1", contactId: "k1", name: "Ana Ruiz", email: "ana@example.test", state: "in", emailNumber: 1, nextActionAt: 1, enrolledAt: 1,
      problem: "email_not_set_up", triedAgain: null, unsettled: false, heldUntil: null, unconfirmed: [],
    }] };
    const view = await renderCampaign();
    expect(screen.getByRole("heading", { level: 2, name: "On, but nothing can be sent yet" })).toBeInTheDocument();
    expect(screen.getByText("Nobody is emailed until everything listed above is done.")).toBeInTheDocument();
    expect(screen.queryByText(/The people in it are emailed/)).toBeNull();
    expect(screen.getByText("1 in it")).toBeInTheDocument();
    // While that is still being found out, neither is said.
    state.problems = undefined;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.getByText("Checking whether emails can be sent…")).toBeInTheDocument();
    expect(screen.queryByText(/The people in it are emailed/)).toBeNull();
  });

  it("says what to do next, from where it stands, with a way to Add people; and says it again beside a save", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    const box = screen.getByRole("region", { name: "Off" });
    expect(box).toHaveTextContent("Next: add people, then turn it on.");
    // Down to the box that finds people, leaving no entry of this page behind Back.
    const entries = window.history.length;
    const down = vi.fn();
    Element.prototype.scrollIntoView = down;
    fireEvent.click(within(box).getByRole("button", { name: "Find people to add" }));
    expect(down).toHaveBeenCalled();
    expect(screen.getByLabelText("Add people: find them by name or email")).toHaveFocus();
    expect([window.history.length, window.location.hash]).toEqual([entries, ""]);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    expect(await screen.findByText("Saved. Next: add people, then turn it on.")).toBeInTheDocument();
    state.people = { ...nobody, counts: { ...nobody.counts, in: 2 } };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(box).toHaveTextContent("Next: turn it on. Nobody is emailed until you do.");
  });

  it("leaving a saved campaign with something typed asks first, and so does closing the tab; with nothing typed neither does", async () => {
    state.campaign = campaign;
    state.templates = templates;
    await renderCampaign();
    const closing = () => {
      const unload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unload);
      return unload.defaultPrevented;
    };
    expect(closing()).toBe(false);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    expect(closing()).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Back to campaigns" }));
    const dialog = screen.getByRole("alertdialog", { name: "Leave with changes not saved?" });
    expect(dialog).toHaveTextContent("What you changed in this campaign is lost if you leave now.");
    expect(state.push).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Leave" }));
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns");
  });

  it("On: Turn off goes at once", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    await renderCampaign();
    expect(screen.getByText(`The people in it are emailed. ${SEND_TIME_LINE}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "campaigns:toggleActive", args: { id: "c1", on: false } }]));
    expect(state.toast.success).toHaveBeenCalledWith("Turned off. Nobody is emailed until you turn it back on.");
  });

  it("after a save, nothing says it was not saved until Save is pressed again", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    await renderCampaign();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    await click("Save campaign");
    await waitFor(() => expect(state.calls).toHaveLength(1));
    await click("Add an email");
    // A new email with nothing chosen yet is not a refused save.
    expect(screen.queryByText(/^Not saved:/)).toBeNull();
    expect(screen.getByLabelText("Template for email 3")).not.toHaveAttribute("aria-invalid");
    await click("Save campaign");
    expect(screen.getByText("Not saved: the campaign needs a template for email 3.")).toHaveAttribute("role", "status");
    expect(state.calls).toHaveLength(1);
  });

  it("a campaign with more emails than it may have says how many it may have, and goes to why", async () => {
    state.campaign = {
      ...campaign,
      steps: Array.from({ length: 21 }, (_, at) => ({ delayDays: at === 0 ? 0 : 1, templateId: "t1", channel: "email" })),
    };
    state.templates = templates;
    state.people = nobody;
    await renderCampaign();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    await click("Save campaign");
    expect(screen.getByText("Not saved: the campaign needs 20 emails or fewer.")).toHaveAttribute("role", "status");
    expect(document.getElementById("campaign-add-reason")).toHaveFocus();
    expect(state.calls).toEqual([]);
  });

  it("a save says which saved version it was made on; the server's refusal of an older one is shown", async () => {
    state.campaign = campaign;
    state.templates = templates;
    await renderCampaign();
    expect(screen.getByLabelText("Template for email 2")).toHaveValue("t2");
    expect(screen.getByText(/This template uses \{\{propertyAddress\}\}, which cannot be filled in, so this email waits/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toEqual({
      name: "campaigns:update",
      args: { id: "c1", name: "Renamed", steps: campaign.steps, basedOn: campaignVersion(campaign as never) },
    });
    state.failure = WRAPPED(CAMPAIGN_CHANGED_WHILE_SAVING);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed again" } });
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(CAMPAIGN_CHANGED_WHILE_SAVING);
  });

  it("changes made while a save is on its way stay, not saved yet, and the next save keeps them", async () => {
    state.campaign = { ...campaign, steps: [{ ...campaign.steps[0], channel: "sms" }, campaign.steps[1]] };
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    const answer = heldBack();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed " } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save campaign" })));
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "9" } });
    state.campaign = { ...campaign, name: "Renamed" };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    await answer();
    expect(screen.getByLabelText("Name")).toHaveValue("Renamed");
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveValue("9");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
    // The text message was saved as an email, so that is no longer said.
    expect(screen.queryByText(WAS_TEXT_STEP)).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save campaign" })));
    expect(state.calls[1].args).toMatchObject({ name: "Renamed", steps: [campaign.steps[0], { ...campaign.steps[1], delayDays: 9 }] });
  });

  it("a sign-in recheck takes neither the page nor what was typed away", async () => {
    state.campaign = campaign;
    state.templates = templates;
    const view = await renderCampaign();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    state.rechecking = true;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.getByLabelText("Name")).toHaveValue("Mine");
    state.rechecking = false;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.getByLabelText("Name")).toHaveValue("Mine");
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
  });

  it("a save made elsewhere is shown when nothing was changed here, and said when something was", async () => {
    state.campaign = campaign;
    state.templates = templates;
    const view = await renderCampaign();
    state.campaign = { ...campaign, name: "Theirs" };
    view.rerender(<CampaignPage params={params} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Theirs");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    state.campaign = { ...campaign, name: "Theirs again" };
    view.rerender(<CampaignPage params={params} />);
    expect(screen.getByText(/saved somewhere else since you opened it/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save mine over it" })).toBeInTheDocument();
  });

  it("delete says how many are in it and offers to take them out and delete, then goes to the list without a 'not here'", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = { ...nobody, counts: { in: 2, paused: 1, finished: 4, taken_out: 0, unsubscribed: 0 } };
    const view = await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Delete campaign" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete “New buyer welcome”?" });
    expect(dialog).toHaveTextContent(
      "3 people are in it. They are taken out and get no more of its emails. Emails already sent stay in each person's history. This cannot be undone.",
    );
    expect(within(dialog).queryByRole("button", { name: "Delete" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Take everyone out and delete" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns"));
    expect(state.calls).toEqual([{ name: "campaigns:remove", args: { id: "c1", takeOut: true } }]);
    expect(state.toast.success).toHaveBeenCalledWith("Campaign deleted");
    state.campaign = null;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.getByRole("status")).toHaveTextContent("Deleted. Going back to your campaigns…");
    expect(screen.queryByText(/This campaign is not here/)).toBeNull();
  });

  it("delete waits until it is known who is in it", async () => {
    state.campaign = campaign;
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Delete campaign" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Checking who is in it…");
    expect(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("delete asks first; a refusal is shown and nothing moves", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    state.failure = WRAPPED("1 person is still in this campaign. Take them out first, then delete it.");
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Delete campaign" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete “New buyer welcome”?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("1 person is still in this campaign. Take them out first, then delete it."));
    expect(state.push).not.toHaveBeenCalled();
    state.failure = null;
    fireEvent.click(screen.getByRole("button", { name: "Delete campaign" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns"));
  });

  it("someone who may not edit sees the emails, read only", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.role = "assistant";
    await renderCampaign();
    expect(screen.getByText("Only people who can edit can change campaigns.")).toBeInTheDocument();
    expect(screen.getByText("Email 2: Market update")).toBeInTheDocument();
    expect(screen.getByText("3 days after the email before it, in the morning")).toBeInTheDocument();
    // They can go down to the people and read each email, and nothing else.
    expect(screen.queryAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
      "People in this campaign",
      "Read it: email 1",
      "Read it: email 2",
    ]);
    expect(screen.queryByRole("link", { name: /^(Edit|Add people)/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("turning on says people already in it carry on with the wait they had left", async () => {
    state.campaign = campaign;
    state.templates = templates;
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "People already in it carry on with the wait they had left when it was turned off; anyone added while it was off starts their wait now.",
    );
  });

  it("a delete too big to do at once says it goes on in the background, and goes back to the list", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    state.removeDone = false;
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Delete campaign" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns"));
    expect(state.toast.success).toHaveBeenCalledWith(
      'Deleting "New buyer welcome". It has records for more than 1,000 people, so clearing them takes a few minutes. If anyone is still in it, it comes back to your list, turned off, and a notification says so.',
    );
  });
});

describe("a campaign deleted somewhere else while it is open", () => {
  const show = (view: ReturnType<typeof render>) => act(async () => view.rerender(<CampaignPage params={params} />));
  const openIt = async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = three;
    state.others = { c9: undefined };
    return renderCampaign();
  };

  it("with something changed: it stays, it is said, nothing that needs the campaign is there, and it can be saved as a new one", async () => {
    const view = await openIt();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 2" }));
    state.campaign = null;
    state.people = null;
    await show(view);
    expect(screen.getByText(GONE)).toHaveAttribute("role", "status");
    expect(screen.getByRole("heading", { level: 1, name: "New buyer welcome" })).toBeInTheDocument();
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t1");
    expect(screen.queryByLabelText("Template for email 2")).toBeNull();
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    for (const name of ["Turn on", "Find people to add", "Delete campaign", "Save campaign", "Start over"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByLabelText("Add people: find them by name or email")).toBeNull();
    expect(closingAsks()).toBe(true);
    await click("Save as a new campaign");
    expect(state.calls).toEqual([
      { name: "campaigns:create", args: { name: "New buyer welcome", steps: [{ delayDays: 0, templateId: "t1", channel: "email" }], workspace: "o1" } },
    ]);
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9?made=1");
  });

  it("saved as a new one, left, and refused after that: a toast says so, and never that it is kept", async () => {
    const view = await openIt();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    state.campaign = null;
    await show(view);
    const answer = heldBack();
    await click("Save as a new campaign");
    view.unmount();
    state.failure = WRAPPED("This workspace is read only.");
    await answer();
    expect(state.toast.error.mock.calls).toEqual([['"Mine" was not made. This workspace is read only.']]);
  });

  it("saved as a new one, and signed out before the answer: nothing is said to whoever signs in next", async () => {
    const view = await openIt();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    state.campaign = null;
    await show(view);
    const answer = heldBack();
    await click("Save as a new campaign");
    view.unmount();
    forgetCampaignDrafts();
    state.failure = WRAPPED("This workspace is read only.");
    await answer();
    expect(state.toast.error).not.toHaveBeenCalled();
  });

  it("with nothing changed: the page says it is not here, as always", async () => {
    const view = await openIt();
    state.campaign = null;
    state.people = null;
    await show(view);
    expect(screen.getByText("This campaign is not here. It may have been deleted.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Back to campaigns" })).toHaveLength(1);
    expect(closingAsks()).toBe(false);
  });

  it("put back by the server (a delete that could not finish): the notice goes and the form carries on", async () => {
    const view = await openIt();
    const name = screen.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Mine" } });
    state.campaign = null;
    await show(view);
    expect(screen.getByRole("button", { name: "Save as a new campaign" })).toBeInTheDocument();
    state.campaign = campaign;
    await show(view);
    expect(screen.queryByText(GONE)).toBeNull();
    // The same box all along.
    expect(screen.getByLabelText("Name")).toBe(name);
    expect(name).toHaveValue("Mine");
    expect(screen.getByRole("button", { name: "Turn on" })).toBeInTheDocument();
    await click("Save campaign");
    expect(callNames()).toEqual(["campaigns:update"]);
  });

  it("while a question is open: the question goes, and nothing is made by answering it", async () => {
    const view = await openIt();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    await click("Save campaign");
    expect(screen.getByRole("alertdialog", { name: "Save these changes to the emails?" })).toBeInTheDocument();
    state.campaign = null;
    await show(view);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    state.campaign = campaign;
    await show(view);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await click("Turn on");
    state.campaign = null;
    await show(view);
    state.campaign = campaign;
    await show(view);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(state.calls).toEqual([]);
  });

  it("while a save is on its way: only the notice is shown, not the server's refusal", async () => {
    const view = await openIt();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    const answer = heldBack();
    await click("Save campaign");
    state.campaign = null;
    await show(view);
    state.failure = WRAPPED("Campaign not found");
    await answer();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(GONE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save as a new campaign" })).toBeEnabled();
  });

  it("deleted from this page, with something changed, is no news from somewhere else", async () => {
    const view = await openIt();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    await click("Delete campaign");
    const answer = heldBack();
    await click("Take everyone out and delete");
    state.campaign = null;
    await show(view);
    expect(screen.queryByText(GONE)).toBeNull();
    await answer();
    await show(view);
    expect(screen.queryByText(GONE)).toBeNull();
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns");
  });
});

describe("a campaign's page, kept true", () => {
  it("until it is known who is in it, a save that changes the emails waits and says why; then it asks. A new name does not wait", async () => {
    const why = "Checking who is in this campaign first, because this save changes what they get. One moment.";
    state.campaign = campaign;
    state.templates = templates;
    const view = await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    const button = screen.getByRole("button", { name: "Save campaign" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(why);
    await act(async () => void fireEvent.submit(button.closest("form")!));
    expect(state.calls).toEqual([]);
    state.people = three;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.queryByText(why)).toBeNull();
    await click("Save campaign");
    expect(screen.getByRole("alertdialog", { name: "Save these changes to the emails?" })).toHaveTextContent("3 people are in it, each waiting for their next email.");
    expect(state.calls).toEqual([]);
    view.unmount();
    state.people = undefined;
    await renderCampaign();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    await click("Save campaign");
    expect(callNames()).toEqual(["campaigns:update"]);
  });

  it("during a sign-in recheck the people in it are still known: moving an email still asks", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = three;
    const view = await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    state.rechecking = true;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    const button = screen.getByRole("button", { name: "Save campaign" });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription("");
    // The templates are unknown meanwhile, so what is asked can still be answered.
    await click("Save campaign");
    expect(screen.getByRole("alertdialog", { name: "Save these changes to the emails?" })).toHaveTextContent("3 people are in it, each waiting for their next email.");
    expect(state.calls).toEqual([]);
  });

  it("a wait typed as 05 and something changed during the save: not said to be saved somewhere else", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "05" } });
    const answer = heldBack();
    await click("Save campaign");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Other" } });
    state.campaign = { ...campaign, steps: [campaign.steps[0], { ...campaign.steps[1], delayDays: 5 }] };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    await answer();
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveValue("5");
    expect(screen.getByLabelText("Name")).toHaveValue("Other");
  });

  it("the same campaign and people read again as new copies are no change, over and over", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = three;
    const view = await renderCampaign();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mine" } });
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.getByLabelText("Name")).toHaveValue("Mine");
    expect(screen.queryByText(/saved somewhere else/)).toBeNull();
  });

  it("someone who may not edit any more, with changes not saved: the link back works, nothing is asked, and the emails are the saved ones", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 2" }));
    state.role = "assistant";
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Email 2: Market update")).toBeInTheDocument();
    expect(closingAsks()).toBe(false);
    const link = screen.getByRole("link", { name: "Back to campaigns" });
    let stopped: boolean | undefined;
    link.addEventListener("click", (event) => {
      stopped = event.defaultPrevented;
      event.preventDefault();
    });
    fireEvent.click(link);
    expect(stopped).toBe(false);
  });
});

describe("a campaign's emails, from old data and with people part-way", () => {
  it("a text-message step says saving makes it an email; a later wait of 0 says why at once", async () => {
    state.campaign = {
      ...campaign,
      steps: [
        { delayDays: 0, templateId: "t1", channel: "sms" },
        { delayDays: 0, templateId: "t1", channel: "email" },
      ],
    };
    state.templates = templates;
    await renderCampaign();
    expect(screen.getByText("This was a text-message step. Texts are not sent from campaigns; saving makes it an email.")).toBeInTheDocument();
    // One line, saying what to do: no grey words beside it that say it is fine.
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription(LATER_WAIT);
    expect(screen.queryByText(/is sent as 1/)).toBeNull();
  });

  it("an email with a wait of 0 moved later keeps its 0, the box asks for a number at once, and a save says why and goes there", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      state.campaign = campaign;
      state.templates = templates;
      state.people = nobody;
      await renderCampaign();
      await click("Move email 2 up");
      const wait = screen.getByLabelText("Days to wait before email 2");
      expect(wait).toHaveValue("0");
      expect(wait).toHaveAttribute("aria-invalid", "true");
      expect(wait).toHaveAccessibleDescription(LATER_WAIT);
      expect(screen.queryByText(/is sent as 1/)).toBeNull();
      await click("Save campaign");
      expect(screen.getByText("Not saved: the campaign needs a wait of 1 to 365 days for email 2.")).toHaveAttribute("role", "status");
      expect(wait).toHaveFocus();
      expect(scrolled.mock.contexts.at(-1)).toBe(wait);
      expect(callNames()).not.toContain("campaigns:update");
      fireEvent.change(wait, { target: { value: "2" } });
      expect(screen.queryByText(/^Not saved:/)).toBeNull();
      expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
      expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription("2 days after the email before it, in the morning");
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("someone who may not edit still reads what an old wait of 0 does", async () => {
    state.campaign = { ...campaign, steps: [campaign.steps[0], { ...campaign.steps[1], delayDays: 0 }] };
    state.templates = templates;
    state.role = "assistant";
    await renderCampaign();
    expect(screen.getByText("1 day after the email before it, in the morning (a wait of 0 days is sent as 1)")).toBeInTheDocument();
  });

  it("moving or removing an email while people are part-way asks first; adding one at the end does not", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = {
      rows: [], counts: { in: 2, paused: 1, finished: 0, taken_out: 0, unsubscribed: 0 }, waiting: {}, complete: true, more: false,
    };
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 3"), { target: { value: "t1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("Campaign saved"));
    expect(state.calls).toHaveLength(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText(/keep the wait they have/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    const dialog = screen.getByRole("alertdialog", { name: "Save these changes to the emails?" });
    expect(dialog).toHaveTextContent("3 people are in it, each waiting for their next email. Removing or moving emails changes which email they get next.");
    expect(state.calls).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    // Only the answered question tells the server so, with what it said.
    expect(state.calls[0].args).not.toHaveProperty("peopleShown");
    expect(state.calls[1].args).toMatchObject({ peopleShown: { moved: 3, returning: 0, more: false }, steps: [{ templateId: "t2" }] });
    expect(state.calls[1].args).not.toHaveProperty("peopleKnown");
  });

  /** A campaign nobody is in as far as this page knows, with its first email removed, and the server finding people. */
  const refusedWith = async (refusal: Error) => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    fireEvent.change(screen.getByLabelText("Days to wait before email 1"), { target: { value: "0" } });
    state.failure = refusal;
    await click("Save campaign");
    state.failure = null;
    return view;
  };
  const QUESTION = "Save these changes to the emails?";

  it("the server finds people this page did not know of: the same question with its number, and Save anyway goes through", async () => {
    await refusedWith(peopleInIt(1));
    const args = { id: "c1", name: campaign.name, steps: [{ delayDays: 0, templateId: "t2", channel: "email" }], basedOn: campaignVersion(campaign as never) };
    expect(state.calls).toEqual([{ name: "campaigns:update", args }]);
    const dialog = screen.getByRole("alertdialog", { name: QUESTION });
    expect(dialog).toHaveTextContent("1 person is in it, waiting for their next email. Removing or moving emails changes which email they get next.");
    expect(dialog).not.toHaveTextContent("That count is from");
    expect(screen.queryByText(/The server's own words/)).toBeNull();
    // Nothing says it was saved (the Remove before it has its own toast, with Undo).
    expect(state.toast.success.mock.calls.filter(([words]) => /saved/i.test(String(words)))).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("Campaign saved"));
    expect(state.calls[1]).toEqual({ name: "campaigns:update", args: { ...args, peopleShown: { moved: 1, returning: 0, more: false } } });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Keep editing saves nothing and keeps the changes; the next save is checked again", async () => {
    await refusedWith(peopleInIt(2));
    fireEvent.click(within(screen.getByRole("alertdialog", { name: QUESTION })).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Not saved yet.")).toBeInTheDocument();
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
    await click("Save campaign");
    expect(state.calls).toHaveLength(2);
    expect(state.calls[1].args).not.toHaveProperty("peopleShown");
  });

  it("more records than can be counted and nobody found: it says people may be part-way through, from the server or from this page", async () => {
    const line = "People may be in it, waiting for their next email: this campaign has more records than can be checked at once. Removing or moving emails changes which email they get next.";
    const view = await refusedWith(peopleInIt(0, true));
    expect(screen.getByRole("alertdialog", { name: QUESTION })).toHaveTextContent(line);
    view.unmount();
    state.calls = [];
    state.people = { ...nobody, complete: false };
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 2" }));
    await click("Save campaign");
    expect(screen.getByRole("alertdialog", { name: QUESTION })).toHaveTextContent(line);
    expect(state.calls).toEqual([]);
  });

  it("saved somewhere else while the question is open: Save anyway is based on the version it was asked about, so the server refuses it", async () => {
    const view = await refusedWith(peopleInIt(1));
    state.campaign = { ...campaign, name: "Theirs" };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    state.failure = WRAPPED(CAMPAIGN_CHANGED_WHILE_SAVING);
    fireEvent.click(within(screen.getByRole("alertdialog", { name: QUESTION })).getByRole("button", { name: "Save anyway" }));
    expect(await screen.findByText(CAMPAIGN_CHANGED_WHILE_SAVING)).toHaveAttribute("role", "alert");
    expect(state.calls[1].args).toMatchObject({ basedOn: campaignVersion(campaign as never), peopleShown: { moved: 1, returning: 0, more: false } });
    expect(screen.getByRole("button", { name: "Save mine over it" })).toBeInTheDocument();
  });

  it("any other refusal is said, and asks nothing", async () => {
    await refusedWith(new ConvexError({ code: "something_else", message: "No room." }));
    expect(screen.getByRole("alert")).toHaveTextContent("No room.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("someone the list counts as finished, who an email at their place would bring back: the question says so, and nothing about part-way", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 3"), { target: { value: "t1" } });
    state.failure = peopleInIt(0, false, { returning: 1, moved: false });
    await click("Save campaign");
    state.failure = null;
    const dialog = screen.getByRole("alertdialog", { name: QUESTION });
    expect(dialog).toHaveTextContent(
      "1 person who had finished would start getting emails again. That count is from when you pressed Save. If more have finished since, you are asked again.",
    );
    // Only the people coming back: nothing about anyone in it waiting for their next email, as no email moves.
    expect(dialog).not.toHaveTextContent("waiting for their next email");
    expect(dialog).not.toHaveTextContent(/people are in it|person is in it|may be in it/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    expect(state.calls[1].args).toMatchObject({ peopleShown: { moved: 0, returning: 1, more: false } });
  });

  it("emails reordered and one added at the end: nothing is asked here first, the server's numbers are, and Save anyway sends just what was shown", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = { ...nobody, counts: { ...nobody.counts, in: 1 } };
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Move email 2 up" }));
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 3"), { target: { value: "t1" } });
    // Someone at the first email, and someone past the last one who reads as finished: only the server knows of them.
    state.failure = peopleInIt(1, false, { returning: 1, moved: true });
    await click("Save campaign");
    state.failure = null;
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0].args).not.toHaveProperty("peopleShown");
    const dialog = screen.getByRole("alertdialog", { name: QUESTION });
    expect(dialog).toHaveTextContent(
      "1 person is in it, waiting for their next email. Removing or moving emails changes which email they get next. 1 person who had finished would start getting emails again. That count is from when you pressed Save. If more have finished since, you are asked again.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    expect(state.calls[1].args).toMatchObject({
      steps: [{ templateId: "t2" }, { templateId: "t1" }, { templateId: "t1" }],
      peopleShown: { moved: 1, returning: 1, more: false },
    });
    expect(state.calls[1].args).not.toHaveProperty("peopleKnown");
  });

  it("more people come into it while the question is open: it says the larger number, which is what Save anyway answers for", async () => {
    const view = await refusedWith(peopleInIt(1));
    const dialog = () => screen.getByRole("alertdialog", { name: QUESTION });
    expect(dialog()).toHaveTextContent("1 person is in it, waiting for their next email.");
    state.people = three;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(dialog()).toHaveTextContent("3 people are in it, each waiting for their next email.");
    // Fewer since: the number asked about stays.
    state.people = { ...nobody, counts: { ...nobody.counts, in: 1 } };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(dialog()).toHaveTextContent("1 person is in it, waiting for their next email.");
    state.people = three;
    await act(async () => view.rerender(<CampaignPage params={params} />));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    expect(state.calls[1].args).toMatchObject({ peopleShown: { moved: 3, returning: 0, more: false } });
  });

  it("a text-message step (old data) with people in it: saving makes it an email, so even a new name asks first", async () => {
    state.campaign = { ...campaign, steps: [{ ...campaign.steps[0], channel: "sms" }, campaign.steps[1]] };
    state.templates = templates;
    state.people = three;
    await renderCampaign();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Renamed" } });
    await click("Save campaign");
    expect(screen.getByRole("alertdialog", { name: QUESTION })).toHaveTextContent("3 people are in it, each waiting for their next email.");
    expect(state.calls).toEqual([]);
  });

describe("a campaign while another workspace is open in another tab", () => {
  const HELD =
    "Another workspace is open now, so nothing on this page can be saved or changed. Anything you changed is still here. In the tab where you changed workspace, go back to the one this campaign is in: it all comes on again by itself.";
  const show = (view: ReturnType<typeof render>) => act(async () => view.rerender(<CampaignPage params={params} />));

  it("the page holds still as its own workspace had it: nothing of the other one shows, nothing can be saved, turned or deleted, and each says why", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = three;
    const view = await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    await click("Save campaign");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    Object.assign(state, { org: "o2", campaign: null, people: null });
    await show(view);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(HELD)).toHaveAttribute("role", "status");
    expect(screen.queryByText(GONE)).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "New buyer welcome" })).toBeInTheDocument();
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
    expect(screen.queryByText(/Their template/)).toBeNull();
    expect(screen.queryByText(/mailing address/i)).toBeNull();
    for (const name of ["Save campaign", "Turn on", "Find people to add", "Delete campaign"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
      expect(screen.getByRole("button", { name })).toHaveAccessibleDescription(HELD);
    }
    // The people stay as they were, and cannot be added to or changed.
    expect(screen.queryByLabelText("Add people: find them by name or email")).toBeNull();
    await act(async () => void fireEvent.submit(screen.getByLabelText("Name").closest("form")!));
    expect(state.calls).toEqual([]);
    Object.assign(state, { org: "o1", campaign, people: three });
    await show(view);
    expect(screen.queryByText(HELD)).toBeNull();
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
    expect(screen.getByRole("button", { name: "Turn on" })).toBeEnabled();
    expect(screen.getByLabelText("Add people: find them by name or email")).toBeInTheDocument();
    await click("Save campaign");
    expect(screen.getByRole("alertdialog", { name: "Save these changes to the emails?" })).toBeInTheDocument();
  });

  it("a new one refused because another workspace is open now: its words are said, and what was typed stays", async () => {
    state.templates = templates;
    render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Welcome" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "t1" } });
    state.failure = OTHER_WORKSPACE_REFUSAL();
    await click("Make campaign");
    expect(screen.getByRole("alert")).toHaveTextContent("Another workspace is open now, so this was not saved. What you wrote is still here.");
    expect(screen.getByLabelText("Name")).toHaveValue("Welcome");
    expect(state.calls[0].args).toMatchObject({ workspace: "o1" });
    expect(state.push).not.toHaveBeenCalled();
  });

  it("one saved here as a new campaign, then another workspace opened and back before it has answered: not taken as deleted, and no second one is made", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    const name = () => screen.getByLabelText("Name");
    fireEvent.change(name(), { target: { value: "Mine" } });
    // Deleted somewhere else, and saved here as a new one, with more typed while that was on its way.
    state.campaign = null;
    await show(view);
    const answer = heldBack();
    await click("Save as a new campaign");
    fireEvent.change(name(), { target: { value: "Mine 2" } });
    state.others = { c9: { ...campaign, _id: "c9", name: "Mine" } };
    await answer();
    await show(view);
    expect(callNames()).toEqual(["campaigns:create"]);
    // Not in the other workspace.
    Object.assign(state, { org: "o2", others: { c9: null } });
    await show(view);
    // Back, with its own answer still on the way.
    Object.assign(state, { org: "o1", others: { c9: undefined } });
    await show(view);
    expect(screen.queryByText(GONE)).toBeNull();
    expect(screen.queryByRole("button", { name: "Save as a new campaign" })).toBeNull();
    // Saved in that moment it goes onto the one it made, based on the copy kept, so the server refuses it if changed.
    await act(async () => void fireEvent.submit(name().closest("form")!));
    state.others = { c9: { ...campaign, _id: "c9", name: "Mine" } };
    await show(view);
    expect(screen.queryByText(GONE)).toBeNull();
    expect(callNames().filter((one) => one === "campaigns:create")).toHaveLength(1);
    expect(state.calls.slice(1)).toEqual([
      { name: "campaigns:update", args: expect.objectContaining({ id: "c9", name: "Mine 2", basedOn: campaignVersion({ ...campaign, _id: "c9", name: "Mine" } as never) }) },
    ]);
  });
});

  it("a changed wait says, before and after the save, what happens to people already waiting; not when nobody is", async () => {
    const line =
      "People who were waiting for an email when it was turned off keep the wait they had left. Everyone else gets the new wait, anyone added while it is off included.";
    const whileOn = "People already waiting for an email keep the wait they have. The new wait is for those who have not got that far.";
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    const view = await renderCampaign();
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "5" } });
    expect(screen.queryByText(line)).toBeNull();
    state.people = { ...nobody, counts: { ...nobody.counts, in: 1 } };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.getByText(line)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    expect(await screen.findByText(`Saved. ${line} Next: turn it on. Nobody is emailed until you do.`)).toBeInTheDocument();
    view.unmount();
    state.campaign = { ...campaign, isActive: true };
    await renderCampaign();
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "5" } });
    expect(screen.getByText(whileOn)).toBeInTheDocument();
    expect(screen.queryByText(line)).toBeNull();
  });
});

describe("a campaign's people", () => {
  const row = (fields: Record<string, unknown>) => ({
    _id: "e1", contactId: "k1", name: "Ana Ruiz", email: "ana@example.test", state: "in", emailNumber: 2,
    nextActionAt: Date.UTC(2026, 11, 8, 13, 0), enrolledAt: 1, problem: null, triedAgain: null, unsettled: false, heldUntil: null, unconfirmed: [],
    ...fields,
  });
  // Friday 4 December 2026, after that morning's send. Only the date is fixed: the screen's own waits are real.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T18:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const people = {
    rows: [
      row({}),
      row({ _id: "e2", contactId: "k2", name: "Bo Lee", problem: "no_email", emailNumber: 1 }),
      row({ _id: "e3", contactId: "k3", name: "Cy Park", state: "paused", emailNumber: 2 }),
      row({ _id: "e4", contactId: "k4", name: "Dee Fox", state: "finished", emailNumber: 3 }),
      row({ _id: "e5", contactId: "k5", name: null, email: null, state: "taken_out", emailNumber: 1 }),
    ],
    counts: { in: 2, paused: 1, finished: 1, taken_out: 1, unsubscribed: 0 },
    waiting: { no_email: 1 },
    complete: true,
    more: false,
  };

  it("says where each person stands and what happens next, with counts and who is waiting", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = people;
    await renderCampaign();
    const items = within(screen.getByRole("list", { name: "People in this campaign" })).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      // Each with the name of the email it is about, as the campaign stands.
      expect.stringContaining("Ana RuizEmail 2, “Market update”, goes the morning of Tue, Dec 8"),
      expect.stringContaining("Bo LeeWaiting for email 1, “Welcome”, which would go the morning of Tue, Dec 8: no email address"),
      expect.stringContaining("Cy ParkPaused before email 2, “Market update”"),
      expect.stringContaining("Dee FoxHad every email"),
      // No name: the record does not keep which email it stopped before, and the emails may have been moved since.
      expect.stringContaining("A deleted contactTaken out before email 1"),
    ]);
    // Pause, Resume and Take out are big enough to tap.
    for (const name of ["Pause Ana Ruiz", "Resume Cy Park", "Take out Ana Ruiz", "Take out Cy Park"]) {
      expect(screen.getByRole("button", { name }).className).toMatch(/(^| )min-h-10( |$)/);
    }
    expect(within(items[0]).getByRole("link", { name: "Ana Ruiz" })).toHaveAttribute("href", "/dashboard/contacts/k1");
    expect(screen.getByText("1 getting the emails · 1 waiting · 1 paused · 1 had every email · 1 taken out")).toBeInTheDocument();
    expect(screen.getByText("Waiting: no email address (1). Their emails are not sent until that changes.")).toBeInTheDocument();
  });

  it("while another workspace is open the list holds still: its dates are worked out from this workspace's templates, and a take-out question open then closes", async () => {
    // Both emails from a template that can be filled in, so each has its date.
    const both = { ...campaign, isActive: true, steps: [campaign.steps[0], { ...campaign.steps[1], templateId: "t1" }] };
    state.campaign = both;
    state.templates = templates;
    state.people = { ...people, rows: [row({ emailNumber: 1 })], counts: { in: 1, paused: 0, finished: 0, taken_out: 0, unsubscribed: 0 }, waiting: {} };
    const view = await renderCampaign();
    // What each row says, not its buttons, which go while nothing can be changed.
    const list = () =>
      Array.from(screen.getByRole("list", { name: "People in this campaign" }).querySelectorAll("li p"))
        .map((line) => line.textContent)
        .join(" | ");
    const before = list();
    // Email 2's date is there only because this workspace has its template.
    expect(before).toContain("Then email 2:");
    fireEvent.click(screen.getByRole("button", { name: "Take out Ana Ruiz" }));
    expect(screen.getByRole("alertdialog", { name: "Take Ana Ruiz out of this campaign?" })).toBeInTheDocument();
    Object.assign(state, { org: "o2", campaign: null, people: null });
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(list()).toBe(before);
    expect(screen.queryByRole("button", { name: "Take out Ana Ruiz" })).toBeNull();
    expect(callNames()).toEqual([]);
    Object.assign(state, { org: "o1", campaign: both, people: { ...people, rows: [row({ emailNumber: 1 })], waiting: {} } });
    await act(async () => view.rerender(<CampaignPage params={params} />));
    fireEvent.click(screen.getByRole("button", { name: "Take out Ana Ruiz" }));
    expect(screen.getByRole("alertdialog", { name: "Take Ana Ruiz out of this campaign?" })).toBeInTheDocument();
  });

  it("someone who unsubscribed is counted as that, never as getting the emails; past the rows there are, nobody is said to be getting them", () => {
    const two = { ...people, rows: [row({}), row({ _id: "e2", problem: "unsubscribed" })], counts: { in: 2, paused: 0, finished: 0, taken_out: 0, unsubscribed: 1 } };
    expect(countLine(two as never, true)).toBe("1 getting the emails · 2 unsubscribed");
    expect(countLine(two as never, false)).toBe("1 in it · 2 unsubscribed");
    expect(countLine({ ...two, counts: { ...two.counts, in: 850 }, more: true } as never, true)).toBe("850 in it · 1 unsubscribed");
  });

  it("paused people are counted as in it, never as if they had left", () => {
    const some = { ...people, rows: [row({}), row({ _id: "e2", state: "paused" })], counts: { in: 1, paused: 1, finished: 0, taken_out: 0, unsubscribed: 0 } };
    expect(countLine(some as never, false)).toBe("2 in it (1 paused)");
    expect(countLine({ ...some, counts: { ...some.counts, in: 0 } } as never, false)).toBe("1 in it (1 paused)");
    expect(countLine({ ...some, counts: { ...some.counts, in: 850, paused: 3 }, more: true } as never, true)).toBe("853 in it (3 paused)");
    // Sending: paused is its own part beside those getting the emails, who are not the paused ones.
    expect(countLine(some as never, true)).toBe("1 getting the emails · 1 paused");
  });

  it("someone paused who unsubscribed reads and counts as unsubscribed, and can only be taken out", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = {
      ...people, waiting: {}, counts: { in: 0, paused: 2, finished: 0, taken_out: 0, unsubscribed: 0 },
      rows: [row({ state: "paused", problem: "unsubscribed" }), row({ _id: "e2", contactId: "k2", name: "Bo Lee", state: "paused" })],
    };
    await renderCampaign();
    expect(screen.getByText("1 paused · 1 unsubscribed")).toBeInTheDocument();
    const [ana, bo] = within(screen.getByRole("list", { name: "People in this campaign" })).getAllByRole("listitem");
    expect(ana).toHaveTextContent("Unsubscribed: they get no more of these emails");
    expect(ana).not.toHaveTextContent("Paused");
    expect(within(ana).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Take out Ana Ruiz"]);
    expect(within(bo).getByRole("button", { name: "Resume Bo Lee" })).toHaveTextContent("Resume");
  });

  it("gives each email still to come its date, by the waits; stops where an email would wait; none when nothing is certain", () => {
    const steps = [0, 4, 3, 1].map((delayDays, at) => ({ delayDays, templateId: at === 3 ? "bad" : "good", channel: "email" }));
    const goes = (step: { templateId: string }) => step.templateId === "good";
    const dates = (fields: Record<string, unknown>, on = true) =>
      emailDates(row(fields) as never, steps, on, goes).map(({ email, date }) => `${email}: ${date}`);
    expect(dates({ emailNumber: 1, nextActionAt: Date.UTC(2026, 11, 4, 17) })).toEqual(["1: Sat, Dec 5", "2: Wed, Dec 9", "3: Sat, Dec 12"]);
    // Overdue: it goes tomorrow, and the rest count from then.
    expect(dates({ nextActionAt: Date.UTC(2026, 11, 1) })).toEqual(["2: Sat, Dec 5", "3: Tue, Dec 8"]);
    expect(dates({}, false)).toEqual([]);
    for (const none of [{ problem: "unsubscribed" }, { unsettled: true }, { state: "paused" }, { nextActionAt: null }, { heldUntil: Date.UTC(2026, 11, 4, 19) }]) {
      expect(dates(none)).toEqual([]);
    }
  });

  it("the dates are on each person's row, and on the emails when one person is waiting for them", async () => {
    const good = [templates[0], { ...templates[1], cannotFill: [] }];
    state.campaign = { ...campaign, isActive: true };
    state.templates = good;
    state.people = { ...nobody, rows: [row({ emailNumber: 1 })], counts: { ...nobody.counts, in: 1 } };
    const view = await renderCampaign();
    const person = () => within(screen.getByRole("list", { name: "People in this campaign" })).getAllByRole("listitem")[0];
    expect(person()).toHaveTextContent("Email 1, “Welcome”, goes the morning of Tue, Dec 8Then email 2: Fri, Dec 11");
    expect(screen.getByText("Ana Ruiz gets it Tue, Dec 8")).toBeInTheDocument();
    expect(screen.getByText("Ana Ruiz gets it Fri, Dec 11")).toBeInTheDocument();
    // A wait typed and not saved makes no dates on the emails.
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "9" } });
    expect(screen.queryByText(/gets it/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "3" } });
    state.people = { ...nobody, rows: [row({ emailNumber: 1 }), row({ _id: "e2", name: "Bo Lee" })], counts: { ...nobody.counts, in: 2 } };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.queryByText(/gets it/)).toBeNull();
  });

  it("a row never promises a morning that has passed, nor one on which nothing would go", () => {
    const says = (fields: Record<string, unknown>, on = true) => personWords(row(fields) as never, on);
    const at = (when: string) => Date.parse(when);
    // Due days ago (let go on late, or a run that did not get to them): the next send is tomorrow's.
    expect(says({ nextActionAt: at("2026-12-01T13:00:00Z") })).toBe("Email 2 goes the morning of Sat, Dec 5");
    expect(says({ nextActionAt: at("2026-12-04T13:00:00Z") })).toBe("Email 2 goes the morning of Sat, Dec 5");
    // The year, when it is not this one.
    expect(says({ nextActionAt: at("2027-01-04T13:00:00Z") })).toBe("Email 2 goes the morning of Mon, Jan 4, 2027");
    expect(sendMorning(at("2026-12-31T13:00:00Z"))).toBe("Thu, Dec 31");
    // Every reason the server can give has words, after which email is next and the morning it would go, the one the
    // sender uses once the reason is gone (overdue: tomorrow's, as for anyone).
    const next = "Waiting for email 2, which would go the morning of Tue, Dec 8";
    expect(says({ problem: "email_not_set_up" })).toBe(`${next}: the email service is not connected`);
    expect(says({ problem: "template_missing" })).toBe(`${next}: the template of their next email was deleted`);
    expect(says({ problem: "cannot_fill" })).toBe(`${next}: the template of their next email uses a field that cannot be filled in`);
    expect(says({ problem: "text_step" })).toBe(`${next}: their next step is a text message, which campaigns do not send`);
    expect(says({ problem: "too_long" })).toBe(`${next}: their next email was too long to send when last tried; it goes once its template is shorter`);
    expect(says({ problem: "not_set_up" })).toBe(`${next}: the email service did not accept emails from your account when last tried`);
    expect(says({ problem: "no_email", nextActionAt: at("2026-12-01T13:00:00Z") })).toBe("Waiting for email 2, which would go the morning of Sat, Dec 5: no email address");
    // No date known: which email, and why.
    expect(says({ problem: "email_not_set_up", nextActionAt: null })).toBe("Waiting for email 2: the email service is not connected");
    expect(says({ problem: "unsubscribed" })).toBe("Unsubscribed: they get no more of these emails");
    // Off: the workspace's problem is the notice's; the person's own still shows; no date, as none is known until it is on.
    expect(says({ problem: "email_not_set_up" }, false)).toBe("Waiting for email 2: the campaign is off");
    expect(says({ problem: "no_email" }, false)).toBe("Waiting for email 2: no email address");
    // Tried and not gone, being tried again, and never known.
    expect(says({ triedAgain: "refused" })).toBe("Email 2 did not go: the email service refused it. It is tried again the morning of Tue, Dec 8");
    expect(says({ state: "paused", triedAgain: "refused" })).toBe("Paused before email 2: the email service refused it");
    const open = "Email 1 is not confirmed yet: it may or may not have gone. It is never sent twice";
    expect(says({ emailNumber: 1, unsettled: true })).toBe(open);
    expect(says({ emailNumber: 1, unsettled: true, problem: "no_email" })).toBe(open);
    expect(says({ emailNumber: 1, unsettled: true }, false)).toBe(open);
    expect(says({ emailNumber: 1, unsettled: true, state: "paused" })).toBe(`Paused. ${open}`);
    // Held back this morning; the moment it goes on has passed (it is now 18:00 UTC): tomorrow, as for anyone.
    const due = at("2026-12-04T13:00:00Z");
    const held = "Held: the email service did not answer this morning. It is tried again within the hour";
    expect(says({ nextActionAt: due, heldUntil: at("2026-12-04T18:40:00Z") })).toBe(held);
    expect(says({ nextActionAt: due, heldUntil: at("2026-12-04T18:40:00Z"), unconfirmed: [1] })).toBe(`${held}. Email 1 could not be confirmed as sent`);
    expect(says({ nextActionAt: due, heldUntil: at("2026-12-04T17:59:00Z") })).toBe("Email 2 goes the morning of Sat, Dec 5");
    expect(says({ unconfirmed: [1] })).toBe("Email 2 goes the morning of Tue, Dec 8. Email 1 could not be confirmed as sent");
    expect(says({ state: "finished", emailNumber: 5, unconfirmed: [1, 2, 4] })).toBe("Finished. Emails 1, 2 and 4 could not be confirmed as sent");
  });

  it("near the top, a button goes down to the people, with as many as the list says are in it", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      state.campaign = campaign;
      state.templates = templates;
      state.people = people;
      const view = await renderCampaign();
      // In it: running or paused.
      const go = screen.getByRole("button", { name: "People in this campaign (3)" });
      // Not a "#" link, which would leave an entry of this page behind Back.
      expect(screen.queryByRole("link", { name: /^People in this campaign/ })).toBeNull();
      // Before the emails, so a phone reaches it without scrolling past them.
      expect(go.compareDocumentPosition(screen.getByLabelText("Template for email 1")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.click(go);
      const heading = screen.getByRole("heading", { name: "People in this campaign" });
      expect(scrolled.mock.contexts.at(-1)).toBe(heading);
      expect(heading).toHaveFocus();
      // Someone unsubscribed whose record still runs is counted as the list counts them: unsubscribed, not in it.
      state.people = { ...people, rows: people.rows.map((one) => (one._id === "e2" ? { ...one, problem: "unsubscribed" } : one)), waiting: {} };
      await act(async () => view.rerender(<CampaignPage params={params} />));
      expect(screen.getByRole("button", { name: "People in this campaign (2)" })).toBeInTheDocument();
      expect(screen.getByText(/^2 in it \(1 paused\) · .*1 unsubscribed/)).toBeInTheDocument();
      state.people = { ...people, complete: false, more: true };
      await act(async () => view.rerender(<CampaignPage params={params} />));
      expect(screen.getByRole("button", { name: "People in this campaign (more than 3)" })).toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("in a campaign that is off, the counts say who is in it, not who is getting the emails", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = { ...people, rows: [row({})], counts: { in: 3, paused: 0, finished: 0, taken_out: 0, unsubscribed: 0 }, waiting: {} };
    await renderCampaign();
    expect(screen.getByText("3 in it")).toBeInTheDocument();
  });

  it("while looking, with a full list, and with nobody found, the search says so", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = { ...people, rows: [] };
    const { rerender } = await renderCampaign();
    fireEvent.change(screen.getByLabelText("Add people: find them by name or email"), { target: { value: "An" } });
    expect(screen.getByText("Looking…")).toBeInTheDocument();
    const again = async () => act(async () => rerender(<CampaignPage params={params} />));
    // Asked once the typing stops, not at every letter.
    expect(state.asked).toBe("skip");
    await waitFor(() => expect(state.asked).toEqual({ campaignId: "c1", search: "An" }));
    state.found = { people: Array.from({ length: 50 }, (_, at) => find(`f${at}`, `Ann ${at}`)), more: true };
    await again();
    expect(screen.getByText("Showing the first 50. Once you add some, the next ones come up; or type more of the name.")).toBeInTheDocument();
    state.found = { people: [], more: false };
    await again();
    expect(screen.getByText("Nobody else matches “An”. People already in this campaign are not shown here.")).toBeInTheDocument();
    // A way on: where a new person is added, with no contact form here.
    expect(screen.getByText(/^Not in your contacts yet\?/)).toHaveTextContent(
      "Not in your contacts yet? Add them in Contacts, then come back here to add them to this campaign.",
    );
    expect(screen.getByRole("link", { name: "Add them in Contacts" })).toHaveAttribute("href", "/dashboard/contacts");
  });

  it("under the search box, says when someone added now gets their first email, as the campaign stands", async () => {
    const hint = () => screen.getByLabelText("Add people: find them by name or email");
    const cases: Array<[boolean, string[] | undefined, string]> = [
      [false, [], " The campaign is off: nobody you add is emailed until you turn it on, and their wait for the first email starts then."],
      [false, ["email_not_set_up"], " The campaign is off: nobody you add is emailed until you turn it on, and their wait for the first email starts then."],
      [true, ["email_not_set_up"], " Nothing can be sent yet: the top of this page says what is missing. Nobody you add is emailed before that is done."],
      [true, undefined, ""],
      [true, [], " Their first email goes at the first morning's send after you add them, unless it waits longer."],
    ];
    for (const [isActive, problems, line] of cases) {
      Object.assign(state, { campaign: { ...campaign, isActive }, templates, people: nobody, problems });
      const view = await renderCampaign();
      expect(hint()).toHaveAccessibleDescription(`For example: Ana, or ana@example.com.${line}`);
      view.unmount();
    }
  });

  it("more than a few found by name are asked about too, with the number; people found for something typed before are never picked", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = nobody;
    state.found = { people: Array.from({ length: 6 }, (_, at) => find(`k${at}`, `Ann ${at}`)), more: false };
    await renderCampaign();
    const box = screen.getByLabelText("Add people: find them by name or email");
    fireEvent.change(box, { target: { value: "Ann" } });
    fireEvent.click(await screen.findByRole("button", { name: "Pick all 6 who can be added" }));
    fireEvent.click(screen.getByRole("button", { name: "Add 6 people" }));
    const dialog = screen.getByRole("alertdialog", { name: "Add 6 people?" });
    expect(dialog).toHaveTextContent("Each of them gets every email in this campaign, starting with the first. The first email goes at the next morning's send, unless it waits longer.");
    expect(state.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    // Five are added without asking.
    fireEvent.click(screen.getByLabelText(/Ann 5/));
    fireEvent.click(screen.getByRole("button", { name: "Add 5 people" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    fireEvent.change(box, { target: { value: "Anna" } });
    expect(screen.queryByRole("button", { name: /^Pick all/ })).toBeNull();
    expect(screen.getByText("Looking…")).toBeInTheDocument();
  });

  const find = (_id: string, name: string, fields: Record<string, unknown> = {}) => ({
    _id, name, email: `${_id}@example.test`, problem: null, before: false, ...fields,
  });

  it("by tag: picks everyone who can be added, never someone who was in it before, and asks with the number first", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = nobody;
    state.addResult = { added: 2, refused: [] };
    state.found = { people: [find("k1", "Ana Ruiz"), find("k2", "Bo Lee", { before: true }), find("k3", "Cy Park", { problem: "stopped" }), find("k4", "Dee Fox")], more: false };
    const view = await renderCampaign();
    const tag = screen.getByLabelText("Or by tag");
    // Only tags someone has.
    expect(within(tag).getAllByRole("option").map((option) => option.textContent)).toEqual(["Any tag", "Buyer (37)"]);
    fireEvent.change(tag, { target: { value: "Buyer" } });
    expect(state.asked).toEqual({ campaignId: "c1", tag: "Buyer" });
    expect(screen.getByLabelText(/Bo Lee/)).toHaveAccessibleDescription("Was in this campaign before.");
    expect(screen.getByText("1 person was in this campaign before. To send it to them again from the first email, tick them yourself.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pick all 2 who can be added" }));
    expect(screen.getByLabelText(/Ana Ruiz/)).toBeChecked();
    expect(screen.getByLabelText(/Bo Lee/)).not.toBeChecked();
    expect(screen.getByLabelText(/Cy Park/)).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Add 2 people" }));
    const dialog = screen.getByRole("alertdialog", { name: "Add 2 people tagged Buyer?" });
    expect(dialog).toHaveTextContent(
      "Each of them gets every email in this campaign, starting with the first. It is off now, so nobody is emailed until you turn it on.",
    );
    expect(state.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 2 people" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "enrollments:enrollMany", args: { campaignId: "c1", contactIds: ["k1", "k4"] } }]));
    // Said in the page, where it stays; the search is cleared, so nothing reads as "nobody found" after it.
    expect(await screen.findByText("Added 2 people. Next: turn the campaign on.")).toHaveAttribute("role", "status");
    expect(tag).toHaveValue("");
    expect(screen.getByLabelText("Add people: find them by name or email")).toHaveValue("");
    expect(screen.queryByText(/^Nobody else/)).toBeNull();
    expect(screen.queryByText(/^Not in your contacts yet/)).toBeNull();
    state.found = { people: [find("k2", "Bo Lee", { before: true })], more: false };
    await act(async () => view.rerender(<CampaignPage params={params} />));
    expect(screen.queryByLabelText(/Ana Ruiz/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Pick/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Add people" })).toBeDisabled();
    // A new search: the line is done with.
    fireEvent.change(screen.getByLabelText("Add people: find them by name or email"), { target: { value: "Bo" } });
    expect(screen.queryByText(/^Added 2 people/)).toBeNull();
  });

  it("in a campaign that is off, the people still in it say so", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = { ...people, rows: [row({})] };
    await renderCampaign();
    expect(screen.getByText("Waiting for email 2, “Market update”: the campaign is off")).toBeInTheDocument();
  });

  it("a person's line names their next email only where it is known; without it the words are as before", () => {
    const named = (n: number) => (n === 2 ? "Market update" : undefined);
    expect(personWords(row({}) as never, true, named)).toBe("Email 2, “Market update”, goes the morning of Tue, Dec 8");
    expect(personWords(row({ problem: "no_email" }) as never, true, named)).toBe(
      "Waiting for email 2, “Market update”, which would go the morning of Tue, Dec 8: no email address",
    );
    expect(personWords(row({ nextActionAt: null }) as never, true, named)).toBe("Email 2, “Market update”, is next");
    expect(personWords(row({ triedAgain: "busy" }) as never, true, named)).toBe(
      "Email 2, “Market update”, did not go: the email service was too busy. It is tried again the morning of Tue, Dec 8",
    );
    // A deleted template, or a step the campaign no longer has: no name.
    expect(personWords(row({ emailNumber: 3 }) as never, true, named)).toBe("Email 3 goes the morning of Tue, Dec 8");
    // Paused: the email they get on going on, as the campaign stands, so named.
    expect(personWords(row({ state: "paused" }) as never, true, named)).toBe("Paused before email 2, “Market update”");
    // Taken out: never named, whatever the campaign holds now.
    expect(personWords(row({ state: "taken_out" }) as never, true, named)).toBe("Taken out before email 2");
  });

  it("someone taken out before email 2, with the emails then put in another order: their line names no email they already had", async () => {
    // Ana had “Welcome” and was taken out before “Market update”; the order is now the other way round.
    state.campaign = { ...campaign, steps: [campaign.steps[1], campaign.steps[0]] };
    state.templates = templates;
    state.people = { ...nobody, rows: [row({ state: "taken_out", emailNumber: 2 })], counts: { ...nobody.counts, taken_out: 1 } };
    await renderCampaign();
    const line = within(screen.getByRole("list", { name: "People in this campaign" })).getByRole("listitem");
    expect(line).toHaveTextContent("Ana RuizTaken out before email 2");
    expect(line).not.toHaveTextContent("Welcome");
  });

  it("pause and resume act at once; take out asks first", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = people;
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Pause Ana Ruiz" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "enrollments:pause", args: { id: "e1" } }]));
    fireEvent.click(screen.getByRole("button", { name: "Resume Cy Park" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    expect(state.calls[1]).toEqual({ name: "enrollments:resume", args: { id: "e3" } });
    expect(state.toast.success).toHaveBeenCalledWith("Resumed Cy Park: email 2 is next.");
    expect(screen.queryByRole("button", { name: "Take out Dee Fox" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Take out Bo Lee" }));
    const dialog = screen.getByRole("alertdialog", { name: "Take Bo Lee out of this campaign?" });
    expect(dialog).toHaveTextContent("They get no more of its emails. Adding them again later starts from the first email.");
    expect(state.calls).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "Take out" }));
    await waitFor(() => expect(state.calls[2]).toEqual({ name: "enrollments:cancel", args: { id: "e2" } }));
  });

  it("someone who may not edit sees the people but cannot add or change them", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = people;
    state.role = "assistant";
    await renderCampaign();
    expect(screen.getByText("Bo Lee")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Add people/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Pause|Take out|go on/i })).toBeNull();
    expect(screen.queryByLabelText("Or by tag")).toBeNull();
  });

  it("add people: found by name, those who cannot be added say why, the rest are added and any refused are listed", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = { ...people, rows: [] };
    state.found = {
      people: [
        find("k1", "Ana Ruiz"),
        find("k6", "Ann Noemail", { email: null, problem: "no_email" }),
        find("k7", "Anton Gone", { problem: "unsubscribed" }),
        find("k8", "Anya Bounce"),
      ],
      more: false,
    };
    state.addResult = { added: 1, refused: [{ contactId: "k8", name: "Anya Bounce", problem: "bounced" }] };
    const { container } = await renderCampaign();
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Add people" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add people" })).toHaveAccessibleDescription("Tick the people to add first.");
    fireEvent.change(screen.getByLabelText("Add people: find them by name or email"), { target: { value: "An" } });
    expect(await screen.findByLabelText(/Ann Noemail/)).toBeDisabled();
    expect(screen.getByLabelText(/Ann Noemail/)).toHaveAccessibleDescription("Cannot be added: has no email address.");
    expect(screen.getByLabelText(/Anton Gone/)).toHaveAccessibleDescription("Cannot be added: unsubscribed from your emails.");
    fireEvent.click(screen.getByLabelText(/Ana Ruiz/));
    fireEvent.click(screen.getByLabelText(/Anya Bounce/));
    fireEvent.click(screen.getByRole("button", { name: "Add 2 people" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "enrollments:enrollMany", args: { campaignId: "c1", contactIds: ["k1", "k8"] } }]));
    expect(await screen.findByText("Added 1 person.")).toHaveAttribute("role", "status");
    expect(await screen.findByText("Anya Bounce has an email address that bounced.")).toBeInTheDocument();
  });
});

describe("the campaigns list past the most there can be (old data)", () => {
  it("says only the newest are shown, and New campaign's reason has no wrong number", () => {
    state.campaigns = Array.from({ length: 201 }, (_, at) => ({ ...campaign, _id: `c${at}` }));
    render(<CampaignsPage />);
    expect(within(screen.getByRole("list", { name: "Campaigns" })).getAllByRole("listitem")).toHaveLength(200);
    expect(screen.getByText("Only your newest 200 campaigns are shown here. Delete ones you no longer use to see the older ones.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New campaign" })).toHaveAccessibleDescription(
      "You have more campaigns than there can be now. Delete ones you no longer use to add another.",
    );
  });
});
