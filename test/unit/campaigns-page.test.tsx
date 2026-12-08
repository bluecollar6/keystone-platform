import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import CampaignsPage from "@/app/(dashboard)/dashboard/campaigns/page";

const templates = [
  { _id: "good", name: "Welcome", subject: "Hi {{firstName}}", body: "<p>From {{agentName}}</p>" },
  { _id: "bad", name: "Open house", subject: "At {{propertyAddress}}", body: "<p>{{city}} and {{firstName}}</p>" },
];
const state = vi.hoisted(() => ({ campaigns: [] as unknown[] }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) =>
    getFunctionName(ref) === "templates:list" ? templates : state.campaigns,
}));
afterEach(() => {
  cleanup();
  state.campaigns = [];
});

const WAITING = "This template uses {{propertyAddress}} and {{city}}, which cannot be filled in. Steps using it are waiting.";

describe("campaigns", () => {
  it("marks a campaign whose steps use a template with a field that cannot be filled, once, with a link to fix it", () => {
    state.campaigns = [
      { _id: "c1", name: "Open house follow-up", isActive: true, steps: [
        { delayDays: 0, templateId: "bad", channel: "email" }, { delayDays: 2, templateId: "bad", channel: "email" },
        { delayDays: 4, templateId: "good", channel: "email" },
      ] },
      { _id: "c2", name: "Welcome", isActive: true, steps: [{ delayDays: 0, templateId: "good", channel: "email" }] },
    ];
    render(<CampaignsPage />);
    expect(screen.getAllByText(/Steps using it are waiting\./)).toHaveLength(1);
    expect(screen.getByText(/Steps using it are waiting\./)).toHaveTextContent(WAITING);
    expect(screen.getByRole("link", { name: "Edit the template “Open house”" })).toHaveAttribute("href", "/dashboard/templates/bad");
  });

  it("marks a step in a new campaign when its template uses such a field, names every box, and has no placeholder text", () => {
    const { container } = render(<CampaignsPage />);
    fireEvent.click(screen.getByRole("button", { name: /New Campaign/ }));
    expect(screen.getByLabelText("Campaign Name")).toHaveAccessibleDescription("For example: Welcome Series");
    expect(screen.getByLabelText("Trigger Tag (optional)")).toHaveAccessibleDescription(
      "For example: Buyer Saved as a label for now. Contacts are not added to a campaign automatically yet.",
    );
    fireEvent.click(screen.getByRole("button", { name: /Add Step/ }));
    // The first template is a good one: nothing to say.
    expect(screen.queryByText(/Steps using it are waiting\./)).toBeNull();
    expect(screen.getByLabelText("Days to wait before step 1")).toBeInTheDocument();
    expect(container.querySelectorAll("[placeholder]")).toHaveLength(0);
  });
});

describe("a step on a bad template", () => {
  it("says so under that step", () => {
    templates.reverse();
    try {
      render(<CampaignsPage />);
      fireEvent.click(screen.getByRole("button", { name: /New Campaign/ }));
      fireEvent.click(screen.getByRole("button", { name: /Add Step/ }));
      const note = screen.getByText(/Steps using it are waiting\./);
      expect(note).toHaveTextContent(WAITING);
      expect(within(note).getByRole("link")).toHaveAttribute("href", "/dashboard/templates/bad");
    } finally {
      templates.reverse();
    }
  });
});
