import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ContactActivity } from "@/components/dashboard/contact-activity";
import type { Id } from "../../convex/_generated/dataModel";

type Found = { items: { _id: string; at: number; text: string }[]; more: boolean };
const state = vi.hoisted(() => ({ portal: false, byLimit: {} as Record<number, unknown>, asked: [] as unknown[] }));
vi.mock("@/lib/feature-readiness", () => ({ featureOn: (key: string) => key === "portal" && state.portal }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (_ref: unknown, args: { limit: number }) => {
    state.asked.push(args);
    return state.byLimit[args.limit];
  },
}));
afterEach(() => {
  cleanup();
  state.portal = false;
  state.byLimit = {};
  state.asked = [];
});

const found = (count: number, more: boolean): Found => ({
  items: Array.from({ length: count }, (_, at) => ({ _id: `a${at}`, at: new Date(2026, 11, 9, 15, 12).getTime(), text: `Looked at ${at + 1} Palm Way` })),
  more,
});
const ui = () => <ContactActivity contactId={"contact" as Id<"contacts">} />;
const rows = () => within(screen.getByRole("list", { name: "Activity, newest first" })).getAllByRole("listitem");
const emails = "Emails this person opened are on the Timeline.";

it("shows each event in words with its date and time, and where the opened emails are", () => {
  state.byLimit[20] = found(1, false);
  render(ui());
  expect(rows().map((row) => row.textContent)).toEqual(["Looked at 1 Palm WayDec 9, 2026, 3:12 PM"]);
  expect(screen.getByText(emails)).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

it("empty: says what it waits for, which is the client website while that is off", () => {
  state.byLimit[20] = found(0, false);
  const { unmount } = render(ui());
  expect(screen.getByText("Nothing here yet. This fills in once your client website is on and this person looks at homes there.")).toBeInTheDocument();
  expect(screen.getByText(emails)).toBeInTheDocument();
  unmount();
  state.portal = true;
  render(ui());
  expect(screen.getByText("Nothing here yet. Homes this person looks at, saves or asks to see on your website show here.")).toBeInTheDocument();
});

it("says it is loading, never that there is nothing", () => {
  render(ui());
  expect(screen.getByRole("status")).toHaveTextContent("Loading activity…");
  expect(screen.queryByText(/Nothing here yet/)).toBeNull();
});

it("Show older keeps the rows on screen while it loads, a second press asks for nothing more, and the reader lands on the first new row", () => {
  state.byLimit[20] = found(20, true);
  const view = render(ui());
  const button = screen.getByRole("button", { name: "Show older" });
  button.focus();
  fireEvent.click(button);
  expect(rows()).toHaveLength(20);
  fireEvent.click(screen.getByRole("button", { name: "Loading…" }));
  expect(state.asked.at(-1)).toMatchObject({ limit: 40 });
  state.byLimit[40] = found(26, false);
  view.rerender(ui());
  expect(rows()).toHaveLength(26);
  expect(screen.queryByRole("button")).toBeNull();
  expect(rows()[20]).toHaveFocus();
});

it("never takes the reader from where they went meanwhile", () => {
  state.byLimit[20] = found(20, true);
  const both = () => (
    <>
      <input aria-label="Elsewhere" />
      {ui()}
    </>
  );
  const view = render(both());
  fireEvent.click(screen.getByRole("button", { name: "Show older" }));
  screen.getByLabelText("Elsewhere").focus();
  state.byLimit[40] = found(26, false);
  view.rerender(both());
  expect(screen.getByLabelText("Elsewhere")).toHaveFocus();
});

it("stops at the newest 100 and says so", () => {
  for (const limit of [20, 40, 60, 80, 100]) state.byLimit[limit] = found(limit, true);
  render(ui());
  for (let press = 0; press < 4; press++) fireEvent.click(screen.getByRole("button", { name: "Show older" }));
  expect(rows()).toHaveLength(100);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText("These are the newest 100.")).toBeInTheDocument();
});

it("the last press says it is loading until the newest 100 are here; nothing on screen is not an answer", () => {
  for (const limit of [20, 40, 60, 80]) state.byLimit[limit] = found(limit, true);
  const view = render(ui());
  for (let press = 0; press < 4; press++) fireEvent.click(screen.getByRole("button", { name: "Show older" }));
  // 100 asked for and not here yet: the 80 stay, the button says why nothing has changed, and nothing claims 100.
  expect(state.asked.at(-1)).toMatchObject({ limit: 100 });
  expect(rows()).toHaveLength(80);
  const button = screen.getByRole("button", { name: "Loading…" });
  fireEvent.click(button);
  expect(state.asked.at(-1)).toMatchObject({ limit: 100 });
  expect(screen.queryByText(/These are the newest/)).toBeNull();
  state.byLimit[100] = found(100, true);
  view.rerender(ui());
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText("These are the newest 100.")).toBeInTheDocument();
  expect(rows()[80]).toHaveFocus();
});
