import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import DealPage from "@/app/(dashboard)/dashboard/transactions/[id]/page";
import { NOT_WHOLE } from "@/components/dashboard/deal-checklist";
import { CLOSING_PARTLY } from "@/components/dashboard/deal-form";
import { CLOSING_CROSSED } from "@/lib/deal-words";

// A long file of whole-page tests: on a busy machine one of them can pass the usual five seconds without anything being wrong.
vi.setConfig({ testTimeout: 20_000 });

const day = (iso: string) => Date.parse(iso);
const base = () => ({
  _id: "t1", status: "active", type: "seller", propertyAddress: "12 Palm Way", contactId: "c1", price: 410000,
  contactName: "Sam Seller", contactGone: false, contactEmail: "sam@example.com", createdAt: day("2026-11-01"),
  closingDate: day("2027-01-15"), notes: "Gate code 12",
  checklist: [
    { id: "a", title: "Deposit received", order: 0, completed: false },
    { id: "b", title: "Order survey", order: 1, completed: false, dueDate: day("2027-01-05") },
    { id: "c", title: "Final walkthrough", order: 2, completed: true },
  ],
  timeline: [
    { action: "created", timestamp: 1, details: "Transaction created as seller" },
    { action: "item_completed", timestamp: 2, details: "Final walkthrough" },
  ],
  timelineMore: false,
});
type Doc = Record<string, unknown>;
const state = vi.hoisted(() => ({
  deal: null as unknown,
  documents: [] as Doc[] | undefined,
  tasks: [] as Doc[],
  linkTasks: false,
  role: "owner",
  failure: null as Error | null,
  /** While a list, saves wait here for the test to answer them. */
  held: null as ((failure?: Error) => void)[] | null,
  /** What the server says to an uploaded file. */
  kept: { ok: true } as { ok: boolean; message?: string },
  /** What the server says to a save of the details or notes. */
  updated: { ok: true } as { ok: boolean; changed?: string[] },
  /** Whether noting an upload fails. */
  noteFails: false,
  /** A note that is never answered. */
  noteHangs: false,
  /** What addFile says next, before it says `kept`. */
  keptNext: [] as { ok: boolean; message?: string }[],
  calls: [] as { name: string; args: Record<string, unknown> }[],
  asked: [] as { name: string; args: unknown }[],
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: (name: string) => name === "taskLinkTransaction" && state.linkTasks }));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }), useAuth: () => ({ getToken: async () => "t" }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    if (state.failure) throw state.failure;
    if (name === "documents:noteUpload" && state.noteFails) throw new Error("[Request ID: 1] Server Error");
    // Answered at once: the tests that hold saves hold the ones a person waits for.
    if (name === "documents:noteUpload" && state.noteHangs) return await new Promise(() => undefined);
    if (name === "documents:noteUpload") return null;
    if (state.held) await new Promise<void>((done, no) => state.held!.push((failure) => (failure ? no(failure) : done())));
    if (name === "documents:generateUploadUrl") return "https://upload.test/1";
    if (name === "documents:addFile") return state.keptNext.shift() ?? state.kept;
    if (name === "transactions:update") return state.updated;
    return { done: true };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref);
    state.asked.push({ name, args });
    if (name === "organizations:getCurrent") return { ownerId: "someone else" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "transactions:get") return state.deal;
    if (name === "documents:listByTransaction") return state.documents;
    if (name === "tasksCrud:list") return state.tasks;
    if (name === "contacts:pickList") return { contacts: [{ _id: "c1", primaryName: "Sam Seller" }, { _id: "c2", primaryName: "Eve" }], more: false };
    return undefined;
  },
}));

beforeEach(() => {
  // Only the date: timers stay real, so waiting in these tests works.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 10, 20, 0));
  state.deal = base();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  Object.assign(state, { deal: null, documents: [], tasks: [], linkTasks: false, role: "owner", failure: null, held: null, kept: { ok: true }, updated: { ok: true }, noteFails: false, noteHangs: false, keptNext: [], calls: [], asked: [] });
});

const params = Promise.resolve({ id: "t1" });
const page = () => <Suspense fallback={null}><DealPage params={params} /></Suspense>;
async function open(deal?: Record<string, unknown>) {
  if (deal) state.deal = { ...base(), ...deal };
  let view!: ReturnType<typeof render>;
  await act(async () => void (view = render(page())));
  /** The page as it stands once the deal has changed somewhere else. */
  return async (changed: unknown) => {
    state.deal = changed;
    await act(async () => view.rerender(page()));
  };
}
const last = (name: string) => state.calls.filter((call) => call.name === name).at(-1)?.args;
const click = (name: string | RegExp, within_ = screen as Pick<typeof screen, "getByRole">) => fireEvent.click(within_.getByRole("button", { name }));
const tab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));
const refused = (message: string) => new Error(`[CONVEX M(transactions:x)] Server Error\nUncaught Error: ${message}\n    at handler (../convex/transactions.ts:1:1)`);
/** A refusal as a live backend passes it on: the words are only in its data. */
const refusedLive = (message: string) => Object.assign(new ConvexError(message), { message: "[Request ID: 1] Server Error" });

describe("the deal's own tasks", () => {
  const task = (title: string, more: Doc = {}) => ({ _id: title, title, status: "pending", ...more });
  // As the task form keeps a date: the end of that day on the agent's clock.
  const endOf = (date: number) => new Date(2026, 11, date, 23, 59, 59).getTime();

  it("is not asked for or shown while linking tasks to deals is switched off", async () => {
    await open();
    expect(screen.queryByRole("heading", { name: "Tasks" })).not.toBeInTheDocument();
    expect(state.asked.map((call) => call.name)).not.toContain("tasksCrud:list");
  });

  it("lists the unfinished ones, overdue only after their day, and starts a new one for this deal", async () => {
    state.linkTasks = true;
    state.tasks = [
      task("Call the lender", { dueDate: endOf(9) }),
      task("Send photos", { dueDate: endOf(10) }),
      task("Ask about the roof"),
      task("Already done", { status: "completed" }),
    ];
    await open();
    expect(state.asked.find((call) => call.name === "tasksCrud:list")?.args).toEqual({ linkedTransactionId: "t1" });
    const list = screen.getByRole("list", { name: "Tasks" });
    expect(within(list).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "Call the lenderOverdue: Dec 9, 2026", "Send photosDue Dec 10, 2026", "Ask about the roof",
    ]);
    expect(screen.getByRole("link", { name: "Add a task" })).toHaveAttribute("href", "/dashboard/tasks?new=true&deal=t1");
  });

  it("says how many more there are, and offers no new one on a finished deal or to someone who can only look", async () => {
    state.linkTasks = true;
    state.tasks = Array.from({ length: 7 }, (_, n) => task(`Task ${n}`));
    await open({ status: "closed" });
    expect(screen.getByText("And 2 more, on the Tasks screen.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a task" })).not.toBeInTheDocument();
    cleanup();
    state.role = "assistant";
    state.tasks = [];
    await open();
    expect(screen.getByText("Nothing left to do.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a task" })).not.toBeInTheDocument();
  });
});

