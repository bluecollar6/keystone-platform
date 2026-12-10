import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantSpendCard, shownCents, spendText } from "@/components/dashboard/assistant-spend-card";
import { PLATFORM_NAME } from "@/lib/constants";

const state = vi.hoisted(() => ({ summary: undefined as unknown, args: [] as unknown[] }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (_fn: unknown, args: unknown) => {
    state.args.push(args);
    return state.summary;
  },
}));

const summary = (over: Record<string, unknown> = {}) => ({
  imports: { monthUsd: 0.12, monthCount: 4, allUsd: 0.15, allCount: 5 },
  designUsd: 0.23,
  properties: { usd: 1.5, withSpend: 3, deletedUsd: 0, capped: false },
  altogetherUsd: 1.88,
  importEstimateUsd: 0.03,
  recordedFrom: null,
  deletedKeptFrom: null,
  ...over,
});
const EMPTY = {
  imports: { monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 },
  designUsd: 0,
  properties: { usd: 0, withSpend: 0, deletedUsd: 0, capped: false },
  altogetherUsd: 0,
};

/** The breakdown row with this label: its amount and the explanation under it (dt, dd amount, then an optional dd). */
function row(label: string) {
  const term = screen.getByText(label, { selector: "dt" });
  const [amount, under] = Array.from((term.parentElement as HTMLElement).querySelectorAll("dd"));
  return { amount: amount?.textContent, under: under?.textContent ?? null };
}
const figure = () => screen.getByText("Altogether so far").nextElementSibling?.textContent;
const notIncluded = () =>
  within(screen.getByText("Not included").nextElementSibling as HTMLElement)
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s+/g, " "));

afterEach(() => {
  cleanup();
  state.summary = undefined;
  state.args.length = 0;
});

