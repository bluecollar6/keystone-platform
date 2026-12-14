import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { getFunctionName, type FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DealDocuments } from "@/components/dashboard/deal-documents";
import { historyWords, whenWords } from "@/components/dashboard/deal-document-record";
import type { api } from "../../convex/_generated/api";

/**
 * A deal document's record on screen: its status (Draft, Sent for signature, Signed, Final, or none), set by someone
 * who can edit, and its history, opened on asking: who did what and when, which the app cannot edit. Removed documents
 * are listed at the foot. Nothing here sends anything for signature, and it says so.
 */

type Action = FunctionReturnType<typeof api.documents.history>["page"][number]["action"];
type Line = { _id: string; documentId: string; documentName: string; documentCategory: string; documentStatus?: string; action: Action; from?: string; to?: string; byName: string; at: number };
const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: Record<string, unknown> }[],
  refuse: null as Error | null,
  asked: [] as { name: string; args: unknown }[],
  history: {} as Record<string, { results: unknown[]; status: string }>,
  loadMore: vi.fn(),
  removed: undefined as unknown,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ getToken: async () => "token" }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    state.calls.push({ name: getFunctionName(ref), args });
    if (state.refuse) throw state.refuse;
    return null;
  },
  usePaginatedQuery: (ref: Parameters<typeof getFunctionName>[0], args: { documentId?: string } | "skip") => {
    state.asked.push({ name: getFunctionName(ref), args });
    if (args === "skip") return { results: [], status: "LoadingFirstPage", loadMore: state.loadMore, isLoading: true };
    return { ...(state.history[args.documentId!] ?? { results: [], status: "LoadingFirstPage" }), loadMore: state.loadMore, isLoading: false };
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    state.asked.push({ name: getFunctionName(ref), args });
    return args === "skip" ? undefined : state.removed;
  },
}));

const YEAR = new Date().getFullYear();
const AT = new Date(YEAR, 0, 3, 14, 14).getTime();
const offer = { _id: "d1", name: "Offer", category: "contract", uploadedAt: AT, uploaded: false, url: "https://files.example.com/offer.pdf", status: "signed" };
const plan = { _id: "d2", name: "Floor plan", category: "other", uploadedAt: AT, uploaded: false, url: "https://files.example.com/plan.pdf" };
const line = (action: Action, more: Partial<Line> = {}): Line => ({
  _id: `l-${action}-${more.at ?? AT}`,
  documentId: "d1",
  documentName: "Offer",
  documentCategory: "contract",
  action,
  byName: "Dana Agent",
  at: AT,
  ...more,
});
const report = vi.fn();
const show = (canEdit = true, documents: unknown[] = [offer, plan]) =>
  render(<DealDocuments dealId={"t1" as never} address="1 A St" documents={documents as never} canEdit={canEdit} onUnsaved={report} />);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const item = (name: string) => within(screen.getAllByRole("listitem").find((li) => li.textContent?.includes(name))!);
const last = (name: string) => state.calls.filter((call) => call.name === name).at(-1)?.args;
const asked = (name: string) => state.asked.filter((ask) => ask.name === name && ask.args !== "skip");

