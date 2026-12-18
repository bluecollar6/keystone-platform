import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import CampaignsPage from "@/app/(dashboard)/dashboard/campaigns/page";
import TemplatesPage from "@/app/(dashboard)/dashboard/templates/page";
import BlogPage from "@/app/(dashboard)/dashboard/blog/page";
import { SEND_TIME_LINE } from "../../convex/lib/campaignText";
import { TEMPLATES_SAID } from "@/components/dashboard/template-form";

/** The sweep, second batch: Campaigns, Email templates and Blog in the page shell, their empty states on paper. */
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useMutation: () => vi.fn(),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
}));
vi.mock("@/hooks/use-admin-access", () => ({ useAdminAccess: () => true }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "templates:list") return { templates: [], full: false, more: false, usedInComplete: true };
    if (name === "organizations:getCurrent") return { _id: "o1", ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "campaigns:sendingProblems") return [];
    if (name === "campaigns:list") return [];
    return undefined;
  },
}));

afterEach(cleanup);

function inShell(eyebrow: string, title: string) {
  const h1 = screen.getByRole("heading", { level: 1, name: title });
  const header = h1.closest("header")!;
  expect(header.querySelector(".eyebrow")).toHaveTextContent(eyebrow);
  const shell = header.parentElement!;
  expect(shell).toHaveClass("max-w-[1280px]");
  expect(shell.className).not.toMatch(/mx-auto/);
  return { h1, header };
}

function onSheetWithMedallion(heading: string) {
  const sheet = screen.getByRole("heading", { level: 2, name: heading }).closest(".bg-card");
  expect(sheet).not.toBeNull();
  expect(sheet!.querySelector(".bg-gold-wash")).not.toBeNull();
}

describe("Campaigns", () => {
  it("sits in the shell under People, both its lines in the header, New campaign at the right", () => {
    render(<CampaignsPage />);
    const { header } = inShell("People", "Campaigns");
    expect(within(header).getByText("A set of emails sent to a person one after another, a few days apart, after you add them.")).toBeInTheDocument();
    expect(within(header).getByText(SEND_TIME_LINE)).toBeInTheDocument();
    // The two lines are two paragraphs side by side, never one inside the other.
    expect(header.querySelector("p p")).toBeNull();
    expect(within(header).getByRole("link", { name: "New campaign" })).toHaveAttribute("href", "/dashboard/campaigns/new");
    onSheetWithMedallion("No campaigns yet");
  });
});

describe("Email templates", () => {
  it("sits in the shell under People, with New template at the right", () => {
    render(<TemplatesPage />);
    const { header } = inShell("People", "Email templates");
    expect(within(header).getByText(TEMPLATES_SAID)).toBeInTheDocument();
    expect(within(header).getByRole("link", { name: "New template" })).toHaveAttribute("href", "/dashboard/templates/new");
    onSheetWithMedallion("No templates yet");
  });
});

describe("Blog", () => {
  it("sits in the shell under Marketing, its h1 still able to take focus, with New post at the right", () => {
    render(<BlogPage />);
    const { h1, header } = inShell("Marketing", "Blog");
    expect(h1).toHaveAttribute("tabindex", "-1");
    expect(within(header).getByText("Posts you write for your website.")).toBeInTheDocument();
    expect(within(header).getByRole("link", { name: "New post" })).toBeInTheDocument();
    onSheetWithMedallion("No posts yet");
  });
});
