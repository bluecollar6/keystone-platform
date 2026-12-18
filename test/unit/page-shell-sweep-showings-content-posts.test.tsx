import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ShowingsPage from "@/app/(dashboard)/dashboard/showings/page";
import { ContentList } from "@/components/dashboard/content-list";
import PlannedPostsPage from "@/app/(dashboard)/dashboard/social/page";

/** The sweep, first batch: Showings, Content and Planned posts in the page shell, their lists and empty states on paper. */
const state = vi.hoisted(() => ({ content: [] as unknown[], showings: [] as unknown[] }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => true }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "propertyShowings:acrossProperties") return { showings: state.showings, older: false };
    if (name === "content:list") return state.content;
    if (name === "social:planned") return { toPost: [], posted: [], morePosted: false, full: false };
    return undefined;
  },
}));

beforeEach(() => {
  state.content = [];
  state.showings = [];
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function inShell(eyebrow: string, title: string, line: string) {
  const h1 = screen.getByRole("heading", { level: 1, name: title });
  const header = h1.closest("header")!;
  expect(header.querySelector(".eyebrow")).toHaveTextContent(eyebrow);
  expect(within(header).getByText(line)).toBeInTheDocument();
  const shell = header.parentElement!;
  expect(shell).toHaveClass("max-w-[1280px]");
  expect(shell.className).not.toMatch(/mx-auto/);
  return h1;
}

function onSheetWithMedallion(element: HTMLElement) {
  const sheet = element.closest(".bg-card");
  expect(sheet).not.toBeNull();
  expect(sheet!.querySelector(".bg-gold-wash")).not.toBeNull();
}

describe("Showings", () => {
  it("sits in the shell under Properties, its h1 still the place the reader is put after Done", () => {
    render(<ShowingsPage />);
    const h1 = inShell(
      "Properties",
      "Showings on all your properties",
      "What was logged after each showing, newest first. Archived properties are left out. To log or change a showing, open its property.",
    );
    expect(h1).toHaveAttribute("tabindex", "-1");
  });

  it("puts the two views on the linen head of a sheet, and the empty list on it with a medallion", () => {
    render(<ShowingsPage />);
    const group = screen.getByRole("group", { name: "Which showings to list" });
    expect(group).toHaveClass("bg-linen");
    expect(group.parentElement).toHaveClass("bg-card", "rounded-xl");
    onSheetWithMedallion(screen.getByRole("heading", { level: 2, name: "No showings to list" }));
  });

  it("lists the showings as rows on that sheet, not as separate cards", () => {
    state.showings = [
      { _id: "s1", propertyId: "p1", address: "12 Palm Way", date: "2026-12-06", time: "14:00", priceCameUp: false, conditionCameUp: false, followUp: false },
    ];
    render(<ShowingsPage />);
    const list = screen.getByRole("list", { name: "Showings, newest first" });
    expect(list.closest(".bg-card")).toBe(screen.getByRole("group", { name: "Which showings to list" }).parentElement);
    expect(within(list).getByRole("listitem")).not.toHaveClass("bg-card");
  });
});

describe("Content", () => {
  it("sits in the shell, keeping its own eyebrow By property", () => {
    render(<ContentList />);
    inShell("By property", "Content", "The promo video, social posts and flyer for each property, in one place. Open one to make it or change it.");
  });

  it("sets the empty state, and the list, on paper", () => {
    const view = render(<ContentList />);
    onSheetWithMedallion(screen.getByRole("link", { name: "add your first property" }));
    state.content = [
      {
        _id: "p1", address: "12 Palm Way", city: "Cape Coral", stage: "marketing", photoCount: 8, coverUrl: null,
        video: { state: "none", filmUrl: null, reels: 0 }, posts: { written: 0, available: true }, flyer: { changedAt: null },
      },
    ];
    view.rerender(<ContentList />);
    expect(screen.getByRole("listitem", { name: "12 Palm Way" }).closest(".bg-card")).not.toBeNull();
  });
});

describe("Planned posts", () => {
  it("sits in the shell under Marketing, and its empty state is on paper", () => {
    render(<PlannedPostsPage />);
    inShell("Marketing", "Planned posts", "Nothing is posted for you. On the day, copy the words and paste them yourself.");
    onSheetWithMedallion(screen.getByRole("heading", { level: 2, name: "No posts planned" }));
  });
});