beforeEach(() => Object.assign(state, { calls: [], refuse: null, asked: [], history: {}, removed: undefined }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("a document's status", () => {
  it("is shown on each document, and None for one never given one", () => {
    show();
    expect(item("Offer").getByText("Signed")).toBeInTheDocument();
    expect(item("Floor plan").getByText("No status")).toBeInTheDocument();
  });

  it("is changed by someone who can edit, from the five there are, and saved as chosen", async () => {
    show();
    click("Change status: Offer");
    const box = screen.getByLabelText("Status of Offer") as HTMLSelectElement;
    expect([...box.options].map((option) => option.text)).toEqual(["No status", "Draft", "Sent for signature", "Signed", "Final"]);
    expect(box.value).toBe("signed");
    expect(box).not.toHaveAttribute("placeholder");
    // What a status is, under the box: nothing is sent by it.
    expect(screen.getByText("A note for you and your team. Setting it sends nothing: send for signature in your signing service.")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "final" } });
    await act(async () => click("Save status"));
    expect(last("documents:setStatus")).toEqual({ id: "d1", status: "final" });
    expect(screen.queryByLabelText("Status of Offer")).toBeNull();
  });

  it("taken away is saved as none", async () => {
    show();
    click("Change status: Offer");
    fireEvent.change(screen.getByLabelText("Status of Offer"), { target: { value: "" } });
    await act(async () => click("Save status"));
    expect(last("documents:setStatus")).toEqual({ id: "d1", status: null });
  });

  it("left as it was, sends nothing", async () => {
    show();
    click("Change status: Offer");
    await act(async () => click("Save status"));
    expect(last("documents:setStatus")).toBeUndefined();
    expect(screen.queryByLabelText("Status of Offer")).toBeNull();
  });

  it("refused, says why beside the control and keeps the choice to try again", async () => {
    state.refuse = new ConvexError("Document not found. It may have been deleted.");
    show();
    click("Change status: Offer");
    fireEvent.change(screen.getByLabelText("Status of Offer"), { target: { value: "draft" } });
    await act(async () => click("Save status"));
    expect(screen.getByRole("alert")).toHaveTextContent("Not saved: Document not found. It may have been deleted.");
    expect((screen.getByLabelText("Status of Offer") as HTMLSelectElement).value).toBe("draft");
  });

  it("chosen and not saved is told to the page's leave warning, and no longer once cancelled", () => {
    show();
    click("Change status: Offer");
    fireEvent.change(screen.getByLabelText("Status of Offer"), { target: { value: "draft" } });
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "Offer: Draft", false);
    click("Cancel");
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "", false);
  });

  it("is only seen by someone who can only look, with no control and one line why", () => {
    show(false);
    expect(item("Offer").getByText("Signed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Change status/ })).toBeNull();
    expect(screen.getByText("You can see each document's status and history. Only someone who can edit this deal can change them.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "History: Offer" })).toBeInTheDocument();
  });
});

describe("a document's history", () => {
  it("is asked for only when opened, then shows who did what and when, newest first", () => {
    state.history.d1 = {
      status: "Exhausted",
      results: [
        line("status_changed", { from: "draft", to: "signed" }),
        line("status_changed", { to: "draft" }),
        line("category_changed", { from: "contract", to: "disclosure" }),
        line("renamed", { from: "Offer", to: "Offer, countered" }),
        line("sign_link_added"),
        line("added_link"),
      ],
    };
    show();
    expect(asked("documents:history")).toEqual([]);
    const opener = screen.getByRole("button", { name: "History: Offer" });
    expect(opener).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(opener);
    expect(opener).toHaveAttribute("aria-expanded", "true");
    expect(asked("documents:history").at(-1)?.args).toEqual({ transactionId: "t1", documentId: "d1" });
    const list = within(screen.getByRole("list", { name: "History of Offer" }));
    expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Jan 3, 2:14 pm · Dana Agent · Status: Draft → Signed",
      "Jan 3, 2:14 pm · Dana Agent · Status: No status → Draft",
      "Jan 3, 2:14 pm · Dana Agent · Kind: Contract → Disclosure",
      "Jan 3, 2:14 pm · Dana Agent · Renamed: “Offer” → “Offer, countered”",
      "Jan 3, 2:14 pm · Dana Agent · Signing page added",
      "Jan 3, 2:14 pm · Dana Agent · Link added",
    ]);
    expect(screen.getByText("The app cannot edit this history.")).toBeInTheDocument();
    // Begun with the document: nothing to say about before.
    expect(screen.queryByText(/were not recorded/)).toBeNull();
    fireEvent.click(opener);
    expect(screen.queryByRole("list", { name: "History of Offer" })).toBeNull();
  });

  it("offers older lines while there are more, and says when what came before was not recorded", () => {
    state.history.d1 = { status: "CanLoadMore", results: [line("status_changed", { to: "final" })] };
    const view = show();
    click("History: Offer");
    click("Show older");
    expect(state.loadMore).toHaveBeenCalledWith(20);
    state.history.d1 = { status: "Exhausted", results: [line("status_changed", { to: "final" })] };
    view.rerender(<DealDocuments dealId={"t1" as never} address="1 A St" documents={[offer, plan] as never} canEdit onUnsaved={report} />);
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    expect(screen.getByText("Earlier changes were not recorded.")).toBeInTheDocument();
  });

  it("of a document from before, with nothing yet, says so plainly", () => {
    state.history.d2 = { status: "Exhausted", results: [] };
    show();
    click("History: Floor plan");
    expect(screen.getByText("Nothing recorded yet. Earlier changes were not recorded.")).toBeInTheDocument();
  });

  it("says it is loading until it has come", () => {
    show();
    click("History: Offer");
    expect(screen.getByRole("status")).toHaveTextContent("Loading the history…");
  });

  it("words every kind of line, never with a link's address", () => {
    expect(historyWords(line("added_file"))).toBe("Uploaded");
    expect(historyWords(line("added_link"))).toBe("Link added");
    expect(historyWords(line("sign_link_changed"))).toBe("Signing page changed");
    expect(historyWords(line("sign_link_removed"))).toBe("Signing page removed");
    expect(historyWords(line("status_changed", { from: "sent_for_signature" }))).toBe("Status: Sent for signature → No status");
    expect(historyWords(line("removed"))).toBe("Removed");
    expect(whenWords(new Date(YEAR, 6, 4, 9, 5).getTime())).toBe("Jul 4, 9:05 am");
    expect(whenWords(new Date(2025, 11, 31, 23, 59).getTime())).toBe("Dec 31, 2025, 11:59 pm");
  });
});

