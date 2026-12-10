import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import TeamPage from "@/app/(dashboard)/dashboard/settings/team/page";
import { ACCESS_CHOICES, OWNER_MEANS, TEAM_WORDS, signInProblem, teamFull, type TeamMember } from "../../convex/lib/team";

const DAY = 24 * 60 * 60 * 1000;
const state = vi.hoisted(() => ({
  me: "user_owner",
  people: undefined as unknown,
  invites: [] as unknown,
  /** Everything asked of either side, in order. */
  calls: [] as Array<[string, unknown]>,
  fail: {} as Record<string, unknown>,
  invitations: {} as Record<string, unknown>,
  memberships: {} as Record<string, unknown>,
  asked: undefined as unknown,
  most: 20,
  count: 4,
  toast: { success: vi.fn(), error: vi.fn() },
}));
const did = async (name: string, args: unknown) => {
  state.calls.push([name, args]);
  if (state.fail[name]) throw state.fail[name];
};
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: { id: state.me } }),
  useOrganization: (params: unknown) => {
    state.asked = params;
    return {
      organization: {
        maxAllowedMemberships: state.most,
        membersCount: state.count,
        inviteMember: (args: unknown) => did("clerk invite", args),
        updateMember: (args: unknown) => did("clerk role", args),
        removeMember: (args: unknown) => did("clerk remove", args),
      },
      invitations: state.invitations,
      memberships: state.memberships,
    };
  },
}));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => (args: unknown) => did(getFunctionName(ref), args),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    return getFunctionName(ref) === "users:list" ? state.people : state.invites;
  },
}));

const person = (id: string, name: string, role: TeamMember["role"], more: Partial<TeamMember> = {}): TeamMember => ({
  _id: `row_${id}`, clerkUserId: `user_${id}`, name, email: `${id}@example.test`, photo: null, role, unchosen: false, joinedAt: Date.UTC(2026, 10, 2, 17), ...more,
});
const list = (data: unknown[] = [], more = {}) => ({
  data, isFetching: false, isError: false, hasNextPage: false, fetchNext: vi.fn(), revalidate: vi.fn(async () => undefined), ...more,
});
const invitation = (email: string, role = "org:member", createdAt = new Date(Date.now() - DAY)) => ({
  id: `inv_${email}`, emailAddress: email, role, createdAt, revoke: () => did("clerk cancel", email),
});
const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
const choice = (label: string) => screen.getByRole("radio", { name: new RegExp(`^${label}`) });

beforeEach(() => {
  Object.assign(state, {
    me: "user_owner", invites: [], calls: [], fail: {}, invitations: list(), memberships: list(), most: 20, count: 4,
    people: [person("owner", "Olive", "owner"), person("admin", "Adam", "admin"), person("agent", "Zed", "agent"), person("viewer", "Vera", "assistant")],
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the list", () => {
  it("marks the owner, with nothing to change or remove, and says what each person can do", () => {
    render(<TeamPage />);
    expect(screen.getByText("4 people in this workspace.")).toBeInTheDocument();
    expect(within(row("Olive")).getByText(OWNER_MEANS)).toBeInTheDocument();
    expect(within(row("Olive")).queryByRole("button")).toBeNull();
    expect(within(row("Adam")).getByText("Admin")).toBeInTheDocument();
    expect(within(row("Zed")).getByText("Can edit")).toBeInTheDocument();
    expect(within(row("Vera")).getByText("Can only look")).toBeInTheDocument();
    expect(within(row("Zed")).getByRole("button", { name: "Change access for Zed" })).toBeInTheDocument();
    expect(within(row("Zed")).getByRole("button", { name: "Remove Zed" })).toBeInTheDocument();
  });

  it("says nothing about money, plans or seats", () => {
    const { container } = render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: "Invite someone" }));
    expect(container.textContent).not.toMatch(/\$|\bplan\b|\bseats?\b|upgrade|per month/i);
  });

  it.each(["user_agent", "user_viewer"])("is for looking only to %s, and the sign-in service is not asked for its lists", (me) => {
    Object.assign(state, { me, people: (state.people as TeamMember[]).map((one) => ({ ...one, email: null })) });
    render(<TeamPage />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Only the owner or an admin can invite people/)).toBeInTheDocument();
    expect(state.asked).toEqual({ invitations: undefined, memberships: undefined });
    expect(document.body.textContent).not.toContain("@");
  });

  it("an admin cannot change or remove themselves", () => {
    state.me = "user_admin";
    render(<TeamPage />);
    expect(within(row("Adam")).queryByRole("button")).toBeNull();
    expect(within(row("Zed")).getAllByRole("button")).toHaveLength(2);
  });

  it("shows someone who has joined but has no row here yet", () => {
    state.memberships = list([
      { id: "m1", publicUserData: { userId: "user_agent", firstName: "Zed" } },
      { id: "m2", publicUserData: { userId: "user_new", firstName: "Nia", lastName: "Cole", identifier: "nia@example.test" } },
    ]);
    render(<TeamPage />);
    expect(within(row("Nia Cole")).getByRole("status")).toHaveTextContent("Joined, still being set up.");
    expect(document.body.textContent).not.toContain("nia@example.test");
  });

  it("reads every page of the sign-in service's lists, and again when someone joins", async () => {
    const invitations = list([], { hasNextPage: true });
    state.invitations = invitations;
    const { rerender } = render(<TeamPage />);
    expect(invitations.fetchNext).toHaveBeenCalledTimes(1);
    expect(invitations.revalidate).not.toHaveBeenCalled();
    state.people = [...(state.people as TeamMember[]), person("new", "Nia", "agent")];
    rerender(<TeamPage />);
    await waitFor(() => expect(invitations.revalidate).toHaveBeenCalled());
  });
});