describe("what the assistant has cost, in Settings", () => {
  it("says it is loading, and asks for the browser's month", () => {
    render(<AssistantSpendCard />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading what the assistant has cost…");
    expect(screen.getByRole("region", { name: "What the assistant has cost" })).toBeInTheDocument();
    expect(
      screen.getByText(`Everything the assistant has cost that ${PLATFORM_NAME} keeps a record of, added up for everyone in this workspace.`),
    ).toBeInTheDocument();
    expect(state.args[0]).toEqual({ month: expect.stringMatching(/^\d{4}-\d{2}$/) });
  });

  it("shows one figure for everything, says it is not by month, then what it is made of", () => {
    state.summary = summary();
    render(<AssistantSpendCard />);
    expect(screen.getByText("Altogether so far").nextElementSibling).toHaveTextContent("$1.88");
    expect(screen.getByText("Not split by month: only listing fills are kept with dates.")).toBeInTheDocument();
    expect(row("Photos read, descriptions and social posts")).toEqual({
      amount: "$1.50",
      under: "On 3 properties, archived and closed ones included. A property's own figure shows under its Photos once it has photos.",
    });
    expect(row("Filling in Add property from a listing")).toEqual({
      amount: "$0.15",
      under: "5 listings read. This month: $0.12 for 4 listings.",
    });
    expect(row("Copying a flyer's layout and matching the look of old posts")).toEqual({ amount: "$0.23", under: null });
    // The old month and all-time pair is gone.
    expect(screen.queryByText("This month")).toBeNull();
    expect(screen.queryByText("All time")).toBeNull();
  });

  it("A25: says the figure has properties since deleted in it, also when they are all there is", () => {
    const rest = "A property's own figure shows under its Photos once it has photos.";
    state.summary = summary({ properties: { usd: 1.5, withSpend: 3, deletedUsd: 0.5, capped: false } });
    const view = render(<AssistantSpendCard />);
    expect(row("Photos read, descriptions and social posts")).toEqual({
      amount: "$1.50",
      under: `On 3 properties, archived and closed ones included, and on properties since deleted. ${rest}`,
    });
    state.summary = summary({ ...EMPTY, properties: { usd: 0.5, withSpend: 0, deletedUsd: 0.5, capped: false }, altogetherUsd: 0.5 });
    view.rerender(<AssistantSpendCard />);
    expect(row("Photos read, descriptions and social posts")).toEqual({ amount: "$0.50", under: `On properties since deleted. ${rest}` });
    expect(figure()).toBe("$0.50");
  });

  it("uses the singular for one property and one listing", () => {
    state.summary = summary({
      imports: { monthUsd: 0.03, monthCount: 1, allUsd: 0.03, allCount: 1 },
      properties: { usd: 0.04, withSpend: 1, deletedUsd: 0, capped: false },
    });
    render(<AssistantSpendCard />);
    expect(row("Photos read, descriptions and social posts").under).toMatch(/^On 1 property, archived/);
    expect(row("Filling in Add property from a listing").under).toBe("1 listing read. This month: $0.03 for 1 listing.");
  });

  it("says this month has none yet when every listing was read in earlier months", () => {
    state.summary = summary({ imports: { monthUsd: 0, monthCount: 0, allUsd: 0.09, allCount: 3 } });
    render(<AssistantSpendCard />);
    expect(row("Filling in Add property from a listing").under).toBe("3 listings read. This month: none yet.");
  });

  it("says nothing yet everywhere for a new workspace, with what one listing costs", () => {
    state.summary = summary(EMPTY);
    render(<AssistantSpendCard />);
    expect(screen.getByText("Altogether so far").nextElementSibling).toHaveTextContent("Nothing yet");
    expect(row("Photos read, descriptions and social posts")).toEqual({
      amount: "Nothing yet",
      under: "A property's own figure shows under its Photos once it has photos.",
    });
    expect(row("Filling in Add property from a listing")).toEqual({
      amount: "Nothing yet",
      under: "Each listing the assistant reads costs about $0.03.",
    });
    expect(row("Copying a flyer's layout and matching the look of old posts").amount).toBe("Nothing yet");
  });

  it("always says what is not included, and adds the start of counting and the 500 bound only when they apply", () => {
    const always = [
      "The promo video and messages to its film editor. Their prices show on their buttons and beside the editor's message box.",
      "A try where the assistant stopped part way or gave an answer that could not be used, or posts it was still writing when their property was deleted.",
    ];
    state.summary = summary();
    const view = render(<AssistantSpendCard />);
    expect(notIncluded()).toEqual(always);

    // A server older than this card does not send the date at all: no line, never "Invalid Date".
    state.summary = summary({ deletedKeptFrom: undefined });
    view.rerender(<AssistantSpendCard />);
    expect(notIncluded()).toEqual(always);

    state.summary = summary({ recordedFrom: Date.UTC(2026, 11, 8), deletedKeptFrom: Date.UTC(2026, 11, 10), properties: { usd: 5, withSpend: 500, deletedUsd: 0, capped: true } });
    view.rerender(<AssistantSpendCard />);
    expect(notIncluded()).toEqual([
      ...always,
      "Listings read on Add property before counting began in December 2026.",
      `Properties deleted before ${PLATFORM_NAME} began keeping what they cost in December 2026.`,
      "Properties older than your 500 newest. There are more than 500, so the real total may be higher.",
    ]);
    expect(screen.queryByText(/December 8/)).toBeNull();
  });

  it("keeps the breakdown valid: each row is a dt, its amount and its explanation, both dd, in one group", () => {
    state.summary = summary();
    render(<AssistantSpendCard />);
    const list = screen.getByText("Altogether so far").parentElement?.nextElementSibling as HTMLElement;
    expect(list.tagName).toBe("DL");
    for (const group of Array.from(list.children)) {
      expect(group.tagName).toBe("DIV");
      expect(Array.from(group.children).map((child) => child.tagName)).toEqual(
        group.children.length === 3 ? ["DT", "DD", "DD"] : ["DT", "DD"],
      );
    }
  });

  it("makes the figure the rows as shown, added up", () => {
    // Each row rounds down; the exact total ($0.07035) would show $0.07 over rows that add to $0.06.
    state.summary = summary({
      properties: { usd: 0.01234, withSpend: 1, deletedUsd: 0, capped: false },
      imports: { monthUsd: 0, monthCount: 0, allUsd: 0.02345, allCount: 1 },
      designUsd: 0.03456,
      altogetherUsd: 0.07035,
    });
    const view = render(<AssistantSpendCard />);
    expect(row("Photos read, descriptions and social posts").amount).toBe("$0.01");
    expect(row("Filling in Add property from a listing").amount).toBe("$0.02");
    expect(row("Copying a flyer's layout and matching the look of old posts").amount).toBe("$0.03");
    expect(figure()).toBe("$0.06");

    // Each row rounds up; the exact total ($1.005) would not match rows that add to $1.02.
    state.summary = summary({
      properties: { usd: 0.335, withSpend: 1, deletedUsd: 0, capped: false },
      imports: { monthUsd: 0, monthCount: 0, allUsd: 0.335, allCount: 1 },
      designUsd: 0.335,
      altogetherUsd: 1.005,
    });
    view.rerender(<AssistantSpendCard />);
    expect(row("Photos read, descriptions and social posts").amount).toBe("$0.34");
    expect(figure()).toBe("$1.02");
  });

  it("shows a row under a cent as such, leaves it out of the figure, and says under a cent when everything is", () => {
    state.summary = summary({
      properties: { usd: 0.004, withSpend: 1, deletedUsd: 0, capped: false },
      imports: { monthUsd: 0, monthCount: 0, allUsd: 0.03, allCount: 1 },
      designUsd: 0,
      altogetherUsd: 0.034,
    });
    const view = render(<AssistantSpendCard />);
    expect(row("Photos read, descriptions and social posts").amount).toBe("under $0.01");
    expect(figure()).toBe("$0.03");

    state.summary = summary({
      properties: { usd: 0.004, withSpend: 1, deletedUsd: 0, capped: false },
      imports: { monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 },
      designUsd: 0.003,
      altogetherUsd: 0.007,
    });
    view.rerender(<AssistantSpendCard />);
    expect(row("Copying a flyer's layout and matching the look of old posts").amount).toBe("under $0.01");
    expect(figure()).toBe("under $0.01");
    expect(shownCents(0.335)).toBe(34);
    expect(shownCents(0.0049)).toBe(0);
  });

  it("writes amounts the way people read them", () => {
    expect(spendText(0)).toBe("$0.00");
    expect(spendText(0.004)).toBe("under $0.01");
    expect(spendText(0.005)).toBe("$0.01");
    expect(spendText(1234.5)).toBe("$1,234.50");
  });
});