describe("the checklist", () => {
  it("renames an item when the agent clicks its name and presses Enter, and not when it is blank or unchanged", async () => {
    await open();
    click("Order survey");
    const box = () => screen.getByLabelText("Checklist item name");
    fireEvent.keyDown(box(), { key: "Enter" });
    click("Order survey");
    fireEvent.change(box(), { target: { value: "   " } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(last("transactions:updateChecklistItem")).toBeUndefined();
    click("Order survey");
    fireEvent.change(box(), { target: { value: "  Order boundary survey " } });
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "b", title: "Order boundary survey" }));
  });

  it("moves an item down by sending the whole new order, and says why it cannot move past either end", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Deposit received is already first" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Final walkthrough is already last" })).toBeDisabled();
    click("Move Deposit received down");
    await waitFor(() => expect(last("transactions:reorderChecklist")).toEqual({ transactionId: "t1", itemIds: ["b", "a", "c"] }));
  });

  it("saves a date when the box is left, and clears it when the box was emptied", async () => {
    await open();
    const box = screen.getByLabelText("Date for Order survey");
    expect(box).toHaveValue("2027-01-05");
    fireEvent.change(box, { target: { value: "2027-01-09" } });
    expect(last("transactions:updateChecklistItem")).toBeUndefined();
    fireEvent.blur(box);
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "b", dueDate: day("2027-01-09") }));
    await waitFor(() => expect(box).toHaveValue("2027-01-05"));
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.blur(box);
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "b", clearDueDate: true }));
  });

  it("calls an item late only after its day, in words, and never on a finished deal", async () => {
    const due = (date: string) => ({ checklist: [{ id: "b", title: "Order survey", order: 0, completed: false, dueDate: day(date) }] });
    await open(due("2026-12-10"));
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.queryByText("Late")).not.toBeInTheDocument();
    cleanup();
    await open(due("2026-12-09"));
    expect(screen.getByText("Late")).toBeInTheDocument();
    expect(screen.getByText(/1 late/)).toBeInTheDocument();
    cleanup();
    await open({ ...due("2026-12-09"), status: "closed" });
    expect(screen.queryByText("Late")).not.toBeInTheDocument();
    expect(screen.queryByText(/late/)).not.toBeInTheDocument();
  });

  it("asks before removing an item, says what it needs to add one, and is honest about what the list is", async () => {
    await open();
    expect(screen.getByText(/it does not say what the law or the contract requires/)).toBeInTheDocument();
    click("Remove Order survey");
    expect(last("transactions:removeChecklistItem")).toBeUndefined();
    click("Remove", within(screen.getByRole("alertdialog")));
    await waitFor(() => expect(last("transactions:removeChecklistItem")).toEqual({ transactionId: "t1", itemId: "b" }));

    const box = screen.getByLabelText("Add an item at the end");
    expect(box).not.toHaveAttribute("placeholder");
    fireEvent.submit(box.closest("form")!);
    expect(await screen.findByText("Enter what needs doing.")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "Call Sam" } });
    fireEvent.submit(box.closest("form")!);
    await waitFor(() => expect(last("transactions:addChecklistItem")).toEqual({ transactionId: "t1", title: "Call Sam" }));
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("moves the open dates by whole days only, and shows a refusal in plain words", async () => {
    await open();
    click("Move open dates");
    const dialog = screen.getByRole("dialog");
    for (const typed of ["", "0", "1.5", "two", "900"]) {
      fireEvent.change(screen.getByLabelText("Days"), { target: { value: typed } });
      click("Move the dates", within(dialog));
      expect(screen.getByText("Enter a whole number of days, up to 730 either way.")).toBeInTheDocument();
    }
    expect(last("transactions:shiftDeadlines")).toBeUndefined();
    state.failure = refusedLive("Deal not found. It may have been deleted.");
    fireEvent.change(screen.getByLabelText("Days"), { target: { value: "-3" } });
    click("Move the dates", within(dialog));
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("Deal not found. It may have been deleted."));
    expect(last("transactions:shiftDeadlines")).toEqual({ transactionId: "t1", shiftDays: -3 });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("the details", () => {
  it("changes the price and the client, and offers to move the open dates when the closing date moved", async () => {
    await open();
    click("Change the details");
    expect(screen.getByLabelText("Price (optional)")).toHaveValue("410,000");
    fireEvent.change(screen.getByRole("combobox", { name: "Client" }), { target: { value: "c2" } });
    fireEvent.change(screen.getByLabelText("Price (optional)"), { target: { value: "$425,500" } });
    fireEvent.change(screen.getByLabelText("Closing date (optional)"), { target: { value: "2027-01-22" } });
    click("Save changes");
    await waitFor(() =>
      expect(last("transactions:update")).toEqual({
        id: "t1", contactId: "c2", price: 425500, closingDate: day("2027-01-22"), clearFields: [],
        expected: { contactId: "c1", price: 410000, closingDate: day("2027-01-15") },
      }),
    );
    expect(await screen.findByText(/The closing date moved by 7 days/)).toBeInTheDocument();
    expect(screen.getByText(/nothing is worked out from the contract/)).toBeInTheDocument();
    expect(last("transactions:shiftDeadlines")).toBeUndefined();
    click("Move the dates");
    await waitFor(() => expect(last("transactions:shiftDeadlines")).toEqual({ transactionId: "t1", shiftDays: 7 }));
  });

  it("empties the price and the closing date, and offers nothing then", async () => {
    await open();
    click("Change the details");
    fireEvent.change(screen.getByLabelText("Price (optional)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Closing date (optional)"), { target: { value: "" } });
    click("Save changes");
    await waitFor(() => expect(last("transactions:update")).toEqual({ id: "t1", clearFields: ["price", "closingDate"], expected: { price: 410000, closingDate: day("2027-01-15") } }));
    expect(last("transactions:update")).not.toHaveProperty("price");
    await waitFor(() => expect(screen.getByRole("button", { name: "Change the details" })).toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when the closing date has passed, and keeps a client who was deleted by name, without a link", async () => {
    await open({ closingDate: day("2026-12-09"), contactGone: true, contactEmail: undefined });
    expect(screen.getByText("The closing date, Dec 9, 2026, has passed. Change it, or close or cancel the deal.")).toBeInTheDocument();
    expect(screen.getByText("No longer in your contacts.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sam Seller" })).not.toBeInTheDocument();
    click("Change the details");
    expect(screen.getByRole("combobox", { name: "Client" })).toHaveValue("c1");
  });
});

describe("two people changing the same deal", () => {
  const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const theirs = (more: Record<string, unknown>) => ({ ...base(), ...more });
  const lines = () => screen.queryAllByRole("status").flatMap((line) => (/while you were typing/.test(line.textContent ?? "") ? [line.textContent] : []));

  it("a box nobody typed in follows the change made somewhere else, and is not sent back", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    await change(theirs({ propertyAddress: "14 Palm Way", type: "dual" }));
    expect(screen.getByLabelText("Property address")).toHaveValue("14 Palm Way");
    expect(screen.getByRole("combobox", { name: "Who you represent" })).toHaveValue("dual");
    expect(screen.queryByText(/while you were typing/)).toBeNull();
    await act(async () => click("Save changes"));
    expect(last("transactions:update")).toEqual({ id: "t1", price: 425000, clearFields: [], expected: { price: 410000 } });
    // Nothing typed at all: nothing is sent.
    state.calls = [];
    click("Change the details");
    await act(async () => click("Save changes"));
    expect(last("transactions:update")).toBeUndefined();
    expect(screen.getByRole("button", { name: "Change the details" })).toBeInTheDocument();
  });

  it("a box typed in that was changed somewhere else says to what, keeps what was typed, and offers both", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    set("Closing date (optional)", "");
    set("Property address", "14 Palm Way");
    await change(theirs({ price: 430000, closingDate: undefined, propertyAddress: "14 Palm Way" }));
    // Emptied there as here, or changed to the same: nothing between them.
    expect(lines()).toEqual(["Changed somewhere else to “$430,000” while you were typing.Use theirs"]);
    expect(screen.getByLabelText("Price (optional)")).toHaveValue("425,000");
    expect(screen.getByLabelText("Price (optional)")).toHaveAccessibleDescription(/Changed somewhere else to “\$430,000”/);
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    // Theirs: the box shows theirs, and the line goes.
    click("Use theirs for the price");
    expect(screen.getByLabelText("Price (optional)")).toHaveValue("430,000");
    expect(screen.queryByText(/while you were typing/)).toBeNull();
    set("Price (optional)", "425,000");
    expect(screen.queryByText(/while you were typing/)).toBeNull();
    await act(async () => click("Save changes"));
    expect(last("transactions:update")).toEqual({ id: "t1", price: 425000, clearFields: [], expected: { price: 430000 } });
  });

  it("Save mine anyway saves over what they were shown, and a change after that is found again", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    set("Who you represent", "buyer");
    await change(theirs({ price: 430000, type: "dual" }));
    expect(screen.getAllByText(/while you were typing/)).toHaveLength(2);
    // A third change comes in before the server has the click: refused there, and said again here.
    state.updated = { ok: false, changed: ["price"] };
    state.held = [];
    await act(async () => click("Save mine anyway"));
    expect(last("transactions:update")).toEqual({ id: "t1", type: "buyer", price: 425000, clearFields: [], expected: { type: "dual", price: 430000 } });
    await change(theirs({ price: 440000, type: "dual" }));
    await act(async () => state.held!.shift()!());
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing was saved: this deal was changed somewhere else while you were typing.");
    expect(lines()).toEqual(["Changed somewhere else to “$440,000” while you were typing.Use theirs"]);
    expect(screen.getByLabelText("Price (optional)")).toHaveValue("425,000");
    expect(screen.getByRole("combobox", { name: "Who you represent" })).toHaveValue("buyer");
    state.updated = { ok: true };
    await act(async () => click("Save mine anyway"));
    await act(async () => state.held!.shift()!());
    expect(last("transactions:update")).toEqual({ id: "t1", type: "buyer", price: 425000, clearFields: [], expected: { type: "dual", price: 440000 } });
    expect(screen.getByRole("button", { name: "Change the details" })).toBeInTheDocument();
  });

  it("Enter in a box while a line shows saves nothing over theirs unseen: what it was changed from is sent, and refused", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    await change(theirs({ price: 430000 }));
    // Typing on in the same box: still from what it was when the typing began.
    set("Price (optional)", "426,000");
    expect(lines()).toHaveLength(1);
    state.updated = { ok: false, changed: ["price"] };
    await act(async () => void fireEvent.submit(screen.getByRole("form", { name: "Deal details" })));
    expect(last("transactions:update")).toEqual({ id: "t1", price: 426000, clearFields: [], expected: { price: 410000 } });
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing was saved");

    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99" } });
    await change(theirs({ price: 430000, notes: "Call Bo" }));
    await act(async () => void fireEvent.submit(screen.getByRole("textbox", { name: "Notes" }).closest("form")!));
    expect(last("transactions:update")).toEqual({ id: "t1", notes: "Gate code 99", expected: { notes: "Gate code 12" } });
  });

  it("refused because a change crossed this one: nothing is lost, and what is there now is said", async () => {
    const change = await open();
    click("Change the details");
    set("Property address", "16 Palm Way");
    state.updated = { ok: false, changed: ["propertyAddress"] };
    state.held = [];
    await act(async () => click("Save changes"));
    await change(theirs({ propertyAddress: "14 Palm Way" }));
    await act(async () => state.held!.shift()!());
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing was saved");
    expect(screen.getByText("Changed somewhere else to “14 Palm Way” while you were typing.")).toBeInTheDocument();
    expect(screen.getByLabelText("Property address")).toHaveValue("16 Palm Way");
    expect(state.toast.success).not.toHaveBeenCalled();
  });

  it("the words of a refusal go with the last mark, and with nothing left to send nothing is said to be saved", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    await change(theirs({ price: 430000 }));
    state.updated = { ok: false, changed: ["price"] };
    await act(async () => void fireEvent.submit(screen.getByRole("form", { name: "Deal details" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Look at the boxes marked below.");
    // Theirs taken: no box is marked, so the words go, and the box it was about has the keys.
    click("Use theirs for the price");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Price (optional)")).toHaveFocus();
    // Nothing left to send: nothing is sent, and it says so.
    state.calls = [];
    await act(async () => click("Save changes"));
    expect(last("transactions:update")).toBeUndefined();
    expect(state.toast.success).not.toHaveBeenCalledWith("Saved.");
    expect(state.toast.success).toHaveBeenCalledWith("Nothing was changed.");
  });

  it("a refusal's words do not come back by themselves once every mark is gone", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    await change(theirs({ price: 430000 }));
    state.updated = { ok: false, changed: ["price"] };
    await act(async () => void fireEvent.submit(screen.getByRole("form", { name: "Deal details" })));
    click("Use theirs for the price");
    expect(screen.queryByRole("alert")).toBeNull();
    // Another box changed somewhere else later, with nothing pressed since: its line shows, and no refusal.
    set("Property address", "14 Palm Way");
    await change(theirs({ price: 430000, propertyAddress: "16 Palm Way" }));
    expect(lines()).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refused because they saved the very same thing meanwhile: no mark, no words, and nothing more to send", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    state.updated = { ok: false, changed: ["price"] };
    state.held = [];
    await act(async () => click("Save changes"));
    await change(theirs({ price: 425000 }));
    await act(async () => state.held!.shift()!());
    expect(lines()).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
    state.calls = [];
    state.held = null;
    await act(async () => click("Save changes"));
    expect(last("transactions:update")).toBeUndefined();
    expect(state.toast.success).toHaveBeenCalledWith("Nothing was changed.");
  });

  it("emptied somewhere else is said so; the same price in other words is the same price", async () => {
    const change = await open();
    click("Change the details");
    set("Price (optional)", "425,000");
    await change(theirs({ price: undefined }));
    expect(lines()).toEqual(["Emptied somewhere else while you were typing.Use theirs"]);
    set("Price (optional)", "430000");
    await change(theirs({ price: 430000 }));
    expect(lines()).toEqual([]);
    // Nothing to save, and nothing asked on leaving.
    expect(!window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
  });

  it("the client and the side, said by name", async () => {
    const change = await open();
    click("Change the details");
    fireEvent.change(screen.getByRole("combobox", { name: "Client" }), { target: { value: "c2" } });
    set("Who you represent", "buyer");
    await change(theirs({ contactId: "c3", contactName: "Ann Other", type: "dual" }));
    expect(screen.getByText("Changed somewhere else to “Ann Other” while you were typing.")).toBeInTheDocument();
    expect(screen.getByText("Changed somewhere else to “Both sides” while you were typing.")).toBeInTheDocument();
    await change(theirs({ closingDate: undefined, contactId: "c3", contactName: "Ann Other", type: "dual" }));
    expect(screen.queryByText(/Emptied/)).toBeNull();
  });

  it("notes changed somewhere else: theirs beside mine, then save mine over them, or use theirs", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    const notes = () => screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(notes(), { target: { value: "Gate code 99" } });
    await change(theirs({ notes: "Gate code 12\nCall Ann" }));
    expect(screen.getByText("These notes were changed somewhere else while you were typing. This is what they are now:")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "The notes as they are now" })).toHaveValue("Gate code 12\nCall Ann");
    expect(screen.getByRole("textbox", { name: "The notes as they are now" })).toHaveAttribute("readonly");
    expect(notes()).toHaveValue("Gate code 99");
    expect(screen.queryByRole("button", { name: "Save notes" })).toBeNull();
    // A third change before the server has it: refused, and the newest is shown.
    state.updated = { ok: false, changed: ["notes"] };
    state.held = [];
    await act(async () => click("Save mine anyway"));
    expect(last("transactions:update")).toEqual({ id: "t1", notes: "Gate code 99", expected: { notes: "Gate code 12\nCall Ann" } });
    await change(theirs({ notes: "Call Bo" }));
    await act(async () => state.held!.shift()!());
    expect(state.toast.error).toHaveBeenCalledWith("The notes were not saved: they were changed somewhere else while you were typing.");
    expect(screen.getByRole("textbox", { name: "The notes as they are now" })).toHaveValue("Call Bo");
    expect(notes()).toHaveValue("Gate code 99");
    click("Use theirs");
    expect(screen.getByText("Call Bo")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Notes" })).toBeNull();
  });

  it("notes opened and not typed in follow the change made somewhere else, and ask nothing", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    await change(theirs({ notes: "Call Bo" }));
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("Call Bo");
    expect(lines()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Save mine anyway" })).toBeNull();
    expect(!window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
    // Typed in from there: what it was changed from is what they saw.
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Call Bo at 5" } });
    await act(async () => click("Save notes"));
    expect(last("transactions:update")).toEqual({ id: "t1", notes: "Call Bo at 5", expected: { notes: "Call Bo" } });
  });

  it("notes saved somewhere else as just what is typed here: typing on goes from there, with no line", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    const notes = () => screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(notes(), { target: { value: "Call Bo" } });
    await change(theirs({ notes: "Call Bo" }));
    fireEvent.change(notes(), { target: { value: "Call Bo at 5" } });
    expect(lines()).toEqual([]);
    expect(screen.queryByText(/These notes were changed/)).toBeNull();
    await act(async () => click("Save notes"));
    expect(last("transactions:update")).toEqual({ id: "t1", notes: "Call Bo at 5", expected: { notes: "Call Bo" } });
  });

  it("notes saved over what was shown, refused, then put back as they were first: still said, never saved over unseen", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99" } });
    await change(theirs({ notes: "Call Bo" }));
    state.updated = { ok: false, changed: ["notes"] };
    state.held = [];
    await act(async () => click("Save mine anyway"));
    // Put back as they were when the typing began.
    await change(base());
    await act(async () => state.held!.shift()!());
    expect(screen.getByRole("textbox", { name: "The notes as they are now" })).toHaveValue("Gate code 12");
    expect(screen.queryByRole("button", { name: "Save notes" })).toBeNull();
    // And a further change is read out, not only shown.
    await change(theirs({ notes: "Call Cy" }));
    const said = screen.getAllByRole("status").find((line) => /These notes were changed/.test(line.textContent ?? ""));
    // In the words read out, not only in the box beside them.
    expect(said?.querySelector("p")).toHaveTextContent("Call Cy");
  });

  it("notes: a change elsewhere that is the same as mine, or none, asks nothing; the first save sends what they started from", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99" } });
    await change(theirs({ notes: "Gate code 99" }));
    expect(screen.queryByText(/while you were typing/)).toBeNull();
    await act(async () => click("Save notes"));
    expect(last("transactions:update")).toBeUndefined();
    expect(screen.queryByRole("textbox", { name: "Notes" })).toBeNull();
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 1" } });
    await act(async () => click("Save notes"));
    expect(last("transactions:update")).toEqual({ id: "t1", notes: "Gate code 1", expected: { notes: "Gate code 99" } });
  });
});

