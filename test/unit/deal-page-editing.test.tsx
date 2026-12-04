import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import TransactionDetailPage from "@/app/(dashboard)/dashboard/transactions/[id]/page";

const day = (iso: string) => new Date(iso).getTime();
const state = vi.hoisted(() => ({ calls: [] as { name: string; args: Record<string, unknown> }[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: Record<string, unknown>) => {
    state.calls.push({ name: getFunctionName(ref), args });
  },
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    if (getFunctionName(ref) !== "transactions:get") return [];
    return {
      _id: "t1", status: "active", type: "seller", propertyAddress: "12 Palm Way", contactId: "c1",
      contactName: "Sam Seller", createdAt: day("2026-11-01"), closingDate: day("2027-01-15"),
      checklist: [
        { id: "b", title: "Order survey", order: 1, completed: false, dueDate: day("2027-01-05") },
        { id: "a", title: "Deposit received", order: 0, completed: false },
        { id: "c", title: "Final walkthrough", order: 2, completed: false },
      ],
    };
  },
}));
afterEach(() => { cleanup(); state.calls.length = 0; });

async function open() {
  await act(async () => {
    render(<Suspense fallback={null}><TransactionDetailPage params={Promise.resolve({ id: "t1" })} /></Suspense>);
  });
  await screen.findByRole("heading", { name: "12 Palm Way" });
}
const last = (name: string) => state.calls.filter((call) => call.name === name).at(-1)?.args;

it("renames a checklist item when the agent clicks its name and presses Enter", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Order survey" }));
  const box = screen.getByLabelText("Checklist item name");
  fireEvent.change(box, { target: { value: "  Order boundary survey " } });
  fireEvent.keyDown(box, { key: "Enter" });
  await waitFor(() => expect(last("transactions:updateChecklistItem")).toEqual({ transactionId: "t1", itemId: "b", title: "Order boundary survey" }));
});

it("does not save a rename that is blank or unchanged", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Order survey" }));
  fireEvent.keyDown(screen.getByLabelText("Checklist item name"), { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: "Order survey" }));
  fireEvent.change(screen.getByLabelText("Checklist item name"), { target: { value: "   " } });
  fireEvent.keyDown(screen.getByLabelText("Checklist item name"), { key: "Enter" });
  expect(last("transactions:updateChecklistItem")).toBeUndefined();
});

it("moves an item down by sending the whole new order, and cannot move past either end", async () => {
  await open();
  expect(screen.getByRole("button", { name: "Move Deposit received up" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Move Final walkthrough down" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Move Deposit received down" }));
  await waitFor(() => expect(last("transactions:reorderChecklist")).toEqual({ transactionId: "t1", itemIds: ["b", "a", "c"] }));
});

it("saves a new closing date and offers to move open deadlines by the same number of days", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: /Change/ }));
  fireEvent.change(screen.getByLabelText("Closing date"), { target: { value: "2027-01-22" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("transactions:update")).toEqual({ id: "t1", closingDate: day("2027-01-22") }));
  expect(await screen.findByText(/The closing date moved by 7 days/)).toBeInTheDocument();
  expect(last("transactions:shiftDeadlines")).toBeUndefined();
  fireEvent.click(screen.getByRole("button", { name: "Shift Deadlines" }));
  await waitFor(() => expect(last("transactions:shiftDeadlines")).toEqual({ transactionId: "t1", shiftDays: 7 }));
});