describe("inviting", () => {
  const openForm = () => {
    render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: "Invite someone" }));
  };
  const typeEmail = (value: string) => fireEvent.change(screen.getByLabelText("Their email address"), { target: { value } });
  const press = () => fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

  it.each([["Admin", "admin", "org:admin"], ["Can edit", "edit", "org:member"], ["Can only look", "look", "org:member"]])(
    "as '%s' keeps the choice first, then asks the sign-in service to send it",
    async (label, access, role) => {
      openForm();
      expect(screen.getByLabelText("Their email address")).not.toHaveAttribute("placeholder");
      for (const one of ACCESS_CHOICES) expect(screen.getByText(one.means)).toBeInTheDocument();
      typeEmail(" Nia@Example.test ");
      fireEvent.click(choice(label));
      press();
      await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("Invitation sent to nia@example.test."));
      expect(state.calls).toEqual([
        ["users:keepInvite", { email: "nia@example.test", access }],
        ["clerk invite", { emailAddress: "nia@example.test", role }],
      ]);
      expect((state.invitations as ReturnType<typeof list>).revalidate).toHaveBeenCalled();
      expect(screen.queryByLabelText("Their email address")).toBeNull();
    },
  );

  it("refuses a bad address, someone here, and someone already invited before asking anyone", () => {
    state.invitations = list([invitation("wren@example.test")]);
    openForm();
    for (const [email, words] of [["nope", TEAM_WORDS.badEmail], ["Agent@example.test", TEAM_WORDS.alreadyHere], ["Wren@example.test", TEAM_WORDS.invitedAlready]]) {
      typeEmail(email);
      press();
      expect(screen.getByRole("alert")).toHaveTextContent(words);
    }
    expect(state.calls).toEqual([]);
  });

  it("forgets the choice when nothing was sent, keeps what was typed, and never shows the service's own words", async () => {
    state.fail["clerk invite"] = { status: 422, errors: [{ code: "something_new", message: "Raw words" }] };
    openForm();
    typeEmail("nia@example.test");
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(TEAM_WORDS.inviteFailed);
    expect(state.calls.map(([name]) => name)).toEqual(["users:keepInvite", "clerk invite", "users:forgetInvite"]);
    expect(screen.getByLabelText("Their email address")).toHaveValue("nia@example.test");
    expect(document.body.textContent).not.toContain("Raw words");
  });

  it("is off, and says why, when the workspace is full", () => {
    state.count = 20;
    render(<TeamPage />);
    const button = screen.getByRole("button", { name: "Invite someone" });
    expect(button).toBeDisabled();
    expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")).toHaveTextContent("This workspace can have up to 20 people, and it is full.");
  });
});

describe("open invitations", () => {
  it("say who, what they will be able to do, and when the link ends", () => {
    state.invites = [{ email: "wren@example.test", access: "look" }];
    state.invitations = list([
      invitation("Wren@example.test", "org:member", new Date(2026, 0, 5)),
      invitation("boss@example.test", "org:admin"),
      invitation("odd@example.test"),
    ]);
    render(<TeamPage />);
    expect(row("Wren@example.test")).toHaveTextContent("Can only look");
    expect(row("Wren@example.test")).toHaveTextContent("Sent Jan 5, 2026. The link ran out on Feb 4, 2026. Send it again.");
    expect(row("boss@example.test")).toHaveTextContent("Admin");
    expect(row("boss@example.test")).toHaveTextContent("The link works until");
    expect(row("odd@example.test")).toHaveTextContent("Can only look, until you choose");
  });

  it("Send again cancels the old one and sends a new one with the same choice", async () => {
    state.invites = [{ email: "wren@example.test", access: "edit" }];
    state.invitations = list([invitation("wren@example.test")]);
    render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: "Send again to wren@example.test" }));
    await waitFor(() => expect(state.toast.success).toHaveBeenCalled());
    expect(state.calls).toEqual([
      ["clerk cancel", "wren@example.test"],
      ["users:keepInvite", { email: "wren@example.test", access: "edit" }],
      ["clerk invite", { emailAddress: "wren@example.test", role: "org:member" }],
    ]);
  });

  it("says the old link is gone when the new one could not be sent", async () => {
    state.fail["clerk invite"] = { status: 429 };
    state.invitations = list([invitation("wren@example.test")]);
    render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: "Send again to wren@example.test" }));
    await waitFor(() =>
      expect(state.toast.error).toHaveBeenCalledWith(
        `${TEAM_WORDS.tooFast} The earlier invitation to wren@example.test no longer works, so invite them again.`,
      ),
    );
  });

  it("Cancel invitation cancels it and forgets the choice; a failure leaves both", async () => {
    state.invitations = list([invitation("wren@example.test")]);
    state.fail["clerk cancel"] = new Error("offline");
    render(<TeamPage />);
    const button = screen.getByRole("button", { name: "Cancel invitation to wren@example.test" });
    fireEvent.click(button);
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("The invitation could not be cancelled. Please try again."));
    expect(state.calls.map(([name]) => name)).toEqual(["clerk cancel"]);
    state.fail = {};
    fireEvent.click(button);
    await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("The invitation to wren@example.test is cancelled."));
    expect(state.calls.at(-1)).toEqual(["users:forgetInvite", { email: "wren@example.test" }]);
  });

  it("says so when they cannot be loaded", () => {
    const failed = list([], { isError: true });
    state.invitations = failed;
    render(<TeamPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("The open invitations could not be loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(failed.revalidate).toHaveBeenCalled();
  });
});

