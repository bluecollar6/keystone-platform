import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import CampaignsPage from "@/app/(dashboard)/dashboard/campaigns/page";
import NewCampaignPage from "@/app/(dashboard)/dashboard/campaigns/new/page";
import CampaignPage from "@/app/(dashboard)/dashboard/campaigns/[id]/page";
import { personWords, sendMorning } from "@/components/dashboard/campaign-people";
import { CAMPAIGN_CHANGED_WHILE_SAVING, SEND_TIME_LINE, campaignVersion } from "../../convex/lib/campaignText";

const state = vi.hoisted(() => ({
  campaigns: undefined as unknown,
  campaign: undefined as unknown,
  templates: [] as unknown[],
  problem: null as string | null,
  role: "owner",
  failure: null as Error | null,
  calls: [] as Array<{ name: string; args: unknown }>,
  people: undefined as unknown,
  found: undefined as unknown,
  removeDone: true,
  addResult: { added: 0, refused: [] } as unknown,
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    return async (args: unknown) => {
      state.calls.push({ name, args });
      if (state.failure) throw state.failure;
      if (name === "campaigns:create") return "c9";
      if (name === "campaigns:remove") return { done: state.removeDone };
      if (name === "enrollments:enrollMany") return state.addResult;
      return null;
    };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "campaigns:list") return state.campaigns;
    if (name === "campaigns:get") return state.campaign;
    if (name === "campaigns:sendingProblem") return state.problem;
    if (name === "templates:list") return { templates: state.templates, full: false, usedInComplete: true };
    if (name === "enrollments:people") return state.people;
    if (name === "contacts:list") return state.found;
    return undefined;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(state, {
    campaigns: undefined, campaign: undefined, templates: [], problem: null, role: "owner", failure: null, calls: [],
    people: undefined, found: undefined, removeDone: true, addResult: { added: 0, refused: [] },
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
const WRAPPED = (message: string) => new Error(`[CONVEX M(campaigns:x)] Server Error\nUncaught Error: ${message}\n    at handler (../convex/campaigns.ts:1:1)`);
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

  it("says plainly at the top when nothing can be sent yet", () => {
    state.campaigns = [];
    state.problem = "email_not_set_up";
    render(<CampaignsPage />);
    expect(screen.getByText(
      "Emails cannot be sent yet: the email service is not connected. You can build campaigns and add people now; nothing is sent until it is.",
    )).toBeInTheDocument();
  });

  it("with no campaigns and no templates, says to write a template first", () => {
    state.campaigns = [];
    render(<CampaignsPage />);
    expect(screen.getByText("No campaigns yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Write a template" })).toHaveAttribute("href", "/dashboard/templates/new");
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
      "Write a template first: each email in a campaign is one of your templates. Write a template",
    );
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
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription("3 mornings after the email before");
    fireEvent.change(screen.getByLabelText("Template for email 2"), { target: { value: "t2" } });
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Make campaign" }));
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription(
      "A whole number of days, from 1 to 365. Wait a whole number of days, from 1 to 365.",
    );
    expect(state.calls).toEqual([]);
    fireEvent.change(screen.getByLabelText("Days to wait before email 2"), { target: { value: "1" } });
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription("The morning after the email before");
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
          },
        },
      ]),
    );
    expect(state.push).toHaveBeenCalledWith("/dashboard/campaigns/c9");
    expect(state.toast.success).toHaveBeenCalledWith("Campaign made. It is off: turn it on when you are ready.");
  });

  it("emails move and go with named buttons", () => {
    state.templates = templates;
    render(<NewCampaignPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 2"), { target: { value: "t2" } });
    expect(screen.getByRole("button", { name: "Move email 1 up" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Move email 2 up" }));
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t2");
    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("t1");
    expect(screen.queryByLabelText("Template for email 2")).toBeNull();
  });

  it("leaving with something typed asks first", () => {
    render(<NewCampaignPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Drip" } });
    fireEvent.click(screen.getByRole("link", { name: "Back to campaigns" }));
    expect(screen.getByRole("alertdialog", { name: "Leave with changes not saved?" })).toHaveTextContent(
      "What you changed in this campaign is lost if you leave now.",
    );
  });
});

describe("a campaign's page", () => {
  it("Off: says nobody is emailed; Turn on asks first, saying when emails go out and that nothing can be sent yet", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.problem = "email_not_set_up";
    await renderCampaign();
    expect(screen.getByRole("heading", { level: 2, name: "Off" })).toBeInTheDocument();
    expect(screen.getByText("Nobody is emailed. People in it wait where they are, and go on when it is turned on.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    const dialog = screen.getByRole("alertdialog", { name: "Turn on “New buyer welcome”?" });
    expect(dialog).toHaveTextContent(SEND_TIME_LINE);
    expect(dialog).toHaveTextContent("Emails cannot be sent yet: the email service is not connected.");
    expect(state.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "campaigns:toggleActive", args: { id: "c1", on: true } }]));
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

  it("delete asks first; a refusal is shown and nothing moves", async () => {
    state.campaign = campaign;
    state.templates = templates;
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
    expect(screen.getByText("3 mornings after the email before")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toEqual([]);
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
    expect(screen.getByLabelText("Days to wait before email 2")).toHaveAccessibleDescription(
      "The morning after the email before (a wait of 0 days is sent as 1) Wait a whole number of days, from 1 to 365.",
    );
  });

  it("moving or removing an email while people are part-way asks first; adding one at the end does not", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = {
      rows: [], counts: { in: 2, paused: 1, finished: 0, taken_out: 0, unsubscribed: 0 }, waiting: {}, complete: true, more: false,
    };
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("Campaign saved"));
    expect(state.calls).toHaveLength(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Remove email 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save campaign" }));
    const dialog = screen.getByRole("alertdialog", { name: "Save these changes to the emails?" });
    expect(dialog).toHaveTextContent("3 people are part-way through. Removing or moving emails changes which email they get next.");
    expect(state.calls).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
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
      expect.stringContaining("Ana RuizEmail 2 goes the morning of Tue, Dec 8"),
      expect.stringContaining("Bo LeeWaiting: no email address"),
      expect.stringContaining("Cy ParkPaused before email 2"),
      expect.stringContaining("Dee FoxHad every email"),
      expect.stringContaining("A deleted contactTaken out before email 1"),
    ]);
    expect(within(items[0]).getByRole("link", { name: "Ana Ruiz" })).toHaveAttribute("href", "/dashboard/contacts/k1");
    expect(screen.getByText("2 getting the emails · 1 paused · 1 had every email · 1 taken out")).toBeInTheDocument();
    expect(screen.getByText("Waiting: no email address (1). Their emails are not sent until that changes.")).toBeInTheDocument();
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
    // Every reason the server can give has words, and none of them a date.
    expect(says({ problem: "email_not_set_up" })).toBe("Waiting: the email service is not connected");
    expect(says({ problem: "template_missing" })).toBe("Waiting: the template of their next email was deleted");
    expect(says({ problem: "cannot_fill" })).toBe("Waiting: the template of their next email uses a field that cannot be filled in");
    expect(says({ problem: "text_step" })).toBe("Waiting: their next step is a text message, which campaigns do not send");
    expect(says({ problem: "too_long" })).toBe("Waiting: their next email was too long to send when last tried; it goes once its template is shorter");
    expect(says({ problem: "not_set_up" })).toBe("Waiting: the email service did not accept emails from your account when last tried");
    expect(says({ problem: "unsubscribed" })).toBe("Unsubscribed: they get no more of these emails");
    // Off: the workspace's problem is the notice's; the person's own still shows.
    expect(says({ problem: "email_not_set_up" }, false)).toBe("Waiting for email 2: the campaign is off");
    expect(says({ problem: "no_email" }, false)).toBe("Waiting: no email address");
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

  it("in a campaign that is off, the counts say who is in it, not who is getting the emails", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = { ...people, counts: { in: 3, paused: 0, finished: 0, taken_out: 0, unsubscribed: 0 }, waiting: {} };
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
    state.found = Array.from({ length: 20 }, (_, at) => ({ _id: `f${at}`, primaryName: `Ann ${at}`, primaryEmail: `a${at}@example.test` }));
    await again();
    expect(screen.getByText("Showing the first 20 matches. Type more of the name to find someone else.")).toBeInTheDocument();
    state.found = [];
    await again();
    expect(screen.getByText("Nobody matches “An”.")).toBeInTheDocument();
  });

  it("in a campaign that is off, the people still in it say so", async () => {
    state.campaign = campaign;
    state.templates = templates;
    state.people = { ...people, rows: [row({})] };
    await renderCampaign();
    expect(screen.getByText("Waiting for email 2: the campaign is off")).toBeInTheDocument();
  });

  it("pause and let go on act at once; take out asks first", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = people;
    await renderCampaign();
    fireEvent.click(screen.getByRole("button", { name: "Pause Ana Ruiz" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "enrollments:pause", args: { id: "e1" } }]));
    fireEvent.click(screen.getByRole("button", { name: "Let go on: Cy Park" }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    expect(state.calls[1]).toEqual({ name: "enrollments:resume", args: { id: "e3" } });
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
  });

  it("add people: found by name, those who cannot be added say why, the rest are added and any refused are listed", async () => {
    state.campaign = { ...campaign, isActive: true };
    state.templates = templates;
    state.people = { ...people, rows: [] };
    state.found = [
      { _id: "k1", primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" },
      { _id: "k6", primaryName: "Ann Noemail" },
      { _id: "k7", primaryName: "Anton Gone", primaryEmail: "anton@example.test", unsubscribed: true },
      { _id: "k8", primaryName: "Anya Bounce", primaryEmail: "anya@example.test" },
    ];
    state.addResult = { added: 1, refused: [{ contactId: "k8", name: "Anya Bounce", problem: "bounced" }] };
    const { container } = await renderCampaign();
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Add people" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add people" })).toHaveAccessibleDescription("Tick the people to add first.");
    fireEvent.change(screen.getByLabelText("Add people: find them by name or email"), { target: { value: "An" } });
    expect(screen.getByLabelText(/Ann Noemail/)).toBeDisabled();
    expect(screen.getByLabelText(/Ann Noemail/)).toHaveAccessibleDescription("Cannot be added: has no email address.");
    expect(screen.getByLabelText(/Anton Gone/)).toHaveAccessibleDescription("Cannot be added: unsubscribed from your emails.");
    fireEvent.click(screen.getByLabelText(/Ana Ruiz/));
    fireEvent.click(screen.getByLabelText(/Anya Bounce/));
    fireEvent.click(screen.getByRole("button", { name: "Add 2 people" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "enrollments:enrollMany", args: { campaignId: "c1", contactIds: ["k1", "k8"] } }]));
    expect(state.toast.success).toHaveBeenCalledWith("Added 1 person.");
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
