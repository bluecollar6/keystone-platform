import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import IntegrationsPage from "@/app/(dashboard)/dashboard/settings/integrations/page";
import { isFeatureRouteAvailable } from "@/lib/feature-readiness";
import type * as Readiness from "@/lib/feature-readiness";

const state = vi.hoisted(() => ({ access: true as boolean | undefined, social: false }));
vi.mock("@/hooks/use-edit-access", () => ({ useEditAccess: () => state.access }));
// Planned posts' own switch, set by each test.
vi.mock("@/lib/feature-readiness", async (original) => {
  const real = await original<typeof Readiness>();
  return { ...real, featureOn: (key: Parameters<typeof real.featureOn>[0], ...rest: unknown[]) => (key === "social" ? state.social : real.featureOn(key, ...(rest as []))) };
});

beforeEach(() => {
  state.access = true;
  state.social = false;
});
afterEach(cleanup);
const part = (name: string) => within(screen.getByRole("region", { name }));

describe("Settings → Connections", () => {
  it("is called Connections: its heading says so, while its address stays …/settings/integrations", () => {
    render(<IntegrationsPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Connections");
    expect(screen.queryByText("Integrations")).toBeNull();
  });

  it("lists what works, each with a link to a screen that is on", () => {
    render(<IntegrationsPage />);
    const links = part("Works").getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Import contacts", "Add a property"]);
    for (const link of links) expect(isFeatureRouteAvailable(link.getAttribute("href")!.split("?")[0], false)).toBe(true);
  });

  it("brings in a listing the way the Add property form says first: its link, then the saved page", () => {
    render(<IntegrationsPage />);
    expect(part("Works").getByText(/^Paste your listing’s link on the Add property form\./)).toHaveTextContent(
      "Paste your listing’s link on the Add property form. For your own listing on Zillow, that brings in the details and every photo. Or save the listing page in your browser and choose that file.",
    );
  });

  it("says what is not available, with nothing to press, fill in or connect anywhere", () => {
    render(<IntegrationsPage />);
    const missing = part("Not available yet");
    expect(missing.getAllByRole("heading", { level: 3 }).map((one) => one.textContent)).toEqual([
      "Gmail and Outlook email", "Google and Outlook calendars", "Facebook, Instagram and LinkedIn", "Your MLS", "County property records",
    ]);
    expect(missing.queryAllByRole("link")).toEqual([]);
    for (const role of ["button", "textbox", "combobox", "checkbox", "switch"]) expect(screen.queryAllByRole(role)).toEqual([]);
    expect(document.body.textContent).not.toMatch(/mock|coming soon|connected|API|OAuth|configur|\$/i);
  });

  it("someone who may only look is told why there is nothing to open", () => {
    state.access = false;
    render(<IntegrationsPage />);
    expect(screen.getByText("Only people who can edit can bring these in.")).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toEqual([]);
  });

  it("with Planned posts off, the social line points to Content, as before", () => {
    render(<IntegrationsPage />);
    expect(part("Not available yet").getByText(/^Nothing is posted for you\./)).toHaveTextContent(
      "Nothing is posted for you. Until then, copy your post from Content and paste it there.",
    );
  });

  it("with Planned posts on, the social line points there, with a link anyone may follow (walk 24)", () => {
    state.social = true;
    for (const access of [true, false]) {
      state.access = access;
      const view = render(<IntegrationsPage />);
      const missing = part("Not available yet");
      expect(missing.getByText(/^Nothing is posted for you\./)).toHaveTextContent(
        "Nothing is posted for you. Until then, copy your post from Planned posts and paste it there.",
      );
      expect(missing.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Planned posts", "/dashboard/social"]]);
      expect(missing.queryByText(/from Content/)).toBeNull();
      view.unmount();
    }
  });
});