describe("typing while something is being saved", () => {
  const answer = (failure?: Error) => act(async () => state.held!.shift()!(failure));
  const all = (name: string) => state.calls.filter((call) => call.name === name).map((call) => call.args);
  const add = () => screen.getByLabelText("Add an item at the end");
  const addItem = async (title: string) => {
    fireEvent.change(add(), { target: { value: title } });
    await act(async () => void fireEvent.submit(add().closest("form")!));
  };
  beforeEach(() => {
    state.held = [];
  });

  it("the notes and the details cannot be changed until they are saved or refused", async () => {
    await open();
    tab(/^Notes/);
    click("Change the notes");
    const notes = () => screen.getByRole("textbox", { name: "Notes" });
    fireEvent.change(notes(), { target: { value: "Gate code 99" } });
    expect(notes()).not.toHaveAttribute("readonly");
    await act(async () => click("Save notes"));
    expect(notes()).toHaveAttribute("readonly");
    await answer(refused("No."));
    expect(notes()).not.toHaveAttribute("readonly");
    expect(notes()).toHaveValue("Gate code 99");

    click("Change the details");
    const boxes = () => ["Property address", "Price (optional)", "Closing date (optional)"].map((label) => screen.getByLabelText(label));
    fireEvent.change(boxes()[0], { target: { value: "14 Palm Way" } });
    const lists = () => ["Client", "Who you represent"].map((name) => screen.getByRole("combobox", { name }));
    await act(async () => click("Save changes"));
    for (const box of boxes()) expect(box).toHaveAttribute("readonly");
    for (const list of lists()) expect(list).toBeDisabled();
    await answer(refused("No."));
    for (const box of boxes()) expect(box).not.toHaveAttribute("readonly");
    for (const list of lists()) expect(list).toBeEnabled();
  });

  it("the next item can be typed, and added, at once; they are added one after another in that order", async () => {
    await open();
    await addItem("Radon test");
    expect(add()).toHaveValue("");
    expect(screen.getByText("Adding “Radon test”…")).toBeInTheDocument();
    await addItem("Termite letter");
    expect(screen.getByText("Adding “Radon test”, “Termite letter”…")).toBeInTheDocument();
    fireEvent.change(add(), { target: { value: "Survey" } });
    expect(all("transactions:addChecklistItem")).toEqual([{ transactionId: "t1", title: "Radon test" }]);
    await answer();
    expect(all("transactions:addChecklistItem").map((args) => args.title)).toEqual(["Radon test", "Termite letter"]);
    expect(screen.getByText("Adding “Termite letter”…")).toBeInTheDocument();
    expect(add()).toHaveValue("Survey");
    await answer();
    expect(screen.queryByText(/^Adding/)).toBeNull();
    expect(add()).toHaveValue("Survey");
  });

  it("an item that is refused is never lost: back in the box when that is empty, and named in any case until it is added", async () => {
    await open();
    await addItem("Radon test");
    await addItem("Termite letter");
    fireEvent.change(add(), { target: { value: "Survey" } });
    await answer(refusedLive("No."));
    expect(state.toast.error).toHaveBeenCalledWith("No.");
    expect(add()).toHaveValue("Survey");
    expect(screen.getByText("Not added: “Radon test”. Add it again.")).toBeInTheDocument();
    fireEvent.change(add(), { target: { value: "" } });
    await answer(refusedLive("No."));
    expect(add()).toHaveValue("Termite letter");
    expect(screen.getByText("Not added: “Radon test”, “Termite letter”. Add them again.")).toBeInTheDocument();
    await addItem("Termite letter");
    await answer();
    expect(screen.getByText("Not added: “Radon test”. Add it again.")).toBeInTheDocument();
    // The same to a person, though not letter for letter.
    await addItem(" radon TEST ");
    await answer();
    expect(screen.queryByText(/^Not added/)).toBeNull();
  });

  it("one put back in the box and changed there stands for the refused one; emptied, it stays named, and that can be hidden", async () => {
    await open();
    await addItem("Radon tset");
    await answer(refusedLive("No."));
    await addItem("Radon test (Friday)");
    expect(screen.queryByText(/^Not added/)).toBeNull();
    await answer(refusedLive("No."));
    fireEvent.change(add(), { target: { value: "" } });
    await addItem("Survey");
    await answer();
    expect(screen.getByText("Not added: “Radon test (Friday)”. Add it again.")).toBeInTheDocument();
    click("Hide this");
    expect(screen.queryByText(/^Not added/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Hide this" })).toBeNull();
  });

  it("Enter pressed twice is one item, with no word of a mistake; an empty box later is pointed out until something is typed", async () => {
    await open();
    await addItem("Radon test");
    const enter = () => act(async () => void fireEvent.submit(add().closest("form")!));
    await enter();
    await answer();
    await enter();
    expect(all("transactions:addChecklistItem")).toHaveLength(1);
    expect(screen.queryByText("Enter what needs doing.")).toBeNull();
    vi.setSystemTime(Date.now() + 2_000);
    await enter();
    expect(screen.getByText("Enter what needs doing.")).toBeInTheDocument();
    fireEvent.change(add(), { target: { value: "S" } });
    expect(screen.queryByText("Enter what needs doing.")).toBeNull();
  });

  it("refused since the list is full, what was typed can still be copied or cleared in the box", async () => {
    await open({ checklist: Array.from({ length: 200 }, (_, n) => ({ id: `${n}`, title: `Item ${n}`, order: n, completed: false })) });
    expect(add()).toBeDisabled();
    cleanup();
    await open({ checklist: Array.from({ length: 199 }, (_, n) => ({ id: `${n}`, title: `Item ${n}`, order: n, completed: false })) });
    await addItem("Radon test");
    state.deal = { ...base(), checklist: Array.from({ length: 200 }, (_, n) => ({ id: `${n}`, title: `Item ${n}`, order: n, completed: false })) };
    // Anything that draws the page again: it now has the list someone else filled.
    click("Change the details");
    expect(add()).toBeDisabled();
    await answer(refusedLive("Full."));
    expect(add()).toHaveValue("Radon test");
    expect(add()).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  const nameBox = () => screen.getByLabelText("Checklist item name");
  const rename = async (from: string, to: string) => {
    click(from);
    fireEvent.change(nameBox(), { target: { value: to } });
    await act(async () => void fireEvent.keyDown(nameBox(), { key: "Enter" }));
  };
  const dateBox = () => screen.getByLabelText(/^Date for Order/);
  const setDate = async (value: string) => {
    fireEvent.change(dateBox(), { target: { value } });
    await act(async () => void fireEvent.blur(dateBox()));
  };

  it("an item's new name, and then its date, are both saved, and the new name is shown meanwhile", async () => {
    await open();
    await rename("Order survey", "Order boundary survey");
    expect(screen.getByRole("button", { name: "Order boundary survey" })).toBeInTheDocument();
    // Everything on the row goes by the name it shows, and it says that it is saving until both are.
    expect(screen.getByRole("checkbox", { name: "Order boundary survey" })).toBeInTheDocument();
    for (const name of ["Move Order boundary survey up", "Move Order boundary survey down", "Remove Order boundary survey"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    await setDate("2027-01-09");
    expect(dateBox()).toHaveValue("2027-01-09");
    const row = () => within(dateBox().closest("li")!);
    expect(row().getByText("Saving…")).toHaveAttribute("role", "status");
    await answer();
    expect(row().getByText("Saving…")).toHaveAttribute("role", "status");
    await answer();
    expect(row().queryByText("Saving…")).toBeNull();
    expect(all("transactions:updateChecklistItem")).toEqual([
      { transactionId: "t1", itemId: "b", title: "Order boundary survey" },
      { transactionId: "t1", itemId: "b", dueDate: day("2027-01-09") },
    ]);
  });

  it("changed back before the first change is saved, the name and the date end as they were", async () => {
    await open();
    await rename("Order survey", "Other");
    await rename("Other", "Order survey");
    await setDate("2027-01-09");
    await setDate("2027-01-05");
    for (let n = 0; n < 4; n++) await answer();
    expect(all("transactions:updateChecklistItem").map((args) => args.title ?? args.dueDate)).toEqual(["Other", "Order survey", day("2027-01-09"), day("2027-01-05")]);
  });

  it("a date being typed while another is saved is not taken away", async () => {
    await open();
    await setDate("2027-01-09");
    fireEvent.change(dateBox(), { target: { value: "2027-01-10" } });
    await answer();
    expect(dateBox()).toHaveValue("2027-01-10");
  });

  it("a name that is refused comes back in its box, says so, and takes the keyboard from nobody; Escape lets it go", async () => {
    await open();
    await rename("Order survey", "Order boundary survey");
    add().focus();
    await answer(refusedLive("No."));
    expect(nameBox()).toHaveValue("Order boundary survey");
    expect(nameBox()).toHaveAccessibleDescription("This name is not saved. Press Enter in the box to try again, or Escape to leave it as it was.");
    expect(add()).toHaveFocus();
    nameBox().focus();
    await act(async () => void fireEvent.keyDown(nameBox(), { key: "Enter" }));
    expect(all("transactions:updateChecklistItem")).toHaveLength(2);
    await answer(refusedLive("No."));
    // The keyboard was in this box and has gone nowhere else since.
    expect(nameBox()).toHaveFocus();
    fireEvent.keyDown(nameBox(), { key: "Escape" });
    expect(screen.getByRole("button", { name: "Order survey" })).toBeInTheDocument();
    click("Order survey");
    expect(nameBox()).toHaveFocus();
    expect(nameBox()).not.toHaveAccessibleDescription();
  });

  it("an older name or date that is refused never comes back over a newer one", async () => {
    await open();
    await rename("Order survey", "B");
    await rename("B", "C");
    await answer(refusedLive("No."));
    expect(screen.queryByLabelText("Checklist item name")).toBeNull();
    expect(screen.getByRole("button", { name: "C" })).toBeInTheDocument();
    await answer();
    expect(screen.queryByLabelText("Checklist item name")).toBeNull();
    cleanup();
    await open();
    await setDate("2027-01-09");
    await setDate("2027-01-11");
    await answer(refusedLive("No."));
    expect(dateBox()).toHaveValue("2027-01-11");
    expect(dateBox()).not.toHaveAccessibleDescription();
  });

  it("a date that is refused stays in its box with the reason beside it, to send again or let go", async () => {
    await open();
    await setDate("2027-01-09");
    await answer(refusedLive("No."));
    expect(state.toast.error).toHaveBeenCalledWith("No.");
    expect(dateBox()).toHaveValue("2027-01-09");
    expect(dateBox()).toHaveAccessibleDescription("This date is not saved. Press Enter in the box to try again, or Escape to leave it as it was.");
    await act(async () => void fireEvent.blur(dateBox()));
    expect(all("transactions:updateChecklistItem")).toHaveLength(2);
    await answer(refusedLive("No."));
    fireEvent.keyDown(dateBox(), { key: "Escape" });
    expect(dateBox()).toHaveValue("2027-01-05");
    expect(dateBox()).not.toHaveAccessibleDescription();
  });

  it("a second press on a tick that is still being saved does not untick it", async () => {
    await open();
    const box = screen.getByRole("checkbox", { name: "Order survey" });
    await act(async () => void fireEvent.click(box));
    await act(async () => void fireEvent.click(box));
    await answer();
    expect(all("transactions:toggleChecklistItem")).toHaveLength(1);
  });

  it("a link's boxes wait for the save; what goes with a file can be changed until the file has arrived, and the last of it is kept", async () => {
    await open();
    tab(/Documents/);
    click("Add a link");
    const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    set("Name", "Contract");
    set("Web address", "https://x.test/a");
    await act(async () => click("Save link"));
    const locked = (is: boolean) => {
      for (const label of ["Name", "Signing page (optional)"]) expect(screen.getByLabelText(label).hasAttribute("readonly")).toBe(is);
      expect((screen.getByLabelText("Kind") as HTMLSelectElement).disabled).toBe(is);
    };
    locked(true);
    expect(screen.getByLabelText("Web address")).toHaveAttribute("readonly");
    await answer();

    let arrive!: () => void;
    vi.stubGlobal("fetch", () => new Promise((done) => (arrive = () => done({ ok: true, json: async () => ({ storageId: "s1" }) }))));
    const upload = async () => {
      fireEvent.change(screen.getByLabelText("File"), { target: { files: [new File(["x"], "scan0001.pdf", { type: "application/pdf" })] } });
      await act(async () => click("Upload file"));
      await answer();
      locked(false);
    };
    click("Upload a file");
    await upload();
    set("Name", "Signed contract");
    set("Kind", "title");
    set("Signing page (optional)", "https://sign.test/1");
    await act(async () => arrive());
    locked(true);
    await answer();
    expect(last("documents:addFile")).toEqual({ transactionId: "t1", name: "Signed contract", category: "title", externalSignUrl: "https://sign.test/1", storageId: "s1" });
    expect(screen.queryByRole("form", { name: "Upload a document" })).toBeNull();
    // Emptied at the moment it arrives: it keeps the name it was sent with.
    click("Upload a file");
    await upload();
    set("Name", " ");
    // Enter meanwhile says nothing is wrong: nothing is.
    await act(async () => void fireEvent.submit(screen.getByRole("form", { name: "Upload a document" })));
    expect(screen.queryByText("Enter a name for the document.")).toBeNull();
    await act(async () => arrive());
    await answer();
    // Made from the file's name, with a capital: "scan0001.pdf".
    expect(last("documents:addFile")).toMatchObject({ name: "Scan0001" });
  });

  it("a signing page changed to something that is no link is said before the file is kept, and the file is not sent twice", async () => {
    await open();
    tab(/Documents/);
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ storageId: "s1" }) }));
    vi.stubGlobal("fetch", fetch);
    click("Upload a file");
    fireEvent.change(screen.getByLabelText("File"), { target: { files: [new File(["x"], "scan0001.pdf", { type: "application/pdf" })] } });
    const sign = () => screen.getByLabelText("Signing page (optional)");
    await act(async () => click("Upload file"));
    fireEvent.change(sign(), { target: { value: "not a link" } });
    await answer();
    expect(all("documents:addFile")).toEqual([]);
    expect(sign()).toHaveFocus();
    expect(screen.getByText(/the file has arrived and is not sent twice\.$/)).toBeInTheDocument();
    fireEvent.change(sign(), { target: { value: "https://sign.test/1" } });
    await act(async () => click("Upload file"));
    expect(last("documents:addFile")).toMatchObject({ storageId: "s1", externalSignUrl: "https://sign.test/1" });
    // Refused there, the file is gone with it: the next try sends it again.
    state.kept = { ok: false, message: "That file could not be kept." };
    await answer();
    await act(async () => click("Upload file"));
    await answer();
    await answer();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("the number of days to move the dates by waits too", async () => {
    await open();
    click("Move open dates");
    fireEvent.change(screen.getByLabelText("Days"), { target: { value: "7" } });
    await act(async () => click("Move the dates", within(screen.getByRole("dialog"))));
    expect(screen.getByLabelText("Days")).toHaveAttribute("readonly");
    await answer();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("typed and not saved", () => {
  const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const closing = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  const GONE = "This deal is not here. It may have been deleted.";

  it("a deal deleted somewhere else leaves every word typed on it to be copied, and leaving then asks first", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99\nCall Ann" } });
    click("Change the details");
    set("Property address", "14 Palm Way");
    set("Price (optional)", "");
    tab(/Documents/);
    click("Add a link");
    set("Name", "Survey");
    set("Web address", "https://x.test/s");
    tab(/^Checklist/);
    set("Add an item at the end", "Radon test");
    click("Order survey");
    set("Checklist item name", "Order boundary survey");
    await change(null);
    expect(screen.getByText(GONE)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Copy what you need before you leave this page.");
    const words = Object.fromEntries(screen.getAllByRole("textbox").map((box) => [(box as HTMLTextAreaElement).labels?.[0]?.textContent, (box as HTMLTextAreaElement).value]));
    expect(words).toEqual({
      Notes: "Gate code 99\nCall Ann",
      Details: "Property address: 14 Palm Way\nPrice: (emptied)",
      "Link not saved yet": "Name: Survey\nWeb address: https://x.test/s",
      Checklist: "New item: Radon test\nNew name for “Order survey”: Order boundary survey",
    });
    for (const box of screen.getAllByRole("textbox")) expect(box).toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("link", { name: "Back to deals" }));
    const ask = screen.getByRole("alertdialog", { name: "Leave with changes not saved?" });
    expect(ask).toHaveTextContent("What you typed on this deal and did not save is lost if you leave now.");
    click("Leave", within(ask));
    expect(state.push).toHaveBeenCalledWith("/dashboard/transactions");
  });

  it("with nothing typed a deleted deal only says so; deleted from this page, what was typed goes with it", async () => {
    const change = await open();
    await change(null);
    expect(screen.getByText(GONE)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    cleanup();
    state.deal = base();
    const mine = await open();
    set("Add an item at the end", "Radon test");
    state.held = [];
    click("Delete deal");
    await act(async () => click("Delete for good", within(screen.getByRole("alertdialog"))));
    await mine(null);
    expect(screen.getByText("Deal deleted.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(closing()).toBe(false);
  });

  it("a box emptied is a change too, and one put back is none", async () => {
    await open();
    click("Change the details");
    for (const [box, was] of [["Price (optional)", "410,000"], ["Closing date (optional)", "2027-01-15"]]) {
      expect(screen.getByLabelText(box)).toHaveValue(was);
      set(box, "");
      expect(closing()).toBe(true);
      set(box, was);
      expect(closing()).toBe(false);
    }
    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "" } });
    expect(closing()).toBe(true);
  });

  it("someone who may no longer edit still sees what they typed, to copy, and has it back in its boxes if they may again", async () => {
    const change = await open();
    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99" } });
    click("Change the details");
    set("Property address", "14 Palm Way");
    tab(/Documents/);
    click("Add a link");
    set("Name", "Survey");
    tab(/^Checklist/);
    set("Add an item at the end", "Radon test");
    click("Order survey");
    set("Checklist item name", "Order boundary survey");
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("heading", { name: "12 Palm Way" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "What you typed is not saved, and you cannot change this deal any more. Copy what you need before you leave this page.",
    );
    // Each word once, in a box that only shows it: no form is left open that would be refused.
    const boxes = screen.getAllByRole("textbox") as HTMLTextAreaElement[];
    expect(Object.fromEntries(boxes.map((box) => [box.labels?.[0]?.textContent, box.value]))).toEqual({
      Notes: "Gate code 99",
      Details: "Property address: 14 Palm Way",
      "Link not saved yet": "Name: Survey",
      Checklist: "New item: Radon test\nNew name for “Order survey”: Order boundary survey",
    });
    for (const box of boxes) expect(box).toHaveAttribute("readonly");
    // In the tabs that are not open too.
    expect(screen.queryByRole("button", { name: "Save notes", hidden: true })).toBeNull();
    expect(screen.queryByRole("form", { name: "Add a document link", hidden: true })).toBeNull();
    expect(closing()).toBe(true);
    state.role = "owner";
    await change(base());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Property address")).toHaveValue("14 Palm Way");
    expect(screen.getByLabelText("Add an item at the end")).toHaveValue("Radon test");
    expect(screen.getByLabelText("Checklist item name")).toHaveValue("Order boundary survey");
    expect(state.calls).toEqual([]);
    state.role = "assistant";
    // An item gone meanwhile is told of by those same boxes, not by a note to add it again, which they cannot.
    await change({ ...base(), checklist: base().checklist.filter((item) => item.id !== "b") });
    expect(screen.queryByText(/was removed somewhere else/)).toBeNull();
    expect(screen.getByRole("textbox", { name: "Checklist" })).toHaveValue("New item: Radon test\nNew name for “Order survey”: Order boundary survey");
  });

  it("a checklist date not saved is asked about and can be copied: refused, typed and not left, partly typed, emptied", async () => {
    const SENDING = "What you changed on this deal is still being saved. If you leave now, you may not see whether it worked.";
    const LOST = "What you typed on this deal and did not save is lost if you leave now.";
    const change = await open();
    const dateBox = () => screen.getByLabelText(/^Date for Order/) as HTMLInputElement;
    const says = (words: string) => {
      fireEvent.click(screen.getByRole("link", { name: "Back to deals", hidden: true }));
      const ask = screen.getByRole("alertdialog", { name: "Leave with changes not saved?" });
      expect(ask).toHaveTextContent(words);
      click("Stay here", within(ask));
    };
    state.held = [];
    // On its way: still being saved.
    fireEvent.change(dateBox(), { target: { value: "2027-01-09" } });
    await act(async () => void fireEvent.blur(dateBox()));
    says(SENDING);
    // Refused, and left in its box: lost if they leave.
    await act(async () => state.held!.shift()!(refusedLive("No.")));
    expect(dateBox()).toHaveValue("2027-01-09");
    expect(closing()).toBe(true);
    says(LOST);
    // Sending it is as it always was: one save, of that date.
    expect(state.calls.filter((call) => call.name === "transactions:updateChecklistItem")).toHaveLength(1);
    // Lost access: the date is there to be copied.
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("textbox", { name: "Checklist" })).toHaveValue("New date for “Order survey”: Jan 9, 2027");
    // Kept for when the right comes back, out of everyone's reach meanwhile: not seen, not reached by keyboard or reader.
    expect(dateBox()).not.toBeVisible();
    expect(dateBox().closest("[hidden]")).toHaveAttribute("inert");
    const reachable = () => screen.queryAllByLabelText(/^Date for/).filter((box) => !box.closest("[hidden], [inert]"));
    expect(reachable()).toEqual([]);
    expect(screen.getByText("Jan 5, 2027")).toBeVisible();
    state.role = "owner";
    await change(base());
    // With the right back, the same query finds the boxes: it is not empty whatever happens.
    expect(reachable()).toHaveLength(3);
    fireEvent.keyDown(dateBox(), { key: "Escape" });
    expect(closing()).toBe(false);
    // Typed and not left yet; emptied; partly typed.
    fireEvent.change(dateBox(), { target: { value: "2027-02-01" } });
    expect(closing()).toBe(true);
    fireEvent.change(dateBox(), { target: { value: "" } });
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("textbox", { name: "Checklist" })).toHaveValue("New date for “Order survey”: (emptied)");
    state.role = "owner";
    await change(base());
    fireEvent.keyDown(dateBox(), { key: "Escape" });
    Object.defineProperty(dateBox(), "validity", { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(dateBox(), { target: { value: "" } });
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("textbox", { name: "Checklist" })).toHaveValue("New date for “Order survey”: (partly typed)");
    expect(state.calls.filter((call) => call.name === "transactions:updateChecklistItem")).toHaveLength(1);
  });

  it("a date on its way is told until it is saved, typed over with that same date or not, and no longer once saved", async () => {
    const SENDING = "What you changed on this deal is still being saved. If you leave now, you may not see whether it worked.";
    const change = await open();
    const dateBox = () => screen.getByLabelText(/^Date for Order/) as HTMLInputElement;
    state.held = [];
    fireEvent.change(dateBox(), { target: { value: "2027-01-09" } });
    await act(async () => void fireEvent.blur(dateBox()));
    // Typed over while it is on its way, then back to the very date on its way: still on its way.
    fireEvent.change(dateBox(), { target: { value: "2027-01-10" } });
    fireEvent.change(dateBox(), { target: { value: "2027-01-09" } });
    expect(closing()).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Back to deals" }));
    expect(screen.getByRole("alertdialog", { name: "Leave with changes not saved?" })).toHaveTextContent(SENDING);
    click("Stay here", within(screen.getByRole("alertdialog")));
    await act(async () => void fireEvent.blur(dateBox()));
    expect(state.calls.filter((call) => call.name === "transactions:updateChecklistItem")).toHaveLength(1);
    // Saved: nothing more is told, before the deal shows it and after.
    await act(async () => state.held!.shift()!());
    expect(closing()).toBe(false);
    await change({ ...base(), checklist: base().checklist.map((item) => (item.id === "b" ? { ...item, dueDate: day("2027-01-09") } : item)) });
    expect(closing()).toBe(false);
    state.role = "assistant";
    await change(base());
    expect(screen.queryByRole("textbox", { name: "Checklist" })).toBeNull();
  });

  it("a date not saved on an item removed somewhere else goes with the item", async () => {
    const change = await open();
    state.held = [];
    const dateBox = () => screen.getByLabelText(/^Date for Order/) as HTMLInputElement;
    fireEvent.change(dateBox(), { target: { value: "2027-01-09" } });
    await act(async () => void fireEvent.blur(dateBox()));
    await act(async () => state.held!.shift()!(refusedLive("No.")));
    expect(closing()).toBe(true);
    await change({ ...base(), checklist: base().checklist.filter((item) => item.id !== "b") });
    expect(screen.queryByText(/was removed somewhere else/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(closing()).toBe(false);
  });

  it("with no deal, or no right to change it, what is on its way is said to be lost, as the boxes say", async () => {
    const LOST = "What you typed on this deal and did not save is lost if you leave now.";
    const change = await open();
    state.held = [];
    click("Order survey");
    set("Checklist item name", "Order boundary survey");
    await act(async () => void fireEvent.keyDown(screen.getByLabelText("Checklist item name"), { key: "Enter" }));
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("alert")).toHaveTextContent("What you typed is not saved");
    fireEvent.click(screen.getByRole("link", { name: "Back to deals" }));
    expect(screen.getByRole("alertdialog", { name: "Leave with changes not saved?" })).toHaveTextContent(LOST);
    click("Stay here", within(screen.getByRole("alertdialog")));
    state.role = "owner";
    await change(null);
    fireEvent.click(screen.getByRole("link", { name: "Back to deals" }));
    expect(screen.getByRole("alertdialog", { name: "Leave with changes not saved?" })).toHaveTextContent(LOST);
  });

  it("what is only on its way is said to be still being saved, not lost; once it is saved nothing is asked", async () => {
    const SENDING = "What you changed on this deal is still being saved. If you leave now, you may not see whether it worked.";
    const LOST = "What you typed on this deal and did not save is lost if you leave now.";
    state.documents = [{ _id: "d1", name: "Old survey", url: "https://a.com", category: "other", uploadedAt: 1 }];
    await open();
    const says = (words: string) => {
      fireEvent.click(screen.getByRole("link", { name: "Back to deals", hidden: true }));
      const ask = screen.getByRole("alertdialog", { name: "Leave with changes not saved?" });
      expect(ask).toHaveTextContent(words);
      click("Stay here", within(ask));
    };
    const answer = async (failure?: Error) => {
      await waitFor(() => expect(state.held).not.toHaveLength(0));
      await act(async () => state.held!.shift()!(failure));
    };
    state.held = [];
    const add = screen.getByLabelText("Add an item at the end");
    set("Add an item at the end", "Radon test");
    says(LOST);
    await act(async () => void fireEvent.submit(add.closest("form")!));
    says(SENDING);
    // The next one, typed meanwhile, would be lost.
    set("Add an item at the end", "Termite report");
    says(LOST);
    set("Add an item at the end", "");
    await answer();
    expect(closing()).toBe(false);
    // Refused, it is not on its way any more.
    set("Add an item at the end", "Radon test");
    await act(async () => void fireEvent.submit(add.closest("form")!));
    await answer(refused("no"));
    says(LOST);
    // Nor once the box is empty again: it still says "Not added" below.
    set("Add an item at the end", "");
    says(LOST);
    click("Hide this");
    expect(closing()).toBe(false);

    click("Order survey");
    set("Checklist item name", "Order boundary survey");
    says(LOST);
    await act(async () => void fireEvent.keyDown(screen.getByLabelText("Checklist item name"), { key: "Enter" }));
    says(SENDING);
    await answer();
    expect(closing()).toBe(false);

    click("Change the details");
    set("Property address", "14 Palm Way");
    await act(async () => click("Save changes"));
    says(SENDING);
    // Saved while the question is open: it no longer says anything is lost.
    fireEvent.click(screen.getByRole("link", { name: "Back to deals" }));
    await answer();
    expect(screen.getByRole("alertdialog", { name: "Leave with changes not saved?" })).toHaveTextContent("Nothing here is waiting to be saved any more.");
    click("Stay here", within(screen.getByRole("alertdialog")));

    tab(/^Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99" } });
    await act(async () => click("Save notes"));
    says(SENDING);
    await answer();

    tab(/Documents/);
    click("Add a link");
    set("Name", "Survey");
    set("Web address", "https://x.test/s");
    says(LOST);
    // Another document being deleted meanwhile does not save this one.
    click("Delete the link to Old survey");
    await act(async () => click(/^Delete/, within(screen.getByRole("alertdialog"))));
    says(LOST);
    await answer();
    await act(async () => void fireEvent.submit(screen.getByRole("form", { name: "Add a document link" })));
    says(SENDING);
    await answer();
    expect(closing()).toBe(false);
  });

  it("an item on its way when the deal goes is not lost either", async () => {
    const change = await open();
    state.held = [];
    set("Add an item at the end", "Radon test");
    await act(async () => void fireEvent.submit(screen.getByLabelText("Add an item at the end").closest("form")!));
    await change(null);
    expect(screen.getByLabelText("Checklist")).toHaveValue("New item: Radon test");
  });

  it("closing the tab asks while something is typed, and no more once it is saved, put back or canceled", async () => {
    await open();
    expect(closing()).toBe(false);
    tab(/^Notes/);
    const notes = (value: string) => fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value } });
    click("Change the notes");
    expect(closing()).toBe(false);
    notes("Gate code 99");
    expect(closing()).toBe(true);
    notes("Gate code 12");
    expect(closing()).toBe(false);
    notes("Gate code 99");
    await act(async () => click("Save notes"));
    expect(closing()).toBe(false);
    for (const press of ["Cancel", "Save changes"]) {
      click("Change the details");
      expect(closing()).toBe(false);
      set("Property address", "14 Palm Way");
      expect(closing()).toBe(true);
      await act(async () => click(press, within(screen.getByRole("form", { name: "Deal details" }))));
      expect(closing()).toBe(false);
    }
    tab(/Documents/);
    click("Add a link");
    expect(closing()).toBe(false);
    set("Name", "Survey");
    expect(closing()).toBe(true);
    click("Cancel", within(screen.getByRole("form", { name: "Add a document link" })));
    expect(closing()).toBe(false);
  });

  it("an item removed somewhere else while its name is typed: the words stay, and can be closed; removed here, they go with it", async () => {
    const without = { ...base(), checklist: base().checklist.filter((item) => item.id !== "b") };
    const change = await open();
    click("Order survey");
    set("Checklist item name", "Order boundary survey");
    await change(without);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "“Order survey” was removed somewhere else while you were changing its name. You typed: “Order boundary survey”. To keep it, add it as a new item.",
    );
    expect(closing()).toBe(true);
    click("Close the note about Order survey");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(closing()).toBe(false);
    cleanup();
    state.deal = base();
    const mine = await open();
    click("Order survey");
    set("Checklist item name", "Order boundary survey");
    click("Remove Order survey");
    await act(async () => click("Remove", within(screen.getByRole("alertdialog"))));
    await mine(without);
    expect(screen.queryByText(/was removed somewhere else/)).toBeNull();
    expect(closing()).toBe(false);
  });
});

describe("where the deal stands", () => {
  it("asks before closing or canceling, and not before marking as under contract", async () => {
    await open();
    click("It is under contract");
    await waitFor(() => expect(last("transactions:updateStatus")).toEqual({ id: "t1", status: "pending" }));
    state.calls = [];
    // Switched off until the answer to the one before is in.
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel the deal" })).toBeEnabled());
    click("Cancel the deal");
    expect(last("transactions:updateStatus")).toBeUndefined();
    const ask = within(screen.getByRole("alertdialog"));
    expect(ask.getByText(/moves to your Canceled list and keeps its checklist, notes and documents. You can reopen it./)).toBeInTheDocument();
    click("Cancel the deal", ask);
    await waitFor(() => expect(last("transactions:updateStatus")).toEqual({ id: "t1", status: "canceled" }));
    cleanup();

    await open({ status: "pending" });
    click("Close the deal");
    expect(screen.getByText(/2 checklist items are not ticked/)).toBeInTheDocument();
    click("Close the deal", within(screen.getByRole("alertdialog")));
    await waitFor(() => expect(last("transactions:updateStatus")).toEqual({ id: "t1", status: "closed" }));
  });

  it("reopens a closed deal as under contract and a canceled one as active", async () => {
    await open({ status: "closed" });
    expect(screen.queryByRole("button", { name: /Cancel the deal/ })).not.toBeInTheDocument();
    click("Reopen as under contract");
    await waitFor(() => expect(last("transactions:updateStatus")).toEqual({ id: "t1", status: "pending" }));
    cleanup();
    await open({ status: "canceled" });
    click("Reopen as active");
    await waitFor(() => expect(last("transactions:updateStatus")).toEqual({ id: "t1", status: "active" }));
  });

  it("says how many documents a delete takes, and that the uploaded ones go for good, and offers canceling instead, then goes back to the list", async () => {
    state.documents = [{ _id: "d1", name: "A", url: "https://a.com", category: "other", uploadedAt: 1 }, { _id: "d2", name: "B", url: "https://b.com", category: "other", uploadedAt: 1, uploaded: true }];
    await open();
    click("Delete deal");
    const ask = within(screen.getByRole("alertdialog"));
    expect(
      ask.getByText(
        "Its checklist, notes, timeline and 2 documents go with it. The file uploaded here is deleted too. This cannot be undone. To keep a record of it, cancel the deal instead. Canceled deals stay on your list.",
      ),
    ).toBeInTheDocument();
    click("Delete for good", ask);
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/transactions"));
    expect(last("transactions:remove")).toEqual({ id: "t1" });
  });

  it("keeps the deal on the screen when a delete is refused, and waits for the true number of documents", async () => {
    state.documents = undefined;
    await open();
    expect(screen.getByRole("button", { name: "Loading…" })).toBeDisabled();
    cleanup();
    state.documents = [];
    await open();
    click("Delete deal");
    expect(screen.getByText(/Its checklist, notes and timeline go with it/)).toBeInTheDocument();
    state.failure = refused("You can look at this workspace but not change it.");
    click("Delete for good");
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("You can look at this workspace but not change it."));
    expect(state.push).not.toHaveBeenCalled();
  });
});

describe("documents, notes and timeline", () => {
  it("adds only a web address, with the reason beside the box, and no grey text in any box", async () => {
    await open();
    tab(/Documents/);
    expect(screen.getByText(/^Upload a file here, or add a link/)).toBeInTheDocument();
    click("Add a link");
    for (const label of ["Name", "Web address", "Signing page (optional)"]) expect(screen.getByLabelText(label)).not.toHaveAttribute("placeholder");
    click("Save link");
    expect(screen.getByText("Enter a name for the document.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Signed contract" } });
    fireEvent.change(screen.getByLabelText("Web address"), { target: { value: "javascript:alert(1)" } });
    click("Save link");
    expect(screen.getByText("That is not a web address that can be opened. Copy the document's link and paste it here.")).toBeInTheDocument();
    expect(last("documents:create")).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Web address"), { target: { value: "https://drive.example.com/1" } });
    click("Save link");
    await waitFor(() =>
      expect(last("documents:create")).toEqual({ transactionId: "t1", name: "Signed contract", url: "https://drive.example.com/1", category: "contract", externalSignUrl: undefined }),
    );
  });

  const pdf = (name = "Signed contract.pdf", size = 5) => new File([new Uint8Array(size)], name, { type: "application/pdf" });
  const chooseFile = (file: File) => fireEvent.change(screen.getByLabelText("File"), { target: { files: [file] } });
  const sent = (answer: () => Promise<Partial<Response>>) => {
    const fetched = vi.fn(answer);
    vi.stubGlobal("fetch", fetched);
    return fetched;
  };
  const stored = async () => ({ ok: true, json: async () => ({ storageId: "s1" }) });

  it("uploads a file: the limits are said first, its name is filled in, and it is kept on the deal", async () => {
    const fetched = sent(stored);
    await open();
    tab(/Documents/);
    click("Upload a file");
    expect(screen.getByLabelText("File")).toHaveAccessibleDescription("One PDF, JPG or PNG, up to 20 MB. For a Word file, save it as a PDF first.");
    click("Upload file");
    expect(screen.getByText("Choose a file.")).toBeInTheDocument();
    chooseFile(pdf());
    expect(screen.queryByText("Choose a file.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Signed contract");
    // Another file, another name; a name they typed stays.
    chooseFile(pdf("Offer.pdf"));
    expect(screen.getByLabelText("Name")).toHaveValue("Offer");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Our offer" } });
    const file = pdf();
    chooseFile(file);
    click("Upload file");
    await waitFor(() => expect(last("documents:addFile")).toEqual({ transactionId: "t1", name: "Our offer", category: "contract", externalSignUrl: undefined, storageId: "s1" }));
    // Noted as soon as it arrived, before it is kept: one never kept is cleared away.
    expect(state.calls.map((call) => call.name).filter((name) => name.startsWith("documents:"))).toEqual([
      "documents:generateUploadUrl", "documents:noteUpload", "documents:addFile",
    ]);
    expect(last("documents:noteUpload")).toEqual({ storageId: "s1" });
    expect(fetched).toHaveBeenCalledExactlyOnceWith("https://upload.test/1", { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(last("documents:create")).toBeUndefined();
  });

  it("a file's name and kind come from its name, a kind chosen stays, and a name already there is said, not refused", async () => {
    state.documents = [{ _id: "d1", name: "Inspection report 14 heron lane", url: "https://a.com", category: "inspection", uploadedAt: 1 }];
    await open();
    tab(/Documents/);
    click("Upload a file");
    chooseFile(pdf("inspection-report-14-heron-lane.pdf"));
    expect(screen.getByLabelText("Name")).toHaveValue("Inspection report 14 heron lane");
    expect(screen.getByLabelText("Kind")).toHaveValue("inspection");
    expect(screen.getByText("You already have a file with this name here.")).toHaveAttribute("role", "status");
    // Only said: it can still be uploaded.
    expect(screen.getByRole("button", { name: "Upload file" })).toBeEnabled();
    chooseFile(pdf("signed_purchase_contract.pdf"));
    expect(screen.getByLabelText("Name")).toHaveValue("Signed purchase contract");
    expect(screen.getByLabelText("Kind")).toHaveValue("contract");
    expect(screen.queryByText(/already have/)).toBeNull();
    // A name that says two kinds, or none, guesses nothing.
    chooseFile(pdf("inspection-report.pdf"));
    chooseFile(pdf("title-insurance.pdf"));
    expect(screen.getByLabelText("Kind")).toHaveValue("contract");
    // A kind they chose stays.
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "hoa" } });
    chooseFile(pdf("inspection.pdf"));
    expect(screen.getByLabelText("Kind")).toHaveValue("hoa");
    // The same name typed by hand is said too, whatever its capitals.
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "INSPECTION REPORT 14 heron lane " } });
    expect(screen.getByText("You already have a file with this name here.")).toBeInTheDocument();
  });

  it("keeps a file without waiting for its note", async () => {
    sent(stored);
    await open();
    tab(/Documents/);
    click("Upload a file");
    chooseFile(pdf());
    state.noteHangs = true;
    click("Upload file");
    await waitFor(() => expect(last("documents:addFile")).toMatchObject({ storageId: "s1" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "Upload a document" })).toBeNull());
  });

  it("a file that waited so long it was cleared away is sent again on the next press, once, and says so", async () => {
    const gates: (() => void)[] = [];
    let n = 0;
    const fetched = sent(() => {
      const storageId = `s${++n}`;
      return new Promise((done) => gates.push(() => done({ ok: true, json: async () => ({ storageId }) })));
    });
    const notThere = { ok: false, message: "The file did not upload. Check your connection and try again." };
    // In the page and empty from the start, so that what comes into it is read out.
    const again = () => document.getElementById("document-again");
    const sign = () => screen.getByLabelText("Signing page (optional)");
    const uploads = () => state.calls.filter((call) => call.name === "documents:addFile").map((call) => call.args.storageId);
    await open();
    tab(/Documents/);
    click("Upload a file");
    chooseFile(pdf());
    expect(again()).toHaveAttribute("role", "status");
    expect(again()).toHaveTextContent(/^$/);
    // Kept in what a screen reader reads while empty: drawn out of sight, never display:none.
    expect(again()).toHaveClass("sr-only");
    expect(again()).not.toHaveClass("hidden");
    // Arrived while the signing page is no link: it waits for the next press.
    await act(async () => click("Upload file"));
    fireEvent.change(sign(), { target: { value: "not a link" } });
    await act(async () => gates.shift()!());
    await waitFor(() => expect(sign()).toHaveFocus());
    // Pressed again a day later: it was cleared away meanwhile.
    fireEvent.change(sign(), { target: { value: "" } });
    state.keptNext = [notThere];
    await act(async () => click("Upload file"));
    await waitFor(() => expect(gates).toHaveLength(1));
    expect(again()).toHaveTextContent(/^The file you sent earlier is no longer here, so it is being sent again\.$/);
    expect(again()).not.toHaveClass("sr-only");
    expect(screen.queryByText(notThere.message)).toBeNull();
    await act(async () => gates.shift()!());
    await waitFor(() => expect(screen.queryByRole("form", { name: "Upload a document" })).toBeNull());
    expect(uploads()).toEqual(["s1", "s2"]);
    expect(fetched).toHaveBeenCalledTimes(2);

    // Not there even when sent again: said as it is, and not sent a third time.
    click("Upload a file");
    chooseFile(pdf());
    await act(async () => click("Upload file"));
    fireEvent.change(sign(), { target: { value: "not a link" } });
    await act(async () => gates.shift()!());
    fireEvent.change(sign(), { target: { value: "" } });
    state.keptNext = [notThere, notThere];
    await act(async () => click("Upload file"));
    await act(async () => gates.shift()!());
    await waitFor(() => expect(screen.getByText(notThere.message)).toBeInTheDocument());
    expect(fetched).toHaveBeenCalledTimes(4);
    expect(screen.queryByText(/being sent again/)).toBeNull();
    expect(again()).toBeInTheDocument();
  });

  it("keeps a file as ever when it could not be noted", async () => {
    sent(stored);
    await open();
    tab(/Documents/);
    click("Upload a file");
    chooseFile(pdf());
    state.noteFails = true;
    click("Upload file");
    await waitFor(() => expect(last("documents:addFile")).toMatchObject({ storageId: "s1" }));
    expect(state.toast.error).not.toHaveBeenCalled();
  });

  it("sends nothing for a file that cannot be kept, and says why beside the box", async () => {
    const fetched = sent(stored);
    await open();
    tab(/Documents/);
    click("Upload a file");
    chooseFile(new File(["x"], "offer.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Only PDF, JPG and PNG files can be kept here. Save a Word file as a PDF first, or add a link to it.");
    chooseFile(pdf("big.pdf", 20 * 1024 * 1024 + 1));
    expect(screen.getByRole("alert")).toHaveTextContent("That file is larger than 20 MB.");
    click("Upload file");
    expect(fetched).not.toHaveBeenCalled();
    expect(state.calls).toEqual([]);
  });

  it("offers all its files as one ZIP, also to someone who may only look", async () => {
    state.role = "assistant";
    const doc = (id: string) => ({ _id: id, name: id, url: "", uploaded: true, size: 3 * 1024 * 1024, category: "contract", uploadedAt: 1 });
    state.documents = [doc("d1"), doc("d2")];
    await open();
    tab(/Documents/);
    expect(screen.getByRole("button", { name: "Download all 2 files (6 MB)" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Upload a file" })).toBeNull();
  });

  it("an upload that fails, or is refused, says why and keeps what was typed to try again", async () => {
    sent(async () => { throw new TypeError("Failed to fetch"); });
    await open();
    tab(/Documents/);
    click("Upload a file");
    chooseFile(pdf());
    click("Upload file");
    expect(await screen.findByText("The file did not upload. Check your connection and try again.")).toBeInTheDocument();
    expect(last("documents:addFile")).toBeUndefined();
    sent(async () => ({ ok: false }));
    click("Upload file");
    await waitFor(() => expect(state.calls.filter((call) => call.name === "documents:generateUploadUrl")).toHaveLength(2));
    expect(await screen.findByText("The file did not upload. Check your connection and try again.")).toBeInTheDocument();
    sent(stored);
    state.kept = { ok: false, message: "Deal not found. It may have been deleted." };
    click("Upload file");
    expect(await screen.findByText("Deal not found. It may have been deleted.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Signed contract");
    expect(state.toast.error).not.toHaveBeenCalled();
    // One about another box is said at that box.
    for (const [message, label] of [
      ["Keep the name to 200 characters.", "Name"],
      ["That is not a web address that can be opened. Copy the document's link and paste it here.", "Signing page (optional)"],
    ]) {
      state.kept = { ok: false, message };
      click("Upload file");
      await waitFor(() => expect(screen.getByLabelText(label)).toHaveAccessibleDescription(expect.stringContaining(message)));
      expect(screen.getByLabelText("File")).not.toHaveAccessibleDescription(expect.stringContaining(message));
      await waitFor(() => expect(screen.getByRole("button", { name: "Upload file" })).toBeEnabled());
    }
    state.kept = { ok: true };
    click("Upload file");
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
  });

  it("an uploaded file says so, and that deleting it is for good; someone who may only look can open it and nothing else", async () => {
    state.documents = [{ _id: "d1", name: "Contract", url: "", uploaded: true, category: "contract", uploadedAt: day("2026-12-09T12:00:00Z") }];
    await open();
    tab(/Documents \(1\)/);
    expect(screen.getByText(/^Contract · uploaded Dec 9, 2026$/)).toBeInTheDocument();
    click("Delete the file Contract");
    expect(screen.getByText("It was uploaded here, so it is deleted for good. This cannot be undone.")).toBeInTheDocument();
    click("Delete file");
    await waitFor(() => expect(last("documents:remove")).toEqual({ id: "d1" }));
    cleanup();
    state.role = "assistant";
    await open();
    tab(/Documents \(1\)/);
    // Through our own address, which asks who is opening it; nobody is offered a storage address.
    expect(screen.getByRole("link", { name: "Contract (opens in a new tab)" })).toHaveAttribute("href", "/dashboard/transactions/files/d1");
    expect(screen.queryByRole("button", { name: /Upload a file|Add a link|Delete/ })).not.toBeInTheDocument();
  });

  it("a deal with the most there can be takes no more, either way, and says why", async () => {
    state.documents = Array.from({ length: 200 }, (_, n) => ({ _id: `d${n}`, name: `${n}`, url: "https://a.com", category: "other", uploadedAt: 1 }));
    await open();
    tab(/Documents \(200\)/);
    for (const name of ["Upload a file", "Add a link"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
      expect(screen.getByRole("button", { name })).toHaveAccessibleDescription("A deal holds 200 documents at most. Delete one you do not need first.");
    }
  });

  it("names every link, says when one cannot be opened, and asks before deleting", async () => {
    state.documents = [
      { _id: "d1", name: "Contract", url: "https://a.com", externalSignUrl: "https://sign.com", category: "contract", uploadedAt: 1 },
      { _id: "d2", name: "Old", url: "", category: "other", uploadedAt: 1 },
    ];
    await open();
    tab(/Documents \(2\)/);
    expect(screen.getByRole("link", { name: "Contract (opens in a new tab)" })).toHaveAttribute("href", "https://a.com");
    expect(screen.getByRole("link", { name: "Open the signing page for Contract (opens in a new tab)" })).toHaveAttribute("href", "https://sign.com");
    expect(screen.getByText(/This link cannot be opened/)).toBeInTheDocument();
    click("Delete the link to Contract");
    expect(last("documents:remove")).toBeUndefined();
    expect(screen.getByText("Only the link goes. The document stays where you keep it.")).toBeInTheDocument();
    click("Delete link");
    await waitFor(() => expect(last("documents:remove")).toEqual({ id: "d1" }));
  });

  it("keeps half-typed notes while another tab is open and when a save is refused", async () => {
    await open();
    tab(/Notes/);
    click("Change the notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "Gate code 99" } });
    tab(/Checklist/);
    tab(/Notes/);
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("Gate code 99");
    state.failure = refusedLive("Keep the notes to 10,000 characters.");
    click("Save notes");
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith("Keep the notes to 10,000 characters."));
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("Gate code 99");
    // Nothing asked of the server depends on the date, so midnight does not load the page again.
    expect(state.asked.filter((call) => call.name === "transactions:get").every((call) => JSON.stringify(call.args) === '{"id":"t1"}')).toBe(true);
  });

  it("puts the timeline in words, newest first, with older lines too, and says when it is cut", async () => {
    await open({ timelineMore: true });
    tab(/Timeline/);
    const lines = within(screen.getByRole("list", { name: "Timeline, newest first" })).getAllByRole("listitem").map((line) => line.textContent);
    expect(lines[0]).toContain("Ticked: Final walkthrough");
    expect(lines[1]).toContain("Deal started");
    expect(screen.getByText("Only the newest 2 lines are shown.")).toBeInTheDocument();
  });
});

describe("what a new person met on the deal's page", () => {
  it("a closing date only partly typed in the details is refused at its box, never saved as emptied, and asked about as partly typed", async () => {
    const change = await open();
    click("Change the details");
    const box = () => screen.getByLabelText("Closing date (optional)") as HTMLInputElement;
    const whole = (yes: boolean) => Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: !yes, valid: yes } });
    whole(false);
    fireEvent.change(box(), { target: { value: "" } });
    click("Save changes");
    expect(screen.getByText(CLOSING_PARTLY)).toBeInTheDocument();
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(box()).toHaveAccessibleDescription(expect.stringContaining(CLOSING_PARTLY));
    expect(box()).toHaveFocus();
    await act(async () => undefined);
    expect(last("transactions:update")).toBeUndefined();
    // Not "(emptied)": what is in the box is a date not finished.
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("textbox", { name: "Details" })).toHaveValue("Closing date: (partly typed)");
    state.role = "owner";
    await change(base());
    // Finished, the line goes at once, and it is saved.
    whole(true);
    fireEvent.change(box(), { target: { value: "2027-02-01" } });
    expect(screen.queryByText(CLOSING_PARTLY)).toBeNull();
    expect(box()).not.toHaveAttribute("aria-invalid");
    click("Save changes");
    await waitFor(() => expect(last("transactions:update")).toMatchObject({ closingDate: day("2027-02-01") }));
  });

  it("a closing date emptied a part at a time by keyboard is emptied, not partly typed: the box is asked at saving", async () => {
    await open();
    click("Change the details");
    const box = () => screen.getByLabelText("Closing date (optional)") as HTMLInputElement;
    const whole = (yes: boolean) => Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: !yes, valid: yes } });
    // The month goes: the box reads "" and is not whole.
    whole(false);
    fireEvent.change(box(), { target: { value: "" } });
    // The day and the year go: still "", so no change is sent, but now the box is empty and whole.
    whole(true);
    fireEvent.change(box(), { target: { value: "" } });
    click("Save changes");
    expect(screen.queryByText(CLOSING_PARTLY)).toBeNull();
    await waitFor(() => expect(last("transactions:update")).toEqual({ id: "t1", clearFields: ["closingDate"], expected: { closingDate: day("2027-01-15") } }));
  });

  it("a closing date half typed into an empty box sends no change, and is still refused, and told as unsaved once a key is let go", async () => {
    await open({ closingDate: undefined });
    click("Change the details");
    const box = () => screen.getByLabelText("Closing date (optional)") as HTMLInputElement;
    Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.keyUp(box(), { key: "3" });
    expect(!window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
    fireEvent.change(screen.getByLabelText("Price (optional)"), { target: { value: "1" } });
    click("Save changes");
    expect(screen.getByText(CLOSING_PARTLY)).toBeInTheDocument();
    expect(box()).toHaveFocus();
    await act(async () => undefined);
    expect(last("transactions:update")).toBeUndefined();
  });

  it("a checklist date emptied a part at a time is told as emptied, not partly typed, once a key is let go", async () => {
    const change = await open();
    const box = () => screen.getByLabelText("Date for Order survey") as HTMLInputElement;
    Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(box(), { target: { value: "" } });
    Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: false, valid: true } });
    fireEvent.keyUp(box(), { key: "Backspace" });
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("textbox", { name: "Checklist" })).toHaveValue("New date for “Order survey”: (emptied)");
  });

  it("a checklist date refused while a half date was put back says only that it was not saved", async () => {
    await open();
    const box = () => screen.getByLabelText("Date for Order survey") as HTMLInputElement;
    const line = () => document.getElementById("deal-item-b-date-after")!;
    state.held = [];
    fireEvent.change(box(), { target: { value: "2027-01-09" } });
    await act(async () => void fireEvent.blur(box()));
    Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(box(), { target: { value: "" } });
    await act(async () => void fireEvent.blur(box()));
    Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: false, valid: true } });
    expect(line()).toHaveTextContent(NOT_WHOLE);
    await act(async () => state.held!.shift()!(refusedLive("No.")));
    expect(screen.getByText(/This date is not saved/)).toBeInTheDocument();
    expect(line()).toBeEmptyDOMElement();
    expect(box()).toHaveAccessibleDescription(expect.stringContaining("This date is not saved"));
  });

  it("a red line in the details goes as soon as its box would do, and one still wrong stays", async () => {
    await open();
    click("Change the details");
    fireEvent.change(screen.getByLabelText("Property address"), { target: { value: " " } });
    fireEvent.change(screen.getByLabelText("Price (optional)"), { target: { value: "lots" } });
    click("Save changes");
    expect(screen.getByText("Enter the property address.")).toBeInTheDocument();
    expect(document.getElementById("deal-price-problem")).toHaveClass("text-error");
    fireEvent.change(screen.getByLabelText("Property address"), { target: { value: "14 Heron Lane" } });
    expect(screen.queryByText("Enter the property address.")).toBeNull();
    expect(screen.getByLabelText("Property address")).not.toHaveAttribute("aria-invalid");
    fireEvent.change(screen.getByLabelText("Price (optional)"), { target: { value: "still lots" } });
    expect(screen.getByLabelText("Price (optional)")).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(screen.getByLabelText("Price (optional)"), { target: { value: "412,500" } });
    expect(screen.getByLabelText("Price (optional)")).not.toHaveAttribute("aria-invalid");
    expect(document.getElementById("deal-price-problem")).toBeNull();
  });

  it("a checklist date that is not whole is put back and says why at its box; one saved says Saved, quietly, for a moment", async () => {
    await open();
    const box = () => screen.getByLabelText("Date for Order survey") as HTMLInputElement;
    const whole = (yes: boolean) => Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: !yes, valid: yes } });
    const line = () => document.getElementById("deal-item-b-date-after")!;
    // In the page from the start, so that what comes into it is read out.
    expect(line()).toHaveAttribute("role", "status");
    expect(line()).toHaveClass("sr-only");
    fireEvent.change(box(), { target: { value: "2027-01-07" } });
    whole(false);
    fireEvent.change(box(), { target: { value: "" } });
    await act(async () => void fireEvent.blur(box()));
    expect(box()).toHaveValue("2027-01-05");
    expect(line()).toHaveTextContent(NOT_WHOLE);
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(box()).toHaveAccessibleDescription(NOT_WHOLE);
    expect(last("transactions:updateChecklistItem")).toBeUndefined();
    // Typing again takes it away.
    whole(true);
    fireEvent.change(box(), { target: { value: "2027-01-08" } });
    expect(line()).toBeEmptyDOMElement();
    expect(box()).not.toHaveAttribute("aria-invalid");
    await act(async () => void fireEvent.blur(box()));
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "b", dueDate: day("2027-01-08") }));
    await waitFor(() => expect(line()).toHaveTextContent(/^Saved$/));
    expect(line()).not.toHaveClass("text-error");
    // A refused one says nothing of the kind.
    expect(screen.queryByText(/This date is not saved/)).toBeNull();
    await waitFor(() => expect(line()).toBeEmptyDOMElement(), { timeout: 6000 });
  }, 12000);

  it("opened from a date elsewhere, the deal is scrolled to that line, which has the keys; once only", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      window.location.hash = "#deal-item-b";
      const change = await open();
      expect(document.getElementById("deal-item-b")).toHaveFocus();
      expect(scrolled).toHaveBeenCalledTimes(1);
      await change({ ...base(), price: 420000 });
      expect(scrolled).toHaveBeenCalledTimes(1);
      cleanup();
      window.location.hash = "#deal-closing";
      await open();
      expect(document.getElementById("deal-closing")).toHaveFocus();
      // Where the keys are can be seen, as on a checklist line.
      expect(document.getElementById("deal-closing")).toHaveClass("focus:ring-3");
      expect(document.getElementById("deal-closing")).toHaveTextContent("Closing Jan 15, 2027");
    } finally {
      window.location.hash = "";
      Element.prototype.scrollIntoView = before;
    }
  });

  it("on a phone no tab is off the edge, and each tick box has a 40 by 40 place to tap", async () => {
    await open();
    expect(screen.getByRole("tablist")).toHaveClass("flex-wrap");
    expect(screen.getByRole("checkbox", { name: "Order survey" })).toHaveClass("after:-inset-3");
  });
});

