import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * A house moved by mistake on its stage row can be put back: the toast that says where it went has an Undo, for ten
 * seconds. Closed, the one move that takes the house off the website and stops its open house sign-in, is asked first,
 * whichever way it is reached; no other move is.
 */

const state = vi.hoisted(() => ({
  workspace: undefined as unknown,
  calls: [] as { name: string; args: Record<string, unknown> }[],
  results: {} as Record<string, unknown>,
  /** undoStage's answers, one per call; an Error is thrown. */
  undo: [] as unknown[],
  toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
  shown: 0,
  /** While set, setStage waits here for the test to answer it. */
  held: null as (() => void) | null,
  hold: false,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("sonner", () => ({ toast: state.toast }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    if (name === "properties:undoStage") {
      const answer = state.undo.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    }
    if (name === "properties:setStage" && state.hold) await new Promise<void>((done) => (state.held = done));
    return state.results[name] ?? null;
  };
  return {
    useMutation: call,
    useAction: call,
    useConvexAuth: () => ({ isAuthenticated: true }),
    usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "properties:get") return state.workspace;
    if (name === "contacts:pickList") return { contacts: [], more: false };
    if (name === "propertyRemove:keeps") return { showings: 0, offers: 0, archived: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(state, { workspace: undefined, calls: [], results: {}, undo: [], shown: 0, held: null, hold: false });
});

function house(stage: string, more: Record<string, unknown> = {}) {
  const property = { _id: "p1" as Id<"properties">, address: "12 Palm Way", city: "Cape Coral", stage, listPrice: 400000, photoCount: 0, photosReadCount: 0, completedSteps: [] as string[], ...more };
  state.workspace = {
    property,
    photos: [],
    seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" },
    steps: stepsFor(property as never),
    progress: stageProgress(property as never),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
  render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
}
const stageCalls = () => state.calls.filter((one) => one.name === "properties:setStage" || one.name === "properties:undoStage");
const press = async (name: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) => {
  await act(async () => {
    fireEvent.click(scope.getByRole("button", { name }));
  });
};
/** The newest toast's options, and its action pressed. */
const lastOptions = (kind: "success" | "error") => state.toast[kind].mock.calls.at(-1)?.[1] as { action?: { label: string; onClick: () => void }; duration?: number; id?: string } | undefined;
const pressAction = async (kind: "success" | "error") => {
  await act(async () => lastOptions(kind)!.action!.onClick());
};

it("a move says where the house went, with an Undo for ten seconds that puts it back", async () => {
  state.results["properties:setStage"] = { movedAt: 5 };
  state.undo = [{ ok: true }];
  house("prospect");
  await press("2. Prep");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(state.toast.success).toHaveBeenLastCalledWith("Moved to Prep.", expect.objectContaining({ duration: 10_000, action: expect.objectContaining({ label: "Undo" }) }));
  await pressAction("success");
  expect(stageCalls()).toEqual([
    { name: "properties:setStage", args: { id: "p1", stage: "prep" } },
    { name: "properties:undoStage", args: { id: "p1", movedAt: 5, from: "prospect", to: "prep" } },
  ]);
  expect(state.toast.success).toHaveBeenLastCalledWith("Moved back to Win the listing.");
});

it("the Undo says why when the house was moved again, archived, or the website is full; and tries again on a failure", async () => {
  state.results["properties:setStage"] = { movedAt: 5 };
  house("live", { onWebsiteAt: 3 });
  await press("5. Under contract");
  const refused = new Error("[CONVEX M(properties:undoStage)] [Request ID: 1] Server Error Uncaught Error: You can look at this workspace but not change it.\n at handler (properties.ts:1)");
  state.undo = [
    { ok: false, reason: "moved" },
    { ok: false, reason: "archived" },
    { ok: false, reason: "late" },
    { ok: true, websiteFull: true },
    refused,
    new Error("network down"),
    { ok: true },
  ];
  // The one Undo, pressed again for each answer.
  const undo = lastOptions("success")!.action!.onClick;
  await act(async () => undo());
  expect(state.toast.error).toHaveBeenLastCalledWith("Not moved back: this house's stage was changed somewhere else.");
  await act(async () => undo());
  expect(state.toast.error).toHaveBeenLastCalledWith("Not moved back: this house was archived.");
  await act(async () => undo());
  expect(state.toast.error).toHaveBeenLastCalledWith("Not moved back: that was too long ago. Use the stage row.");
  await act(async () => undo());
  expect(state.toast.success).toHaveBeenLastCalledWith("Moved back to Live. It is not back on your website: it already shows 12 homes.");
  // The server's own refusal is said; anything else is the plain line.
  await act(async () => undo());
  expect(state.toast.error).toHaveBeenLastCalledWith("You can look at this workspace but not change it.", expect.objectContaining({ action: expect.objectContaining({ label: "Try again" }) }));
  await act(async () => undo());
  expect(state.toast.error).toHaveBeenLastCalledWith("The house was not moved back.", expect.objectContaining({ action: expect.objectContaining({ label: "Try again" }) }));
  await pressAction("error");
  expect(state.toast.success).toHaveBeenLastCalledWith("Moved back to Live.");
  expect(stageCalls().filter((one) => one.name === "properties:undoStage")).toHaveLength(7);
});

it("a newer move takes the older move's toast, and its Undo, away", async () => {
  state.results["properties:setStage"] = { movedAt: 5 };
  state.toast.success.mockReturnValueOnce("first").mockReturnValueOnce("second");
  house("prospect");
  await press("2. Prep");
  await press("3. Marketing");
  expect(state.toast.dismiss).toHaveBeenCalledWith("first");
});

it("a move the server finds already made shows nothing new, and leaves the last move's Undo where it is", async () => {
  state.results["properties:setStage"] = { movedAt: 5 };
  state.toast.success.mockReturnValueOnce("first");
  house("prospect");
  await press("2. Prep");
  state.results["properties:setStage"] = null;
  await press("3. Marketing");
  expect(state.toast.success).toHaveBeenCalledTimes(1);
  expect(state.toast.dismiss).not.toHaveBeenCalled();
});

it("Move to Closed pressed twice moves once, and its Undo stays", async () => {
  state.results["properties:setStage"] = { movedAt: 5 };
  state.hold = true;
  house("live");
  await press("6. Closed");
  const yes = within(screen.getByRole("alertdialog")).getByRole("button", { name: "Move to Closed" });
  await act(async () => {
    fireEvent.click(yes);
    fireEvent.click(yes);
  });
  state.hold = false;
  await act(async () => state.held?.());
  await waitFor(() => expect(state.toast.success).toHaveBeenCalledTimes(1));
  expect(stageCalls()).toEqual([{ name: "properties:setStage", args: { id: "p1", stage: "closed" } }]);
  expect(state.toast.success).toHaveBeenLastCalledWith("Moved to Closed.", expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }));
  expect(state.toast.dismiss).not.toHaveBeenCalled();
});

it("Closed from the stage row is asked first; Cancel moves nothing", async () => {
  state.results["properties:setStage"] = { movedAt: 5 };
  house("live", { onWebsiteAt: 3 });
  await press("6. Closed");
  const ask = screen.getByRole("alertdialog");
  expect(within(ask).getByRole("heading", { name: "Move 12 Palm Way to Closed?" })).toBeInTheDocument();
  expect(ask).toHaveTextContent(
    "Closed is for a sale that has gone through. It comes off your website. Its open house sign-in page stops working. You can move it back later.",
  );
  await waitFor(() => expect(within(ask).getByRole("button", { name: "Cancel" })).toHaveFocus());
  await press("Cancel", within(ask));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(stageCalls()).toEqual([]);
  await press("6. Closed");
  await press("Move to Closed", within(screen.getByRole("alertdialog")));
  expect(stageCalls()).toEqual([{ name: "properties:setStage", args: { id: "p1", stage: "closed" } }]);
  expect(state.toast.success).toHaveBeenLastCalledWith("Moved to Closed.", expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }));
});

it("Closed by the Move to Closed button is asked too; off the website, the question does not say it comes off", async () => {
  house("under_contract");
  await press(/^Move to Closed/);
  const ask = screen.getByRole("alertdialog");
  // Past Live its open house sign-in has already stopped, so that is not said.
  expect(ask).toHaveTextContent("Closed is for a sale that has gone through. You can move it back later.");
  expect(ask).not.toHaveTextContent("website");
  expect(ask).not.toHaveTextContent("sign-in");
  expect(stageCalls()).toEqual([]);
  await press("Move to Closed", within(ask));
  expect(stageCalls()).toEqual([{ name: "properties:setStage", args: { id: "p1", stage: "closed" } }]);
});

it("no other move is asked, out of Closed included", async () => {
  house("closed");
  for (const name of ["5. Under contract", "1. Win the listing"]) {
    await press(name);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  }
  expect(stageCalls().map((one) => one.args.stage)).toEqual(["under_contract", "prospect"]);
});