describe("changing what someone can do", () => {
  const change = async (name: string, label: string) => {
    render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: `Change access for ${name}` }));
    const save = await screen.findByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(document.getElementById(save.getAttribute("aria-describedby") ?? "")?.textContent).toBeTruthy();
    fireEvent.click(choice(label));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  };

  it("between looking and editing is ours alone", async () => {
    await change("Vera", "Can edit");
    await waitFor(() => expect(state.toast.success).toHaveBeenCalledWith("Vera: can edit."));
    expect(state.calls).toEqual([["users:setAccess", { id: "row_viewer", access: "edit" }]]);
  });

  it("to admin is the sign-in service's", async () => {
    await change("Zed", "Admin");
    await waitFor(() => expect(state.toast.success).toHaveBeenCalled());
    expect(state.calls).toEqual([["clerk role", { userId: "user_agent", role: "org:admin" }]]);
  });

  it("from admin tells the sign-in service first, and stops there if it refuses", async () => {
    state.fail["clerk role"] = { status: 403 };
    await change("Adam", "Can only look");
    expect(await screen.findByRole("alert")).toHaveTextContent(TEAM_WORDS.notAllowed);
    expect(state.calls).toEqual([["clerk role", { userId: "user_admin", role: "org:member" }]]);
    state.fail = {};
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.calls.at(-1)).toEqual(["users:setAccess", { id: "row_admin", access: "look" }]));
  });

  it("asks an admin to choose for someone nobody has chosen for, and 'only look' can be that choice", async () => {
    state.people = [person("owner", "Olive", "owner"), person("new", "Nia", "assistant", { unchosen: true })];
    render(<TeamPage />);
    expect(row("Nia")).toHaveTextContent("Choose what they can do.");
    fireEvent.click(screen.getByRole("button", { name: "Change access for Nia" }));
    expect(await screen.findByText("Choose one to save it.")).toBeInTheDocument();
    fireEvent.click(choice("Can only look"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(state.calls).toEqual([["users:setAccess", { id: "row_new", access: "look" }]]));
  });
});

describe("removing someone", () => {
  it("says what happens first, then removes them in the sign-in service and waits for the list to follow", async () => {
    state.memberships = list([{ id: "m1", publicUserData: { userId: "user_agent", firstName: "Zed" } }]);
    const { rerender } = render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Zed" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Zed can no longer change anything, and is signed out of this workspace within about a minute. The contacts, houses and tasks they added stay.");
    expect(state.calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(state.calls).toEqual([["clerk remove", "user_agent"]]));
    await waitFor(() => expect(row("Zed")).toHaveTextContent("Being removed…"));
    // Off our list, while the sign-in service's copy is still the old one: not shown as someone who just joined.
    state.people = (state.people as TeamMember[]).filter((one) => one.name !== "Zed");
    rerender(<TeamPage />);
    expect(screen.queryByText("Zed")).toBeNull();
  });

  it("says so when it fails, and they stay", async () => {
    state.fail["clerk remove"] = new Error("offline");
    render(<TeamPage />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Vera" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(TEAM_WORDS.removeFailed)).toBeInTheDocument();
    expect(row("Vera")).not.toHaveTextContent("Being removed…");
  });
});

it("turns the sign-in service's errors into our own words", () => {
  const words = (code?: string, status?: number) => signInProblem({ status, errors: code ? [{ code }] : undefined }, "fallback", 20);
  expect(words("organization_membership_quota_exceeded")).toBe(teamFull(20));
  expect(words("already_a_member_in_organization")).toBe(TEAM_WORDS.alreadyHere);
  expect(words("duplicate_record")).toBe(TEAM_WORDS.invitedAlready);
  expect(words(undefined, 429)).toBe(TEAM_WORDS.tooFast);
  expect(words(undefined, 403)).toBe(TEAM_WORDS.notAllowed);
  expect(words("anything_else", 422)).toBe("fallback");
  expect(signInProblem(undefined, "fallback", 0)).toBe("fallback");
});
