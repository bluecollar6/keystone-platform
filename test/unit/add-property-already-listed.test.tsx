import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyAddForm } from "@/components/dashboard/property-add-form";

/**
 * A4 (the owner's yes, 2026-12-08): a house brought in from a listing is asked "Is this house already listed?", and a
 * yes starts it at Live. Ticked at first only when the agent said the link is their own listing; otherwise Add waits
 * for an answer and says why. A house typed in by hand is not asked.
 */

const state = vi.hoisted(() => ({
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    return state.results[name] ?? null;
  };
  return { useMutation: call, useAction: call };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "personalize:newPropertyDefaults") return null;
    if (name === "properties:assistantStatus") return { configured: true, importEstimateUsd: 0.03 };
    if (name === "properties:list") return [];
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  state.calls = [];
  state.results = {};
});

const QUESTION = "Is this house already listed?";
const WAITS = "Choose whether this house is already listed first.";
const ZILLOW = "https://www.zillow.com/homedetails/3609-Valle-Santa-Cir-Cape-Coral-FL-33909/43424592_zpid/";
const created = () => state.calls.find((call) => call.name === "properties:create")?.args as Record<string, unknown> | undefined;
const addButton = () => screen.getByRole("button", { name: "Add property" });
const add = () => fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));

async function filledByTheAssistant(fields: Record<string, unknown> = { address: "12 Palm Way", city: "Cape Coral", listPrice: 425000 }) {
  state.results["properties:create"] = "new-id";
  state.results["propertyAssistantActions:extractListing"] = { ok: true, costUsd: 0.02, fields };
  render(<PropertyAddForm onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: "12 Palm Way ... $425,000 3 bd" } });
  fireEvent.click(screen.getByRole("button", { name: "Fill in the form for about $0.03" }));
  await waitFor(() => expect(screen.getByLabelText("Street address")).toHaveValue("12 Palm Way"));
}

it("a house typed in by hand is not asked, and starts where it always did", async () => {
  state.results["properties:create"] = "new-id";
  render(<PropertyAddForm onCancel={() => {}} />);
  expect(screen.queryByRole("group", { name: QUESTION })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "12 Palm Way" } });
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(created()).not.toHaveProperty("stage");
});

it("brought in from a listing, nothing is chosen at first and Add waits, saying why", async () => {
  await filledByTheAssistant();
  expect(screen.getByRole("group", { name: QUESTION })).toBeInTheDocument();
  expect(screen.getByLabelText("Yes, it is on the market")).not.toBeChecked();
  expect(screen.getByLabelText("No, not yet")).not.toBeChecked();
  expect(addButton()).toBeDisabled();
  expect(addButton()).toHaveAccessibleDescription(WAITS);
  // Sent anyway (Enter in a box): nothing is made.
  add();
  await Promise.resolve();
  expect(created()).toBeUndefined();
});

it("No: it starts at Win the listing, as before", async () => {
  await filledByTheAssistant();
  fireEvent.click(screen.getByLabelText("No, not yet"));
  expect(screen.getByText("It starts at Win the listing.")).toBeInTheDocument();
  expect(addButton()).toBeEnabled();
  expect(screen.queryByText(WAITS)).not.toBeInTheDocument();
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(created()).not.toHaveProperty("stage");
});

it("Yes: it starts at Live, and says how to write the Just listed post", async () => {
  await filledByTheAssistant();
  fireEvent.click(screen.getByLabelText("Yes, it is on the market"));
  expect(
    screen.getByText("It starts at Live, where you log showings and offers. To write the Just listed post, move it to Marketing on its page."),
  ).toBeInTheDocument();
  add();
  await waitFor(() => expect(created()).toBeDefined());
  expect(created()).toMatchObject({ address: "12 Palm Way", stage: "live" });
});

it("Yes with no asking price or photos: it says what is missing, and the line shrinks as they are added", async () => {
  await filledByTheAssistant({ address: "12 Palm Way", city: "Cape Coral" });
  fireEvent.click(screen.getByLabelText("Yes, it is on the market"));
  expect(screen.getByText("This house has no asking price or photos yet. Add them here before you save, or on its page.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Asking price ($)"), { target: { value: "425000" } });
  expect(screen.getByText("This house has no photos yet. Add them here before you save, or on its page.")).toBeInTheDocument();
  // No, not yet: a house not yet listed is not expected to have them.
  fireEvent.change(screen.getByLabelText("Asking price ($)"), { target: { value: "" } });
  fireEvent.click(screen.getByLabelText("No, not yet"));
  expect(screen.queryByText(/This house has no/)).not.toBeInTheDocument();
});

it("brought in from the agent's own listing link, Yes is chosen already", async () => {
  state.results["listingLinkActions:read"] = {
    ok: true, wholeGallery: true,
    facts: { address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", listPrice: "389900" },
    photoUrls: ["https://photos.example.com/fp/a.jpg"],
  };
  state.results["properties:create"] = "new-id";
  const photo = new Blob([new Uint8Array(20_000)], { type: "image/jpeg" });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => photo })));
  render(<PropertyAddForm onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });
  fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use its photos."));
  fireEvent.click(screen.getByRole("button", { name: "Bring in the details and photos" }));
  expect(await screen.findByText("1 photo copied from the listing page")).toBeInTheDocument();
  expect(screen.getByLabelText("Yes, it is on the market")).toBeChecked();
  expect(addButton()).toBeEnabled();
  expect(screen.queryByText(/This house has no/)).not.toBeInTheDocument();
});