describe("removed documents", () => {
  it("are asked for only when opened, at the foot, each with what it was and who deleted it, and its history", () => {
    state.removed = { rows: [line("removed", { documentId: "d9", documentName: "Old offer", documentStatus: "signed" })], more: false };
    state.history.d9 = { status: "Exhausted", results: [line("removed", { documentId: "d9", documentName: "Old offer" })] };
    show();
    expect(asked("documents:removedDocuments")).toEqual([]);
    const opener = screen.getByRole("button", { name: "Removed documents" });
    expect(opener).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(opener);
    expect(asked("documents:removedDocuments").at(-1)?.args).toEqual({ transactionId: "t1" });
    const gone = within(screen.getByRole("list", { name: "Removed documents" }));
    expect(gone.getByText("Old offer")).toBeInTheDocument();
    expect(gone.getByText("Contract · Signed")).toBeInTheDocument();
    expect(gone.getByText("Removed Jan 3, 2:14 pm by Dana Agent")).toBeInTheDocument();
    // Gone: nothing to open or change.
    expect(gone.queryByRole("link")).toBeNull();
    expect(gone.queryByRole("button", { name: /Change status/ })).toBeNull();
    fireEvent.click(gone.getByRole("button", { name: "History: Old offer" }));
    expect(asked("documents:history").at(-1)?.args).toEqual({ transactionId: "t1", documentId: "d9" });
  });

  it("says when there are none, and when only the newest are listed", () => {
    state.removed = { rows: [], more: false };
    const view = show();
    click("Removed documents");
    expect(screen.getByText("No removed documents.")).toBeInTheDocument();
    state.removed = { rows: [line("removed", { documentId: "d9", documentName: "Old offer" })], more: true };
    view.rerender(<DealDocuments dealId={"t1" as never} address="1 A St" documents={[offer, plan] as never} canEdit onUnsaved={report} />);
    expect(screen.getByText("Only the 50 removed most recently are listed.")).toBeInTheDocument();
  });

  it("are listed for someone who can only look too", () => {
    state.removed = { rows: [line("removed", { documentId: "d9", documentName: "Old offer" })], more: false };
    show(false);
    click("Removed documents");
    expect(screen.getByText("Old offer")).toBeInTheDocument();
  });
});

