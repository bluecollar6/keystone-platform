import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import type { Id } from "../../convex/_generated/dataModel";
import { CommunicationTimeline } from "@/components/dashboard/communication-timeline";

/**
 * The contact Timeline's words (hidden, contactTabs): a call says who called whom with the person's first name, never
 * "you" (a teammate may have logged it); the line about email replies shows only where emails are shown.
 */

type Args = { limit: number; channel?: string; search?: string };
const state = vi.hoisted(() => ({ lists: {} as Record<string, unknown> }));
const keyOf = ({ channel, search, limit }: Partial<Args>) => `${channel ?? "all"}/${search ?? ""}/${limit ?? 20}`;
vi.mock("@/lib/feature-readiness", () => ({ featureOn: () => false }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => true }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: never, args: Args) => (getFunctionName(ref) === "communicationLog:timeline" ? state.lists[keyOf(args)] : undefined),
}));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
afterEach(() => {
  cleanup();
  state.lists = {};
});

const AT = new Date(2026, 11, 9, 15, 12).getTime();
const row = (more: Record<string, unknown>) => ({
  _id: "m1", kind: "note", inbound: false, to: null, subject: null, preview: "", opens: false, status: null, at: AT, ...more,
});
const give = (rows: unknown[], channel?: string) => {
  state.lists[keyOf({ channel })] = { rows, more: false, searched: null };
};
const titles = () =>
  within(screen.getByRole("list", { name: "Timeline, newest first" }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("p")!.textContent);
const contactId = "contact" as Id<"contacts">;
const REPLIES = "Replies to your emails go to your own inbox, not here.";

it("a call says who called whom by the person's first name; texts and the rest are as they were", () => {
  give([row({ _id: "1", kind: "call" }), row({ _id: "2", kind: "call", inbound: true }), row({ _id: "3", kind: "sms" }), row({ _id: "4", kind: "sms", inbound: true })]);
  render(<CommunicationTimeline contactId={contactId} name="Maria Lopez" />);
  expect(titles()).toEqual(["Called Maria", "Maria called", "Text to them", "Text from them"]);
  expect(screen.queryByText(/you/i)).toBeNull();
});

it("without a name to use, a call says them", () => {
  give([row({ _id: "1", kind: "call" }), row({ _id: "2", kind: "call", inbound: true })]);
  for (const name of [undefined, "", "   "]) {
    const view = render(<CommunicationTimeline contactId={contactId} name={name} />);
    expect(titles()).toEqual(["Called them", "They called"]);
    view.unmount();
  }
});

it("the line about replies shows with an email in the list, in plain words", () => {
  give([row({ _id: "1", kind: "email", to: "maria@example.test" }), row({ _id: "2" })]);
  render(<CommunicationTimeline contactId={contactId} />);
  expect(screen.getByText(REPLIES)).toBeInTheDocument();
  expect(screen.queryByText("Replies to emails are not shown here.")).toBeNull();
});

it("with no email in the list it is not said; on the Emails filter it is, even with none yet; never while loading", () => {
  give([row({ _id: "1", kind: "call" }), row({ _id: "2" }), row({ _id: "3", kind: "newsletter", subject: "March" })]);
  const view = render(<CommunicationTimeline contactId={contactId} />);
  expect(screen.queryByText(REPLIES)).toBeNull();
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "email" } });
  expect(screen.queryByText(REPLIES)).toBeNull();
  give([], "email");
  view.rerender(<CommunicationTimeline contactId={contactId} />);
  expect(screen.getByText("No emails yet.")).toBeInTheDocument();
  expect(screen.getByText(REPLIES)).toBeInTheDocument();
});
