import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PriceChange } from "@/components/dashboard/property-price";
import type { Id } from "../../convex/_generated/dataModel";
import { REFUSAL_SHAPES, ROLE_WORDS } from "../fixtures/refusal-shapes";

/** New price: a refusal's own words reach the agent however the backend sends them. */
const state = vi.hoisted(() => ({ error: null as Error | null }));

vi.mock("@/components/dashboard/property-price-history-pdf", () => ({ downloadPriceHistoryPdf: async () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = () => async () => {
    if (state.error) throw state.error;
    return null;
  };
  return { useMutation: call, useAction: call, useConvexAuth: () => ({ isAuthenticated: true }) };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => {
    if (args === "skip") return undefined;
    if (getFunctionName(ref) === "propertyPrices:history") {
      return { stage: "live", priceCents: 48_900_000, changes: [], untracked: false, cleared: false };
    }
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.error = null;
});

const house = { _id: "p1" as Id<"properties">, stage: "live", listPrice: 489000 };
const box = () => screen.getByLabelText("New asking price") as HTMLInputElement;
const said = (input: HTMLElement) =>
  (input.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "");

describe("new price: a refused change says the server's words", () => {
  it.each(REFUSAL_SHAPES)("$shape", async ({ error, shown }) => {
    state.error = error(ROLE_WORDS);
    render(<PriceChange property={house} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "New price" }));
    fireEvent.change(box(), { target: { value: "475000" } });
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    await waitFor(() => expect(said(box())[1]).toBe(shown === "words" ? ROLE_WORDS : "The price could not be changed. Try again."));
    expect(box().value).toBe("475000");
  });
});