describe("one closing date, and what a deal says of its dates", () => {
  const closingLine = { id: "z", title: "Attend closing", order: 3, completed: false, closing: true };

  it("the closing line shows the deal's closing date, and changing it there changes the deal's, over what it showed", async () => {
    await open({ checklist: [...base().checklist, closingLine] });
    const box = () => screen.getByLabelText("Date for Attend closing") as HTMLInputElement;
    expect(box()).toHaveValue("2027-01-15");
    expect(screen.getByText("The deal’s closing date")).toBeInTheDocument();
    fireEvent.change(box(), { target: { value: "2027-01-20" } });
    await act(async () => void fireEvent.blur(box()));
    await waitFor(() => expect(last("transactions:update")).toEqual({ id: "t1", closingDate: day("2027-01-20"), expected: { closingDate: day("2027-01-15") } }));
    expect(last("transactions:updateChecklistItem")).toBeUndefined();
    // As from the details: the other open dates can be moved with it.
    expect(await screen.findByText(/The closing date moved by 5 days/)).toBeInTheDocument();
  });

  it("the closing line's change, refused as changed somewhere else, says so and is kept to send again", async () => {
    state.updated = { ok: false, changed: ["closingDate"] };
    const change = await open({ checklist: [...base().checklist, closingLine] });
    const box = () => screen.getByLabelText("Date for Attend closing") as HTMLInputElement;
    fireEvent.change(box(), { target: { value: "2027-01-20" } });
    await act(async () => void fireEvent.blur(box()));
    await waitFor(() => expect(state.toast.error).toHaveBeenCalledWith(CLOSING_CROSSED));
    expect(box()).toHaveValue("2027-01-20");
    expect(screen.getByText(/This date is not saved/)).toBeInTheDocument();
    // As the words say: the date it has now is at the top of the page, and theirs is still in the box.
    await change({ ...base(), closingDate: day("2027-01-18"), checklist: [...base().checklist, closingLine] });
    expect(document.getElementById("deal-closing")).toHaveTextContent("Jan 18, 2027");
    expect(box()).toHaveValue("2027-01-20");
  });

  it("a date the closing line had of its own is said once, and can be made the closing date or let go", async () => {
    await open({ checklist: [...base().checklist, { ...closingLine, dueDate: day("2026-12-16") }] });
    expect(screen.getByText("This line had a date of its own, Dec 16, 2026. It now shows the deal’s closing date instead.")).toBeInTheDocument();
    // Used nowhere else: the line shows the deal's date, and is not late for it.
    expect(screen.getByLabelText("Date for Attend closing")).toHaveValue("2027-01-15");
    click("Let it go");
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "z", clearDueDate: true }));
    expect(last("transactions:update")).toBeUndefined();
    state.calls = [];
    click("Make Dec 16, 2026 the closing date");
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "z", clearDueDate: true }));
    expect(last("transactions:update")).toEqual({ id: "t1", closingDate: day("2026-12-16"), expected: { closingDate: day("2027-01-15") } });
    // The same date on the line and the deal: nothing to say.
    cleanup();
    await open({ checklist: [...base().checklist, { ...closingLine, dueDate: day("2027-01-15") }] });
    expect(screen.queryByText(/had a date of its own/)).toBeNull();
  });

  it("the closing line's change is sent over the date shown when typing began, so a colleague's change meanwhile is not saved over", async () => {
    const change = await open({ checklist: [...base().checklist, closingLine] });
    const box = () => screen.getByLabelText("Date for Attend closing") as HTMLInputElement;
    fireEvent.change(box(), { target: { value: "2027-01-20" } });
    // A colleague saves Jan 18 while this is typed.
    await change({ ...base(), closingDate: day("2027-01-18"), checklist: [...base().checklist, closingLine] });
    await act(async () => void fireEvent.blur(box()));
    await waitFor(() => expect(last("transactions:update")).toEqual({ id: "t1", closingDate: day("2027-01-20"), expected: { closingDate: day("2027-01-15") } }));
  });

  it("with no closing date, the closing line's own date is shown, counts, is changed as its own, and can be made the closing date", async () => {
    await open({ closingDate: undefined, checklist: [...base().checklist, { ...closingLine, dueDate: day("2026-12-05") }] });
    const box = () => screen.getByLabelText("Date for Attend closing") as HTMLInputElement;
    expect(box()).toHaveValue("2026-12-05");
    expect(within(box().closest("li")!).getByText("Late")).toBeInTheDocument();
    expect(screen.queryByText("The deal’s closing date")).toBeNull();
    expect(screen.getByText("This line has a date of its own, Dec 5, 2026, and the deal has no closing date.")).toBeInTheDocument();
    fireEvent.change(box(), { target: { value: "2026-12-08" } });
    await act(async () => void fireEvent.blur(box()));
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "z", dueDate: day("2026-12-08") }));
    expect(last("transactions:update")).toBeUndefined();
    state.calls = [];
    click("Make Dec 5, 2026 the closing date");
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "z", clearDueDate: true }));
    expect(last("transactions:update")).toEqual({ id: "t1", closingDate: day("2026-12-05"), expected: { closingDate: null } });
  });

  it("the own date's two links give way to Saving… while one is saved", async () => {
    await open({ checklist: [...base().checklist, { ...closingLine, dueDate: day("2026-12-16") }] });
    state.held = [];
    click("Let it go");
    expect(screen.queryByRole("button", { name: "Let it go" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Make Dec 16, 2026 the closing date" })).toBeNull();
    await waitFor(() => expect(state.held).toHaveLength(1));
    await act(async () => state.held!.shift()!());
    expect(screen.getByRole("button", { name: "Let it go" })).toBeInTheDocument();
  });

  it("offers to move the open dates only when a date other than the closing date is there to move", async () => {
    await open({ checklist: [{ ...closingLine, order: 0 }, { id: "a", title: "Deposit received", order: 1, completed: false }] });
    expect(screen.getByLabelText("Date for Attend closing")).toHaveValue("2027-01-15");
    expect(screen.queryByRole("button", { name: /Move open dates/ })).toBeNull();
  });

  it("says a deal started under contract was started so", async () => {
    await open({ status: "pending", timeline: [{ action: "created", timestamp: 1, details: "Deal created, already under contract" }] });
    tab(/Timeline/);
    expect(screen.getByText("Deal started, already under contract")).toBeInTheDocument();
    cleanup();
    await open({ timeline: [{ action: "created", timestamp: 1, details: "Transaction created as seller" }] });
    tab(/Timeline/);
    expect(screen.getByText("Deal started")).toBeInTheDocument();
  });

  it("says plainly which open dates come after the closing date, and refuses nothing", async () => {
    await open({ closingDate: day("2027-01-03") });
    expect(screen.getByText("1 checklist date is after the closing date: “Order survey” (Jan 5, 2027).")).toBeInTheDocument();
    cleanup();
    const later = (n: number) => ({ id: `l${n}`, title: `Later ${n}`, order: 3 + n, completed: false, dueDate: day(`2027-02-0${n}`) });
    await open({ closingDate: day("2027-01-03"), checklist: [...base().checklist, later(1), later(2), later(3), { ...later(4), completed: true }] });
    expect(screen.getByText("4 checklist dates are after the closing date: “Order survey” (Jan 5, 2027), “Later 1” (Feb 1, 2027), “Later 2” (Feb 2, 2027), and 1 more.")).toBeInTheDocument();
    cleanup();
    await open({ closingDate: day("2027-01-03"), status: "closed" });
    expect(screen.queryByText(/after the closing date/)).toBeNull();
  });

  it("a closed deal says the day it was closed when that is known, and its closing date when not", async () => {
    await open({ status: "closed", closedAt: new Date(2026, 11, 14, 12, 0).getTime() });
    expect(screen.getByText("Closed on Dec 14, 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Jan 15, 2027/)).toBeNull();
    cleanup();
    await open({ status: "closed" });
    expect(screen.getByText("Closing date: Jan 15, 2027")).toBeInTheDocument();
  });

  it("calls the stage Under contract, in the timeline too, also in lines kept before", async () => {
    await open({
      status: "pending",
      timeline: [
        { action: "created", timestamp: 1, details: "Deal created" },
        { action: "status_change", timestamp: 2, details: "Status changed from active to pending" },
        { action: "closing_date", timestamp: 3, details: "Closing date changed from Jan 18, 2027 to Mar 1, 2027" },
      ],
    });
    expect(screen.getByRole("heading", { name: "Under contract" })).toBeInTheDocument();
    tab(/Timeline/);
    expect(screen.getByText("Status changed from active to under contract")).toBeInTheDocument();
    expect(screen.getByText("Closing date changed from Jan 18, 2027 to Mar 1, 2027")).toBeInTheDocument();
  });
});

describe("who is looking", () => {
  it("shows someone who can only look everything and no way to change it", async () => {
    state.role = "assistant";
    state.documents = [{ _id: "d1", name: "Contract", url: "https://a.com", category: "contract", uploadedAt: 1 }];
    await open();
    expect(screen.getByText("You can look at this deal. Only people who can edit can change it.")).toBeInTheDocument();
    for (const name of [/Documents/, /Notes/, /Timeline/, /Checklist/]) {
      tab(name);
      // Only what opens a document's history and the removed documents, to read: nothing that changes anything.
      const buttons = screen.queryAllByRole("button").map((button) => [button.getAttribute("aria-label") ?? button.textContent, button.hasAttribute("aria-expanded")]);
      expect(buttons).toEqual(/Documents/.test(String(name)) ? [["History: Contract", true], ["Removed documents", true]] : []);
    }
    expect(screen.getByText("Order survey")).toBeInTheDocument();
    expect(screen.getByText("Jan 5, 2027")).toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox")) expect(box).toHaveAttribute("aria-disabled", "true");
  });

  it("says a deal that is gone is gone, with a way back", async () => {
    state.deal = null;
    await open();
    expect(screen.getByText("This deal is not here. It may have been deleted.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to deals" })).toHaveAttribute("href", "/dashboard/transactions");
  });
});

describe("what the 20th walk met", () => {
  const dateBox = () => screen.getByLabelText("Date for Order survey") as HTMLInputElement;

  it("Tab inside the date box (month to day to year, or on to its calendar button) sends nothing; leaving it sends the date once", async () => {
    await open();
    fireEvent.change(dateBox(), { target: { value: "2027-02-05" } });
    await act(async () => void fireEvent.keyDown(dateBox(), { key: "Tab" }));
    fireEvent.change(dateBox(), { target: { value: "2027-02-09" } });
    await act(async () => void fireEvent.keyDown(dateBox(), { key: "Tab", shiftKey: true }));
    expect(last("transactions:updateChecklistItem")).toBeUndefined();
    await act(async () => void fireEvent.blur(dateBox()));
    await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "b", dueDate: day("2027-02-09") }));
    expect(state.calls.filter((call) => call.name === "transactions:updateChecklistItem")).toHaveLength(1);
  });

  it("a date only partly typed and Tabbed through is not sent; it waits for the box to be left", async () => {
    await open();
    Object.defineProperty(dateBox(), "validity", { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(dateBox(), { target: { value: "" } });
    await act(async () => void fireEvent.keyDown(dateBox(), { key: "Tab" }));
    expect(last("transactions:updateChecklistItem")).toBeUndefined();
  });

  it("a whole date typed and not yet saved counts as typed and not saved, so leaving asks first", async () => {
    const change = await open();
    fireEvent.change(dateBox(), { target: { value: "2027-01-25" } });
    state.role = "assistant";
    await change(base());
    expect(screen.getByRole("textbox", { name: "Checklist" })).toHaveValue("New date for “Order survey”: Jan 25, 2027");
  });

  it("a line dated after the closing date says so beside it, not only at the top", async () => {
    await open({ closingDate: day("2027-01-03") });
    const line = within(document.getElementById("deal-item-b")!);
    expect(line.getByText("After the closing date (Jan 3, 2027)")).toBeInTheDocument();
    cleanup();
    await open({ closingDate: day("2027-01-03"), checklist: base().checklist.map((item) => (item.id === "b" ? { ...item, completed: true } : item)) });
    expect(screen.queryByText(/^After the closing date/)).toBeNull();
    cleanup();
    await open({ closingDate: day("2027-01-03"), status: "closed" });
    expect(screen.queryByText(/^After the closing date/)).toBeNull();
  });

  it("the client's phone and email are a tap to call and a tap to write", async () => {
    await open({ contactPhone: "(239) 555-0142" });
    expect(screen.getByRole("link", { name: "(239) 555-0142" })).toHaveAttribute("href", "tel:2395550142");
    expect(screen.getByRole("link", { name: "sam@example.com" })).toHaveAttribute("href", "mailto:sam@example.com");
  });

  it("moving the open dates says first which lines move and to when, and after offers to move them back", async () => {
    await open();
    click("Move open dates");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("1 open date will move: “Order survey” (Jan 5, 2027).")).toBeInTheDocument();
    expect(dialog.getByText(/Ticked lines, lines with no date and the closing date stay as they are\./)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Days"), { target: { value: "7" } });
    expect(dialog.getByText("1 open date will move 7 days later: “Order survey” (Jan 5, 2027 to Jan 12, 2027).")).toBeInTheDocument();
    await act(async () => click("Move the dates", dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const moved = screen.getByText("Moved 1 open date 7 days later. Check each one.");
    expect(moved.closest("[role=status]")).not.toBeNull();
    await act(async () => click("Undo: move it 7 days earlier"));
    await waitFor(() => expect(last("transactions:shiftDeadlines")).toEqual({ transactionId: "t1", shiftDays: -7 }));
    expect(await screen.findByText("Moved 1 open date back 7 days.")).toBeInTheDocument();
    click("Close");
    expect(screen.queryByText(/Moved 1 open date/)).toBeNull();
  });

  /** Moves the open dates 7 days, as a person would; `change` is the page's own, from open(). */
  async function moveSeven() {
    click("Move open dates");
    fireEvent.change(screen.getByLabelText("Days"), { target: { value: "7" } });
    await act(async () => click("Move the dates", within(screen.getByRole("dialog"))));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Moved 1 open date 7 days later. Check each one.")).toBeInTheDocument();
  }
  const withLines = (lines: Record<string, unknown>[]) => ({ ...base(), checklist: lines });

  it("the note about moved dates, and its Undo, stay while what was moved is as it was moved", async () => {
    const change = await open();
    await moveSeven();
    // The move itself arriving: Order survey a week later.
    await change(withLines(base().checklist.map((item) => (item.id === "b" ? { ...item, dueDate: day("2027-01-12") } : item))));
    expect(screen.getByRole("button", { name: "Undo: move it 7 days earlier" })).toBeInTheDocument();
  });

  it("the note goes, with its Undo, once a date is changed by hand, a line ticked, added or removed, or the deal is no longer open", async () => {
    const lines = base().checklist;
    const changes = [
      withLines(lines.map((item) => (item.id === "b" ? { ...item, dueDate: day("2027-03-01") } : item))),
      withLines(lines.map((item) => (item.id === "a" ? { ...item, completed: true } : item))),
      withLines([...lines, { id: "n", title: "New line", order: 3, completed: false }]),
      withLines(lines.filter((item) => item.id !== "a")),
      { ...base(), status: "closed" },
    ];
    for (const next of changes) {
      const change = await open();
      await moveSeven();
      await change(next);
      expect(screen.queryByText(/Moved 1 open date/)).toBeNull();
      expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
      cleanup();
    }
  });

  it("a second move replaces the first note", async () => {
    await open();
    await moveSeven();
    click("Move open dates");
    fireEvent.change(screen.getByLabelText("Days"), { target: { value: "-2" } });
    await act(async () => click("Move the dates", within(screen.getByRole("dialog"))));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText(/7 days later/)).toBeNull();
    expect(screen.getByRole("button", { name: "Undo: move it 2 days later" })).toBeInTheDocument();
  });

  it("with no open dates left to move, the dialog says so plainly and offers no Move", async () => {
    const change = await open();
    click("Move open dates");
    await change(withLines(base().checklist.map((item) => (item.id === "b" ? { ...item, completed: true } : item))));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("No open dates are left to move: every line is ticked or has no date.")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Move the dates" })).toBeNull();
    expect(screen.queryByLabelText("Days")).toBeNull();
    click("OK", dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names five of many lines to move, and counts the rest", async () => {
    const later = (n: number) => ({ id: `l${n}`, title: `Later ${n}`, order: 3 + n, completed: false, dueDate: day(`2027-02-0${n}`) });
    await open({ checklist: [...base().checklist, ...[1, 2, 3, 4, 5, 6].map(later)] });
    click("Move open dates");
    fireEvent.change(screen.getByLabelText("Days"), { target: { value: "-2" } });
    expect(
      within(screen.getByRole("dialog")).getByText(
        "7 open dates will move 2 days earlier: “Order survey” (Jan 5, 2027 to Jan 3, 2027), “Later 1” (Feb 1, 2027 to Jan 30, 2027), “Later 2” (Feb 2, 2027 to Jan 31, 2027), “Later 3” (Feb 3, 2027 to Feb 1, 2027), “Later 4” (Feb 4, 2027 to Feb 2, 2027), and 2 more.",
      ),
    ).toBeInTheDocument();
  });
});

describe("the Move open dates question, when the deal or the right to edit it changes", () => {
  it("goes when the deal is no longer open", async () => {
    const change = await open();
    click("Move open dates");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await change({ ...base(), status: "closed" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes when the right to edit goes, and does not come back with it", async () => {
    const change = await open();
    click("Move open dates");
    state.role = "assistant";
    await change(base());
    expect(screen.queryByRole("dialog")).toBeNull();
    state.role = "owner";
    await change(base());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
