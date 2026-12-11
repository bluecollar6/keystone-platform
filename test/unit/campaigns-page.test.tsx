import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import CampaignsPage from "@/app/(dashboard)/dashboard/campaigns/page";
import NewCampaignPage from "@/app/(dashboard)/dashboard/campaigns/new/page";

// The list gives, per template, the fields it uses that cannot be filled in (worked out on the server).
const templates = [
  { _id: "good", name: "Welcome", cannotFill: [] as string[] },
  { _id: "bad", name: "Open house", cannotFill: ["{{propertyAddress}}", "{{city}}"] },
];
const state = vi.hoisted(() => ({ campaigns: [] as unknown[] }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "templates:list") return { templates, full: false, usedInComplete: true };
    if (name === "organizations:getCurrent") return { _id: "o1", ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "campaigns:sendingProblems") return [];
    return state.campaigns;
  },
}));
afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  state.campaigns = [];
});

const WAITING = "This template uses {{propertyAddress}} and {{city}}, which cannot be filled in, so this email waits and is not sent.";

describe("campaigns", () => {
  it("marks a campaign whose emails use a template with a field that cannot be filled, once, with a link to fix it", () => {
    state.campaigns = [
      { _id: "c1", name: "Open house follow-up", isActive: true, steps: [
        { delayDays: 0, templateId: "bad", channel: "email" }, { delayDays: 2, templateId: "bad", channel: "email" },
        { delayDays: 4, templateId: "good", channel: "email" },
      ] },
      { _id: "c2", name: "Welcome", isActive: true, steps: [{ delayDays: 0, templateId: "good", channel: "email" }] },
    ];
    render(<CampaignsPage />);
    expect(screen.getAllByText(/so this email waits and is not sent\./)).toHaveLength(1);
    expect(screen.getByText(/so this email waits and is not sent\./)).toHaveTextContent(WAITING);
    expect(screen.getByRole("link", { name: "Fix the template “Open house”" })).toHaveAttribute("href", "/dashboard/templates/bad");
  });

  it("an email in a new campaign on a good template says nothing; every box is named; no placeholder text", () => {
    const { container } = render(<NewCampaignPage />);
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("For example: New buyer welcome. Only you and your team see it.");
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    expect(screen.getByLabelText("Template for email 1")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "good" } });
    expect(screen.queryByText(/so this email waits/)).toBeNull();
    expect(screen.getByLabelText("Days to wait before email 1")).toBeInTheDocument();
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
  });
});

describe("an email on a bad template", () => {
  it("says so under that email, with a link to fix it", () => {
    render(<NewCampaignPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add an email" }));
    fireEvent.change(screen.getByLabelText("Template for email 1"), { target: { value: "bad" } });
    const note = screen.getByText(/so this email waits and is not sent\./);
    expect(note).toHaveTextContent(WAITING);
    expect(within(note).getByRole("link")).toHaveAttribute("href", "/dashboard/templates/bad?campaign=new");
  });
});
