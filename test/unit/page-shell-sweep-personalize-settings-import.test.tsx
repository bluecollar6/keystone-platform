import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalizeForm } from "@/components/dashboard/personalize-form";
import SettingsLayout from "@/app/(dashboard)/dashboard/settings/layout";
import ImportContactsPage from "@/app/(dashboard)/dashboard/contacts/import/page";

/**
 * The sweep, third batch: Personalize and the contacts import page in the page shell; Settings at the same left edge
 * with the same letterhead, its "Settings" staying an h2 so each tab's own h1 stays the page's only h1.
 */
const state = vi.hoisted(() => ({ saved: undefined as unknown }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/dashboard/settings/tags" }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: vi.fn() }),
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: () => undefined,
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "personalize:get" ? state.saved : undefined),
}));

afterEach(() => {
  cleanup();
  state.saved = undefined;
});

const SAVED = {
  name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty",
  licenseNumber: "", website: "", accentColor: "#17403a", secondColor: null, fontStyle: "clean", postLayout: "band",
  logoUrl: null, headshotUrl: null, lookSummary: "",
  look: { configured: true, estimateUsd: 0.15, minPosts: 3, maxPosts: 10 },
  flyerShowPrice: true, flyerSmallPrint: "", writingStyle: null, descriptionLength: "medium", closingLine: "",
  avoidWords: [], hashtags: "", saved: true,
};


function shellOf(header: HTMLElement) {
  const shell = header.parentElement!;
  expect(shell).toHaveClass("max-w-[1280px]");
  expect(shell.className).not.toMatch(/mx-auto/);
}

describe("Personalize", () => {
  it("sits in the shell, its line in the header and its parts under it", () => {
    state.saved = SAVED;
    render(<PersonalizeForm />);
    const header = screen.getByRole("heading", { level: 1, name: "Personalize" }).closest("header")!;
    expect(within(header).getByText(/^Set these once\./)).toBeInTheDocument();
    shellOf(header);
    expect(header.contains(screen.getByRole("group", { name: "Parts of Personalize" }))).toBe(false);
  });

  it("waits at the same left edge", () => {
    state.saved = undefined;
    render(<PersonalizeForm />);
    expect(screen.getByRole("status")).not.toHaveClass("mx-auto");
  });
});

describe("Settings", () => {
  it("starts at the layout's edge, with Settings still an h2 over each tab's own h1, on the same letterhead", () => {
    render(
      <SettingsLayout>
        <h1>Tags</h1>
      </SettingsLayout>,
    );
    const settings = screen.getByRole("heading", { level: 2, name: "Settings" });
    // On a tab, Settings is a small label over the tab's own large h1 (settings-titles.test).
    expect(settings).toHaveClass("eyebrow");
    const header = settings.closest("header")!;
    // The small label has no gold rule of its own; the overview, with Settings large, keeps it (settings-titles.test).
    expect(header.querySelector(".gold-rule")).toBeNull();
    shellOf(header);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});

describe("Import Contacts", () => {
  it("sits in the shell under People, with its line, and the steps under the header", () => {
    render(<ImportContactsPage />);
    const header = screen.getByRole("heading", { level: 1, name: "Import Contacts" }).closest("header")!;
    expect(header.querySelector(".eyebrow")).toHaveTextContent("People");
    expect(within(header).getByText("Bring your contacts, households, and mailing addresses into your CRM.")).toBeInTheDocument();
    shellOf(header);
    expect(header.contains(screen.getByRole("list", { name: "Import progress" }))).toBe(false);
  });
});
