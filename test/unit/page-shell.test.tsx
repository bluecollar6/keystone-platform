import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "@/components/dashboard/page-shell";
import { PropertiesList } from "@/components/dashboard/properties-list";
import PropertiesPage from "@/app/(dashboard)/dashboard/properties/page";

/**
 * One page shell for the dashboard's tools: one content width and one left edge (the logo's), a gold eyebrow naming
 * the area in the menu's own words, the page's own h1 and line, its own main action at the right. Properties is the
 * model page; its list is a paper sheet with a linen header strip.
 */
const state = vi.hoisted(() => ({ list: undefined as unknown, role: "owner" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn(), useAction: () => vi.fn(), useConvexAuth: () => ({ isAuthenticated: true }) }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:list") return state.list;
    if (name === "propertyRemove:keeps") return { showings: 0, offers: 0, archived: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  state.list = undefined;
  state.role = "owner";
});

const HOUSE = {
  _id: "p1",
  address: "12 Palm Way",
  city: "Naples",
  stage: "live",
  listPrice: 650000,
  beds: 3,
  baths: 2,
  sqft: 1850,
  progress: { done: 2, total: 5 },
  nextStep: { label: "Order photos" },
};

describe("the page shell", () => {
  it("names the area in a gold eyebrow, then the page's h1, a gold rule that draws once, its line, and the action at the right", () => {
    render(
      <DashboardPage area="people" title="Contacts" description="Everyone you work with." action={<button type="button">Add contact</button>}>
        <p>Body</p>
      </DashboardPage>,
    );
    const title = screen.getByRole("heading", { level: 1, name: "Contacts" });
    const header = title.closest("header")!;
    const eyebrow = within(header).getByText("People");
    expect(eyebrow).toHaveClass("eyebrow");
    expect(eyebrow.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const rule = header.querySelector(".gold-rule")!;
    expect(rule).toHaveAttribute("aria-hidden", "true");
    expect(rule).toHaveClass("rule-draw");
    const line = within(header).getByText("Everyone you work with.");
    expect(title.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const action = within(header).getByRole("button", { name: "Add contact" });
    expect(line.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Body").closest("header")).toBeNull();
  });

  it("is one width with one left edge: never centred, capped at 1280", () => {
    const { container } = render(<DashboardPage area="properties" title="Properties">x</DashboardPage>);
    const shell = container.firstElementChild!;
    expect(shell).toHaveClass("w-full", "max-w-[1280px]");
    expect(shell.className).not.toMatch(/mx-auto/);
  });

  it("leaves out the eyebrow for a page in no area, and the line and action when a page has none", () => {
    render(<DashboardPage title="Settings">x</DashboardPage>);
    const header = screen.getByRole("heading", { level: 1, name: "Settings" }).closest("header")!;
    expect(header.querySelector(".eyebrow")).toBeNull();
    expect(header.querySelectorAll("p")).toHaveLength(0);
    expect(within(header).queryAllByRole("button")).toEqual([]);
  });
});

describe("Properties, the model page", () => {
  it("sits in the shell: eyebrow Properties, its h1 and line, Add property at the right", () => {
    state.list = [HOUSE];
    render(<PropertiesList />);
    const header = screen.getByRole("heading", { level: 1, name: "Properties" }).closest("header")!;
    expect(header.querySelector(".eyebrow")).toHaveTextContent("Properties");
    expect(within(header).getByText("Each property shows its stage and the one thing to do next.")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Add property" })).toBeInTheDocument();
    expect(header.parentElement).toHaveClass("max-w-[1280px]");
    expect(header.parentElement!.className).not.toMatch(/mx-auto/);
  });

  it("sets the list on a paper sheet, with Active and Closed on a linen strip at its head", () => {
    state.list = [HOUSE];
    render(<PropertiesList />);
    const group = screen.getByRole("group", { name: "Which properties to show" });
    expect(group).toHaveClass("bg-linen");
    const sheet = group.parentElement!;
    expect(sheet).toHaveClass("bg-card", "rounded-xl", "shadow-soft");
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(1);
  });

  it("keeps the address in ink and the rest muted, with a calm hover", () => {
    state.list = [HOUSE];
    render(<PropertiesList />);
    const link = screen.getByRole("link", { name: /12 Palm Way/ });
    expect(within(link).getByText("12 Palm Way")).toHaveClass("text-foreground");
    expect(within(link).getByText(/Naples/)).toHaveClass("text-muted-foreground");
    expect(link.className).toMatch(/hover:bg-linen/);
  });

  it("sets the empty state on a sheet with the gold-wash medallion, words unchanged", () => {
    state.list = [];
    render(<PropertiesList />);
    const empty = screen.getByText(/No properties yet\. Add the first one you are working on/);
    expect(empty.querySelector(".bg-gold-wash")).not.toBeNull();
    expect(empty.closest(".bg-card")).not.toBeNull();
  });

  it("while the page loads, the waiting line sits at the same left edge (not centred)", () => {
    const html = renderToString(<PropertiesPage />);
    const holder = document.createElement("div");
    holder.innerHTML = html;
    const waiting = [...holder.querySelectorAll("p")].find((p) => p.textContent === "Loading your properties…")!;
    expect(waiting).toBeDefined();
    expect(waiting.className).not.toMatch(/mx-auto/);
  });
});
