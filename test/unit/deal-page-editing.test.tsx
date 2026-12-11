import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import DealPage from "@/app/(dashboard)/dashboard/transactions/[id]/page";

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
  /** What the server says to an uploaded file. */
  kept: { ok: true } as { ok: boolean; message?: string },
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
    if (name === "documents:generateUploadUrl") return "https://upload.test/1";
    if (name === "documents:addFile") return state.kept;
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
  Object.assign(state, { deal: null, documents: [], tasks: [], linkTasks: false, role: "owner", failure: null, kept: { ok: true }, calls: [], asked: [] });
});

async function open(deal?: Record<string, unknown>) {
  if (deal) state.deal = { ...base(), ...deal };
  await act(async () => {
    render(<Suspense fallback={null}><DealPage params={Promise.resolve({ id: "t1" })} /></Suspense>);
  });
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
        id: "t1", contactId: "c2", propertyAddress: "12 Palm Way", type: "seller", price: 425500, closingDate: day("2027-01-22"), clearFields: [],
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
    await waitFor(() => expect(last("transactions:update")).toMatchObject({ clearFields: ["price", "closingDate"] }));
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

describe("where the deal stands", () => {
  it("asks before closing or canceling, and not before marking as pending", async () => {
    await open();
    click("It is under contract: mark as pending");
    await waitFor(() => expect(last("transactions:updateStatus")).toEqual({ id: "t1", status: "pending" }));
    state.calls = [];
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

  it("reopens a closed deal as pending and a canceled one as active", async () => {
    await open({ status: "closed" });
    expect(screen.queryByRole("button", { name: /Cancel the deal/ })).not.toBeInTheDocument();
    click("Reopen as pending");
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
    expect(fetched).toHaveBeenCalledExactlyOnceWith("https://upload.test/1", { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(last("documents:create")).toBeUndefined();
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

describe("who is looking", () => {
  it("shows someone who can only look everything and no way to change it", async () => {
    state.role = "assistant";
    state.documents = [{ _id: "d1", name: "Contract", url: "https://a.com", category: "contract", uploadedAt: 1 }];
    await open();
    expect(screen.getByText("You can look at this deal. Only people who can edit can change it.")).toBeInTheDocument();
    for (const name of [/Documents/, /Notes/, /Timeline/, /Checklist/]) {
      tab(name);
      expect(screen.queryAllByRole("button")).toEqual([]);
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
