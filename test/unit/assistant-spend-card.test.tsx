import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantSpendCard, spendText } from "@/components/dashboard/assistant-spend-card";

const state = vi.hoisted(() => ({ summary: undefined as unknown, args: [] as unknown[] }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (_fn: unknown, args: unknown) => {
    state.args.push(args);
    return state.summary;
  },
}));

const summary = (over: Record<string, unknown> = {}) => ({
  imports: { monthUsd: 0.12, monthCount: 4, allUsd: 0.03, allCount: 1 },
  designUsd: 0.23,
  importEstimateUsd: 0.03,
  recordedFrom: null,
  ...over,
});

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
      screen.getByText(
        "Each time the assistant fills in Add property from a listing, it costs a few cents. Those are added up here, for everyone in this workspace.",
      ),
    ).toBeInTheDocument();
    expect(state.args[0]).toEqual({ month: expect.stringMatching(/^\d{4}-\d{2}$/) });
  });

  it("shows this month and all time, with listings counted in plain words", () => {
    state.summary = summary();
    render(<AssistantSpendCard />);
    expect(screen.getByText("This month").nextElementSibling).toHaveTextContent("$0.124 listings read");
    expect(screen.getByText("All time").nextElementSibling).toHaveTextContent("$0.031 listing read");
    expect(screen.queryByText(/costs about/)).toBeNull();
  });

  it("says nothing yet, and what one listing costs, before the first import", () => {
    state.summary = summary({ imports: { monthUsd: 0, monthCount: 0, allUsd: 0, allCount: 0 } });
    render(<AssistantSpendCard />);
    expect(screen.getAllByText("Nothing yet")).toHaveLength(2);
    expect(screen.getByText("Each listing the assistant reads costs about $0.03 and will be added up here.")).toBeInTheDocument();
  });

  it("says when keeping the total began only for a workspace older than that", () => {
    state.summary = summary({ recordedFrom: Date.UTC(2026, 11, 8) });
    const view = render(<AssistantSpendCard />);
    expect(
      screen.getByText("This total was added in December 2026. Listings read before it was added were not recorded, so they are not included."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/December 8/)).toBeNull();
    state.summary = summary();
    view.rerender(<AssistantSpendCard />);
    expect(screen.queryByText(/This total was added/)).toBeNull();
  });

  it("shows the flyer and look line both ways, and always says what is not counted here", () => {
    state.summary = summary();
    const view = render(<AssistantSpendCard />);
    expect(
      screen.getByText("Copying a flyer's layout and matching the look of old posts, for everyone in this workspace: $0.23 in all. These are not kept by month."),
    ).toBeInTheDocument();
    state.summary = summary({ designUsd: 0 });
    view.rerender(<AssistantSpendCard />);
    expect(screen.getByText("Copying a flyer's layout and matching the look of old posts, for everyone in this workspace: nothing spent yet.")).toBeInTheDocument();
    for (const line of [
      "Reading photos, drafting descriptions and writing social posts are counted on each property, under its Photos.",
      "The promo video and messages to its film editor are not added up anywhere yet; their prices show on their buttons and beside the editor's message box.",
      "A try where the assistant stopped part way without an answer is not counted.",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it("writes amounts the way people read them", () => {
    expect(spendText(0)).toBe("$0.00");
    expect(spendText(0.004)).toBe("under $0.01");
    expect(spendText(0.005)).toBe("$0.01");
    expect(spendText(1234.5)).toBe("$1,234.50");
  });
});