describe("a document's record, as the review asked", () => {
  const again = (view: ReturnType<typeof show>, documents: unknown[], canEdit = true) =>
    view.rerender(<DealDocuments dealId={"t1" as never} address="1 A St" documents={documents as never} canEdit={canEdit} onUnsaved={report} />);

  it("the status form of a document that goes closes, and no other Change status stays locked", () => {
    const view = show();
    click("Change status: Offer");
    expect(screen.getByRole("button", { name: "Change status: Floor plan" })).toBeDisabled();
    again(view, [plan]);
    expect(screen.queryByLabelText("Status of Offer")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.getByRole("button", { name: "Change status: Floor plan" })).toBeEnabled();
    expect(screen.queryByText("Save or cancel the status being changed first.")).toBeNull();
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "", false);
  });

  it("closes for someone who can no longer edit, and does not open again by itself when they can", () => {
    const view = show();
    click("Change status: Offer");
    again(view, [offer, plan], false);
    expect(screen.queryByLabelText("Status of Offer")).toBeNull();
    expect(screen.queryByRole("button", { name: /Change status/ })).toBeNull();
    again(view, [offer, plan], true);
    expect(screen.queryByLabelText("Status of Offer")).toBeNull();
    expect(screen.getByRole("button", { name: "Change status: Offer" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Change status: Floor plan" })).toBeEnabled();
  });

  it("untouched, follows a status a colleague sets, and has nothing of its own to save", async () => {
    const view = show();
    click("Change status: Offer");
    again(view, [{ ...offer, status: "final" }, plan]);
    expect((screen.getByLabelText("Status of Offer") as HTMLSelectElement).value).toBe("final");
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "", false);
    await act(async () => click("Save status"));
    expect(last("documents:setStatus")).toBeUndefined();
  });

  it("chosen, keeps the choice and says beside the box what a colleague saved meanwhile", async () => {
    const view = show();
    click("Change status: Offer");
    fireEvent.change(screen.getByLabelText("Status of Offer"), { target: { value: "draft" } });
    again(view, [{ ...offer, status: "final" }, plan]);
    expect((screen.getByLabelText("Status of Offer") as HTMLSelectElement).value).toBe("draft");
    expect(screen.getByText("Someone else set it to Final meanwhile. Save status puts Draft in its place.")).toBeInTheDocument();
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "Offer: Draft", false);
    await act(async () => click("Save status"));
    expect(last("documents:setStatus")).toEqual({ id: "d1", status: "draft" });
  });

  it("takes the keys into the status box on opening, and back to its Change status on Cancel and on Save", async () => {
    show();
    click("Change status: Offer");
    expect(document.activeElement).toBe(screen.getByLabelText("Status of Offer"));
    click("Cancel");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change status: Offer" }));
    click("Change status: Offer");
    fireEvent.change(screen.getByLabelText("Status of Offer"), { target: { value: "draft" } });
    await act(async () => click("Save status"));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change status: Offer" }));
  });

  it("saved, is no longer told to the leave warning", async () => {
    show();
    click("Change status: Offer");
    fireEvent.change(screen.getByLabelText("Status of Offer"), { target: { value: "draft" } });
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "Offer: Draft", false);
    await act(async () => click("Save status"));
    expect(report).toHaveBeenLastCalledWith("document-status", "Status not saved yet", "", false);
  });

  it("while older lines load, says so on a button that cannot be pressed again", () => {
    state.history.d1 = { status: "LoadingMore", results: [line("status_changed", { to: "final" })] };
    show();
    click("History: Offer");
    expect(screen.getByRole("button", { name: "Loading…" })).toBeDisabled();
  });

  it("points its openers at nothing while closed", () => {
    state.removed = { rows: [], more: false };
    show();
    for (const name of ["History: Offer", "Removed documents"]) {
      const opener = screen.getByRole("button", { name });
      expect(opener).not.toHaveAttribute("aria-controls");
      fireEvent.click(opener);
      expect(document.getElementById(opener.getAttribute("aria-controls")!)).not.toBeNull();
    }
  });
});
