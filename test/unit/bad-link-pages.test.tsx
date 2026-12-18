import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import DealPage from "@/app/(dashboard)/dashboard/transactions/[id]/page";
import { ContactDetails } from "@/components/dashboard/contact-details";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * A mistyped or stale link to a house, a deal or a person shows that page's own "not found" words, not "Something went
 * wrong!". The server here answers as the real one does: the page's main question takes any string and finds nothing
 * for a bad one; any other question given a bad id refuses it, as Convex refuses an id of the wrong kind. So the page
 * must ask nothing else with the address's id until the main row is known.
 */

const BAD = "not-an-id";
/** The questions that take any string, and what they answer to a bad one. */
const TAKE_ANY: Record<string, unknown> = {
  "properties:get": null,
  "transactions:get": null,
  "documents:listByTransaction": [],
  "contacts:get": null,
};
const state = vi.hoisted(() => ({ asked: [] as { name: string; args: unknown }[] }));

vi.mock("@/lib/feature-readiness", () => ({ developmentFeaturesEnabled: false, featureOn: () => true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }), useAuth: () => ({ getToken: async () => "t" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: Record<string, unknown> | "skip") => {
    const name = getFunctionName(ref);
    if (args === "skip") return undefined;
    state.asked.push({ name, args });
    if (Object.values(args ?? {}).includes(BAD)) {
      if (name in TAKE_ANY) return TAKE_ANY[name];
      throw new Error(`[CONVEX Q(${name})] ArgumentValidationError: Value does not match validator. Value: "${BAD}"`);
    }
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tags:list") return { tags: [] };
    return undefined;
  },
}));
afterEach(() => {
  cleanup();
  state.asked = [];
});

/** Everything asked with the bad id: only the questions that take any string. */
const askedWithBad = () => state.asked.filter(({ args }) => Object.values((args as Record<string, unknown>) ?? {}).includes(BAD)).map(({ name }) => name);

it("a house's page with a bad id says the house is not found", () => {
  render(<PropertyWorkspace id={BAD as Id<"properties">} />);
  expect(screen.getByRole("heading", { name: "Property not found" })).toBeInTheDocument();
  expect(screen.getByText("It may have been removed, or the link is wrong.")).toBeInTheDocument();
  expect(new Set(askedWithBad())).toEqual(new Set(["properties:get"]));
});

it("a deal's page with a bad id says the deal is not here", async () => {
  const params = Promise.resolve({ id: BAD });
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <DealPage params={params} />
      </Suspense>,
    );
  });
  expect(screen.getByText("This deal is not here. It may have been deleted.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to deals" })).toHaveAttribute("href", "/dashboard/transactions");
  expect(new Set(askedWithBad())).toEqual(new Set(["transactions:get", "documents:listByTransaction"]));
});

it("a person's page with a bad id says the contact is not found", () => {
  render(<ContactDetails contactId={BAD as Id<"contacts">} />);
  expect(screen.getByRole("heading", { name: "Contact not found" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Return to contacts" })).toHaveAttribute("href", "/dashboard/contacts");
  expect(new Set(askedWithBad())).toEqual(new Set(["contacts:get"]));
});
