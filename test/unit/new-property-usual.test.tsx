import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertyAddForm } from "@/components/dashboard/property-add-form";

const state = vi.hoisted(() => ({
  usual: undefined as unknown,
  push: vi.fn(),
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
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
    if (name === "personalize:newPropertyDefaults") return state.usual;
    if (name === "properties:assistantStatus") return { configured: true, importEstimateUsd: 0.03 };
    if (name === "properties:list") return [];
    return undefined;
  },
}));

const USUAL = { city: "Cape Coral", state: "FL", propertyType: "Single family" };
const FORT_MYERS = "https://www.zillow.com/homedetails/12-Palm-Way-Fort-Myers-FL-33901/1_zpid/";
const line = () => screen.queryByText(/from Personalize (is|are) filled in/);
const add = () => fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
const created = () => state.calls.find((call) => call.name === "properties:create")?.args;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.usual = undefined;
  state.calls = [];
  state.results = {};
});

describe("Add property starts with the agent's usual city, state and property type", () => {
  it("fills the empty boxes, says so, and adds the house with them", async () => {
    state.usual = USUAL;
    state.results["properties:create"] = "new-id";
    render(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.getByLabelText("City")).toHaveValue("Cape Coral");
    expect(screen.getByLabelText("State")).toHaveValue("FL");
    expect(screen.getByLabelText("Property type")).toHaveValue("Single family");
    expect(line()).toHaveTextContent(
      "Your usual city, state and property type from Personalize are filled in. Change them if this house is different.",
    );
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "12 Palm Way" } });
    add();
    await waitFor(() => expect(created()).toBeDefined());
    expect(created()).toEqual({ address: "12 Palm Way", city: "Cape Coral", state: "FL", propertyType: "Single family" });
  });

  it("lets a pasted listing link's city win, and stops calling that box usual", () => {
    state.usual = USUAL;
    render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: FORT_MYERS } });
    fireEvent.click(screen.getByRole("button", { name: /Fill in the form/ }));
    expect(screen.getByLabelText("City")).toHaveValue("Fort Myers");
    // The link's state is FL too, so that box still holds the usual value and is still named.
    expect(line()).toHaveTextContent(
      "Your usual state and property type from Personalize are filled in. Change them if this house is different.",
    );
  });

  it("never overwrites a city that came in with the listing from the browser", () => {
    state.usual = USUAL;
    render(<PropertyAddForm onCancel={() => {}} incoming={{ text: "Listing page text", url: FORT_MYERS, photos: [], skipped: 0 }} />);
    expect(screen.getByLabelText("City")).toHaveValue("Fort Myers");
    expect(screen.getByLabelText("State")).toHaveValue("FL");
    expect(screen.getByLabelText("Property type")).toHaveValue("Single family");
    expect(line()).toHaveTextContent("Your usual property type from Personalize is filled in.");
  });

  it("adds no city once the agent clears it, and the line stops naming it", async () => {
    state.usual = USUAL;
    state.results["properties:create"] = "new-id";
    render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "" } });
    expect(line()).toHaveTextContent("Your usual state and property type from Personalize are filled in.");
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "12 Palm Way" } });
    add();
    await waitFor(() => expect(created()).toBeDefined());
    expect(created()).toEqual({ address: "12 Palm Way", state: "FL", propertyType: "Single family" });
  });

  it("shows exactly what the assistant read, leaving a type it did not find empty", async () => {
    state.usual = USUAL;
    state.results["propertyAssistantActions:extractListing"] = {
      ok: true, costUsd: 0.03, fields: { address: "9 Bay St", city: "Cape Coral", state: "FL" },
    };
    render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: "A listing with no property type." } });
    fireEvent.click(screen.getByRole("button", { name: /Fill in the form/ }));
    await waitFor(() => expect(screen.getByLabelText("Street address")).toHaveValue("9 Bay St"));
    expect(screen.getByLabelText("Property type")).toHaveValue("");
    expect(screen.getByText(/Not found in what you gave it:/)).toBeInTheDocument();
    // City and state still hold the same words, so they are still named.
    expect(line()).toHaveTextContent("Your usual city and state from Personalize are filled in.");
  });

  it("changes nothing when the usual values arrive after a listing was brought in", async () => {
    state.results["propertyAssistantActions:extractListing"] = { ok: true, costUsd: 0.03, fields: { address: "9 Bay St" } };
    const view = render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: "A listing." } });
    fireEvent.click(screen.getByRole("button", { name: /Fill in the form/ }));
    await waitFor(() => expect(screen.getByLabelText("Street address")).toHaveValue("9 Bay St"));
    state.usual = USUAL;
    view.rerender(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.getByLabelText("City")).toHaveValue("");
    expect(screen.getByLabelText("Property type")).toHaveValue("");
    expect(line()).toBeNull();
  });

  it("fills empty boxes when values saved in another tab arrive, but never a box already typed in", () => {
    const view = render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Naples" } });
    state.usual = USUAL;
    view.rerender(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.getByLabelText("City")).toHaveValue("Naples");
    expect(screen.getByLabelText("State")).toHaveValue("FL");
    expect(line()).toHaveTextContent("Your usual state and property type from Personalize are filled in.");
  });

  it("offers to set them in a new tab when none are kept, and says nothing while loading", () => {
    const view = render(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.queryByText(/Same city, state and property type most of the time/)).toBeNull();
    state.usual = null;
    view.rerender(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.getByText(/Same city, state and property type most of the time\?/)).toHaveTextContent(
      "Same city, state and property type most of the time? Set them once in Personalize (it opens in a new tab) and they will be filled in here.",
    );
    const link = screen.getByRole("link", { name: "Set them once in Personalize" });
    expect(link).toHaveAttribute("href", "/dashboard/personalize?show=usual");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByLabelText("City")).toHaveValue("");
  });
});
