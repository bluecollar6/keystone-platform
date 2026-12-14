import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import TasksPage from "@/app/(dashboard)/dashboard/tasks/page";
import type * as Readiness from "@/lib/feature-readiness";

// The task form with its deal link switched on: what the list offers, and that only a changed link is sent.

const state = vi.hoisted(() => ({
  linkDeals: true,
  address: "",
  more: { open: false, done: false },
  task: {} as Record<string, unknown>,
  deals: { deals: [], more: false } as { deals: { _id: string; propertyAddress: string }[]; more: boolean } | undefined,
  calls: [] as { name: string; args: Record<string, unknown> }[],
  asked: [] as string[],
  failure: null as Error | null,
}));

vi.mock("@/lib/feature-readiness", async (original) => {
  const real = await original<typeof Readiness>();
  return { ...real, featureOn: (name: Parameters<typeof real.featureOn>[0]) => (name === "taskLinkTransaction" ? state.linkDeals : real.featureOn(name)) };
});
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.address) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.failure) throw state.failure;
    return null;
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    if (args === "skip") return undefined;
    state.asked.push(name);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:board") return { tasks: state.task._id ? [state.task] : [], more: state.more };
    if (name === "contacts:pickList") return { contacts: [{ _id: "c1", primaryName: "Dana Buyer" }], more: false };
    if (name === "transactions:pickList") return state.deals;
    return undefined;
  },
}));

const task = { _id: "t1", _creationTime: 1, title: "Call", status: "pending", createdAt: 1 };
const open = [{ _id: "d1", propertyAddress: "1 Palm Way" }, { _id: "d2", propertyAddress: "2 Heron Lane" }];

afterEach(() => {
  cleanup();
  Object.assign(state, { linkDeals: true, address: "", more: { open: false, done: false }, task: {}, deals: { deals: open, more: false }, calls: [], asked: [], failure: null });
});

function edit(fields: Record<string, unknown>) {
  state.task = { ...task, ...fields };
  state.deals = { more: state.deals?.more ?? false, deals: open };
  render(<TasksPage />);
  fireEvent.click(screen.getByRole("button", { name: "Call" }));
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Update Task" }));
const sent = async () => {
  await waitFor(() => expect(state.calls).toHaveLength(1));
  return state.calls[0].args;
};
const choose = async (box: string, option: string) => {
  const trigger = screen.getByRole("combobox", { name: box });
  fireEvent.click(trigger);
  const found = await screen.findByRole("option", { name: option });
  fireEvent.pointerDown(found);
  fireEvent.click(found);
};

describe("Tasks: the list", () => {
  it("says nothing about limits while it has every task, and says which are left out when it has not", () => {
    state.task = task;
    render(<TasksPage />);
    expect(screen.queryByText(/lists and searches|listed and searched/)).not.toBeInTheDocument();
    cleanup();
    state.more = { open: true, done: true };
    render(<TasksPage />);
    expect(screen.getByText(/You have more than 500 unfinished tasks\..*Only 200 finished tasks are listed and searched here/)).toBeInTheDocument();
  });

  it("says nothing matches when only a due date is chosen, and clearing brings the tasks back", () => {
    state.task = task;
    render(<TasksPage />);
    fireEvent.click(screen.getByRole("button", { name: "Overdue" }));
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    expect(screen.queryByText("No follow-ups yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(screen.getByRole("button", { name: "Call" })).toBeInTheDocument();
  });

  it("still invites a first task when there are none at all", () => {
    render(<TasksPage />);
    expect(screen.getByText("No follow-ups yet")).toBeInTheDocument();
  });
});

describe("Tasks: linking a deal", () => {
  it("asks for no deals and shows no box while the switch is off", () => {
    state.linkDeals = false;
    edit({});
    expect(screen.queryByText(/^Link deal$/i)).not.toBeInTheDocument();
    expect(state.asked).not.toContain("transactions:pickList");
  });

  it("offers the open deals under a sentence-case label, and links the one chosen", async () => {
    edit({});
    expect(screen.getByText("Link deal")).toBeInTheDocument();
    expect(screen.queryByText("Link Deal")).not.toBeInTheDocument();
    expect(screen.getByText("Your open deals are listed here.")).toBeInTheDocument();
    await choose("Link deal", "2 Heron Lane");
    save();
    expect(await sent()).toMatchObject({ id: "t1", linkedTransactionId: "d2", clearFields: [] });
  });

  it("sends no link that was not changed, as what it points at may have been deleted since", async () => {
    edit({ linkedContactId: "c1", linkedTransactionId: "d1", transactionAddress: "1 Palm Way" });
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Call Dana" } });
    save();
    expect(await sent()).toMatchObject({ title: "Call Dana", linkedContactId: undefined, linkedTransactionId: undefined, clearFields: [] });
  });

  it("keeps a closed deal the task already has as its choice, by address, and can take it off", async () => {
    edit({ linkedTransactionId: "gone", transactionAddress: "9 Closed Ct" });
    expect(screen.getByRole("combobox", { name: "Link deal" })).toHaveTextContent("9 Closed Ct");
    await choose("Link deal", "None");
    save();
    expect(await sent()).toMatchObject({ linkedTransactionId: undefined, clearFields: ["linkedTransactionId"] });
  });

  it("starts linked to the deal it was opened from, once the deals are in, and not to one that is not offered", async () => {
    state.address = "new=true&deal=d2";
    state.deals = undefined;
    const { rerender } = render(<TasksPage />);
    expect(screen.getByRole("button", { name: "Loading the deal…" })).toBeDisabled();
    state.deals = { deals: open, more: false };
    rerender(<TasksPage key="again" />);
    expect(screen.getByRole("combobox", { name: "Link deal" })).toHaveTextContent("2 Heron Lane");
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Call the lender" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Task" }));
    expect(await sent()).toMatchObject({ title: "Call the lender", linkedTransactionId: "d2" });
    cleanup();
    state.address = "new=true&deal=someone-elses";
    render(<TasksPage />);
    expect(screen.getByRole("combobox", { name: "Link deal" })).toHaveTextContent("None");
  });

  it("says when the list is not all of them, in Deals' own words for the stages", () => {
    state.deals = { deals: open, more: true };
    edit({});
    expect(screen.getByText("Only your newest open deals are listed here, up to 100 active and 100 under contract.")).toBeInTheDocument();
    expect(screen.queryByText(/pending/)).not.toBeInTheDocument();
  });

  it("while the deals are still coming, says so, and never that they are listed", () => {
    state.task = task;
    state.deals = undefined;
    render(<TasksPage />);
    fireEvent.click(screen.getByRole("button", { name: "Call" }));
    expect(screen.getByText("Getting your open deals…")).toBeInTheDocument();
    expect(screen.queryByText("Your open deals are listed here.")).not.toBeInTheDocument();
    expect(screen.queryByText("You have no open deals to link.")).not.toBeInTheDocument();
  });

  it("keeps what was typed and says what to check when the live service hides the reason", async () => {
    edit({});
    state.failure = new Error("[CONVEX M(tasksCrud:update)] [Request ID: 1] Server Error");
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Call Dana" } });
    save();
    expect(await screen.findByText("The task could not be saved. If you linked a contact or deal, check that it is still there, then try again.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/)).toHaveValue("Call Dana");
  });
});
