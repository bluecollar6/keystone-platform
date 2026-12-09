import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContentList } from "@/components/dashboard/content-list";

const state = vi.hoisted(() => ({ rows: undefined as unknown }));
vi.mock("@/hooks/use-authed-query", () => ({ useAuthedQuery: () => state.rows }));

const row = (over: Record<string, unknown> = {}) => ({
  _id: "p1", address: "12 Palm Way", city: "Cape Coral", stage: "marketing", photoCount: 8, coverUrl: null,
  video: { state: "none", filmUrl: null, reels: 0 }, posts: { written: 0, available: true }, flyer: { changedAt: null }, ...over,
});

afterEach(() => {
  cleanup();
  state.rows = undefined;
});

describe("the Content page", () => {
  it("shows loading, then where to start when there are no properties", () => {
    const view = render(<ContentList />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your content");
    state.rows = [];
    view.rerender(<ContentList />);
    expect(screen.getByRole("link", { name: "add your first property" })).toHaveAttribute("href", "/dashboard/properties?new=true");
  });

  it("shows each property's video, posts and flyer, and each link opens that tool on the property", () => {
    state.rows = [
      row(),
      row({
        _id: "p2", address: "9 Bay St", stage: "live", video: { state: "ready", filmUrl: "https://files.test/f.mp4", reels: 2 },
        posts: { written: 3, available: true }, flyer: { changedAt: Date.UTC(2026, 11, 6, 12) },
      }),
    ];
    render(<ContentList />);
    const first = within(screen.getByRole("listitem", { name: "12 Palm Way" }));
    expect(first.getByText("Not started")).toBeInTheDocument();
    expect(first.getByText("None written yet")).toBeInTheDocument();
    expect(first.getByText("Ready to download")).toBeInTheDocument();
    expect(first.getByRole("link", { name: "Make promo video" })).toHaveAttribute("href", "/dashboard/properties/p1?show=video");
    expect(first.getByRole("link", { name: "Write social posts" })).toHaveAttribute("href", "/dashboard/properties/p1?show=social");
    expect(first.getByRole("link", { name: "Open flyer" })).toHaveAttribute("href", "/dashboard/properties/p1?show=flyer");
    const second = within(screen.getByRole("listitem", { name: "9 Bay St" }));
    expect(second.getByText("Ready, with 2 reels")).toBeInTheDocument();
    expect(second.getByText("3 written")).toBeInTheDocument();
    expect(second.getByText(/^Changed Dec 6$/)).toBeInTheDocument();
  });

  it("says what is needed first when a property has no photos or has not reached Marketing", () => {
    state.rows = [
      row({ photoCount: 0 }),
      row({ _id: "p2", address: "9 Bay St", stage: "prep", posts: { written: 0, available: false } }),
    ];
    render(<ContentList />);
    const empty = within(screen.getByRole("listitem", { name: "12 Palm Way" }));
    expect(empty.getByRole("link", { name: "Add photos first" })).toHaveAttribute("href", "/dashboard/properties/p1?show=photos");
    expect(empty.queryByText("Promo video")).toBeNull();
    const early = within(screen.getByRole("listitem", { name: "9 Bay St" }));
    expect(early.getByText("Opens when the property reaches Marketing")).toBeInTheDocument();
    expect(early.queryByRole("link", { name: /social posts/ })).toBeNull();
  });
});
