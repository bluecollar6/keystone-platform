import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { PropertiesList, formatFacts, formatPrice } from "@/components/dashboard/properties-list";
import { PropertyWorkspace } from "@/components/dashboard/property-workspace";
import { stageProgress, stepsFor } from "../../convex/lib/propertyStages";
import type { Id } from "../../convex/_generated/dataModel";

const state = vi.hoisted(() => ({
  list: undefined as unknown,
  workspace: undefined as unknown,
  role: "owner",
  push: vi.fn(),
  assistant: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:list") return state.list;
    if (name === "properties:get") return state.workspace;
    if (name === "properties:assistantStatus") return state.assistant;
    if (name === "contacts:list") return [{ _id: "c1", primaryName: "Dana Seller" }];
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.list = undefined;
  state.workspace = undefined;
  state.assistant = undefined;
  state.role = "owner";
  state.calls = [];
  state.results = {};
});

function workspace(overrides: Record<string, unknown> = {}) {
  const property = {
    _id: "p1" as Id<"properties">,
    address: "12 Palm Way",
    city: "Cape Coral",
    stage: "prospect" as const,
    listPrice: 400000,
    photoCount: 0,
    photosReadCount: 0,
    completedSteps: [] as string[],
    ...overrides,
  };
  return {
    property,
    photos: [],
    seller: null,
    agent: { name: "Sam Agent", phone: "239-555-0100", email: "sam@example.com", brokerageName: "Sample Realty" },
    steps: stepsFor(property),
    progress: stageProgress(property),
    assistant: { configured: false, unreadPhotos: 0, readEstimateUsd: 0, descriptionEstimateUsd: 0.05, spentUsd: 0 },
    video: { connected: false, planEstimateUsd: 3, minPhotos: 8, filmUrl: null, posterUrl: null, reels: [] },
  };
}

describe("formatting", () => {
  it("writes price and facts the way a listing would", () => {
    expect(formatPrice(425000)).toBe("$425,000");
    expect(formatPrice(undefined)).toBeNull();
    expect(formatFacts({ beds: 3, baths: 2, sqft: 1850 })).toBe("3 bd · 2 ba · 1,850 sq ft");
    expect(formatFacts({ beds: 3 })).toBe("3 bd");
  });
});

describe("Properties list", () => {
  it("shows loading, then an empty message", () => {
    const { rerender } = render(<PropertiesList />);
    expect(screen.getByText("Loading your properties…")).toBeInTheDocument();
    state.list = [];
    rerender(<PropertiesList />);
    expect(screen.getByText(/No properties yet/)).toBeInTheDocument();
  });

  it("lists each property with its stage and next step", () => {
    state.list = [{
      _id: "p1", address: "12 Palm Way", city: "Cape Coral", stage: "prep", listPrice: 400000,
      beds: 3, photoCount: 0, coverUrl: null, progress: { done: 1, total: 4 },
      nextStep: { label: "Add the listing photos" },
    }];
    render(<PropertiesList />);
    const link = screen.getByRole("link", { name: /12 Palm Way/ });
    expect(link).toHaveAttribute("href", "/dashboard/properties/p1");
    expect(link).toHaveTextContent("Cape Coral · $400,000 · 3 bd");
    expect(link).toHaveTextContent("Prep · 1 of 4 done · Next: Add the listing photos");
  });

  it("adds a property and opens it", async () => {
    state.list = [];
    state.results["properties:create"] = "new-id";
    render(<PropertiesList />);
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id"));
    expect(state.calls).toEqual([{ name: "properties:create", args: { address: "9 Bay St" } }]);
    // No assistant connected in this test, so no import section is offered.
    expect(screen.queryByText(/Already listed somewhere/)).not.toBeInTheDocument();
  });

  it("fills the form from a pasted listing, shows the price first, and saves only what the agent confirms", async () => {
    const { toast } = await import("sonner");
    state.list = [];
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["properties:create"] = "new-id";
    state.results["propertyAssistantActions:extractListing"] = {
      ok: true, costUsd: 0.02,
      fields: { address: "12 Palm Way", city: "Cape Coral", listPrice: 425000, beds: 3, baths: 2.5,
        description: "Canal-front home.", sellingPoints: ["Pool", "New roof 2023"],
        extraFacts: [{ label: "Lot size", value: "0.23 acres" }, { label: "HOA fee", value: "$120 a month" }] },
    };
    render(<PropertiesList />);
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: "12 Palm Way ... $425,000 3 bd" } });
    fireEvent.click(screen.getByRole("button", { name: "Fill in the form for about $0.03" }));
    await waitFor(() => expect(screen.getByLabelText("Street address")).toHaveValue("12 Palm Way"));
    expect(toast.success).toHaveBeenCalledWith("Filled in for $0.02. Check each field before you add it.");
    expect(screen.getByLabelText("Baths")).toHaveValue("2.5");
    expect(screen.getByLabelText("Listing description")).toHaveValue("Canal-front home.");
    expect(screen.getByLabelText("More facts, one per line")).toHaveValue("Lot size: 0.23 acres\nHOA fee: $120 a month");
    // The agent is told what the listing did not state, instead of finding silent gaps.
    expect(screen.getByText(/Not found in what you gave it: square feet, year built\./)).toBeInTheDocument();
    expect(state.calls).toEqual([
      { name: "propertyAssistantActions:extractListing", args: { text: "12 Palm Way ... $425,000 3 bd", files: undefined } },
    ]);

    // The agent corrects a field before saving.
    fireEvent.change(screen.getByLabelText("Beds"), { target: { value: "4" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id"));
    expect(state.calls.slice(1)).toEqual([
      { name: "properties:create", args: {
        address: "12 Palm Way", city: "Cape Coral", listPrice: 425000, beds: 4, baths: 2.5,
        extraFacts: [{ label: "Lot size", value: "0.23 acres" }, { label: "HOA fee", value: "$120 a month" }],
      } },
      { name: "properties:saveDescription", args: { id: "new-id", headline: undefined, description: "Canal-front home.", sellingPoints: ["Pool", "New roof 2023"] } },
    ]);
  });

  it("shows the assistant's reason when an import is refused and leaves the form empty", async () => {
    const { toast } = await import("sonner");
    state.list = [];
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["propertyAssistantActions:extractListing"] = { ok: false, message: "No property details were found in that." };
    render(<PropertiesList />);
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    fireEvent.click(screen.getByRole("button", { name: /Fill in the form/ }));
    expect(toast.error).toHaveBeenCalledWith("Paste the listing text or choose a file first.");
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: " https://www.homes.com/property/abc/ " } });
    expect(screen.getByText("Three quick steps bring this listing in.")).toBeInTheDocument();
    expect(screen.getByLabelText("Listing text")).toHaveValue("");
    expect(state.calls).toEqual([]);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: /Fill in the form/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No property details were found in that."));
    expect(screen.getByLabelText("Street address")).toHaveValue("");
  });

  const ZILLOW = "https://www.zillow.com/homedetails/3609-Valle-Santa-Cir-Cape-Coral-FL-33909/103186753_zpid/?utm_source=nativeshare_activation_v1";

  it("fills the address from a pasted listing link for free, wherever the link is pasted", async () => {
    const { toast } = await import("sonner");
    state.list = [];
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    render(<PropertiesList />);
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });
    expect(screen.getByLabelText("Street address")).toHaveValue("3609 Valle Santa Cir");
    expect(screen.getByLabelText("City")).toHaveValue("Cape Coral");
    expect(screen.getByLabelText("State")).toHaveValue("FL");
    expect(screen.getByLabelText("ZIP")).toHaveValue("33909");
    expect(screen.getByText(/The address is filled in from your Zillow link\. Three quick steps/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the listing" })).toHaveAttribute("href", ZILLOW);
    expect(state.calls).toEqual([]);

    // Clicking before anything is copied from the page spends nothing and says what to do.
    const clipboard = { read: vi.fn(async () => { throw new Error("no"); }), readText: vi.fn(async () => ZILLOW) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: /Paste and fill in for about \$0\.03/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Nothing from the listing page is copied yet")));
    expect(state.calls).toEqual([]);

    // With the page copied, one click pastes it, fills the form and offers the photos.
    const page = "3609 Valle Santa Cir, Cape Coral, FL 33909 $389,000 3 bd 2 ba 1,712 sqft. ".repeat(5);
    const blob = (text: string) => ({ text: async () => text });
    clipboard.read = vi.fn(async () => [{
      types: ["text/plain", "text/html"],
      getType: async (type: string) =>
        blob(type === "text/html" ? '<img src="https://photos.example.com/1.jpg">' : page),
    }]) as never;
    state.results["propertyAssistantActions:extractListing"] = {
      ok: true, costUsd: 0.02, fields: { address: "3609 Valle Santa Cir", city: "Cape Coral", listPrice: 389000, beds: 3, baths: 2, sqft: 1712 },
    };
    fireEvent.click(screen.getByRole("button", { name: /Paste and fill in/ }));
    await waitFor(() => expect(screen.getByLabelText("Asking price ($)")).toHaveValue("389000"));
    expect(state.calls).toEqual([{ name: "propertyAssistantActions:extractListing", args: { text: page.trim(), files: undefined } }]);
    expect(screen.queryByText(/Three quick steps/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Also bring in the 1 photo from this listing/)).toBeInTheDocument();
    state.calls.length = 0;

    // Pasted into the address box and submitted: it becomes the address, and nothing is saved yet.
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: ZILLOW } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    expect(screen.getByLabelText("Street address")).toHaveValue("3609 Valle Santa Cir");
    expect(state.calls).toEqual([]);
  });

  it("takes a listing handed over by the browser button, and will not add its photos until the agent confirms the rights", async () => {
    const { toast } = await import("sonner");
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 2, rejected: [] };
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ storageId: "s1" }) }));
    vi.stubGlobal("fetch", fetchMock);
    const photo = (name: string) => new File([new Uint8Array(10)], name, { type: "image/jpeg" });
    render(
      <PropertyAddForm
        onCancel={() => {}}
        incoming={{ text: "Listing page text", url: ZILLOW, photos: [photo("a.jpg"), photo("b.jpg")], skipped: 3 }}
      />,
    );
    expect(screen.getByText(/Received the listing from your browser with 2 photos\. 3 photos could not be copied/)).toBeInTheDocument();
    expect(screen.getByLabelText("Listing text")).toHaveValue("Listing page text");
    expect(screen.getByLabelText("Street address")).toHaveValue("3609 Valle Santa Cir");

    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Tick the box"));
    expect(state.calls).toEqual([]);

    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use these photos."));
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id"));
    expect(state.calls.map((call) => call.name)).toEqual([
      "properties:create", "properties:generatePhotoUploadUrl", "properties:generatePhotoUploadUrl", "properties:addPhotos",
    ]);
    expect(state.calls[0].args).toEqual({ address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledWith("Property added with 2 photos.");
    vi.unstubAllGlobals();
  });

  it("offers one tick box to bring in the photos from a pasted listing page", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 2, rejected: [] };
    const photo = new Blob([new Uint8Array(20_000)], { type: "image/jpeg" });
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.startsWith("https://photos.") ? { ok: true, blob: async () => photo } : { ok: true, json: async () => ({ storageId: "s1" }) },
    ));
    render(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.queryByText(/Also bring in/)).not.toBeInTheDocument();
    fireEvent.paste(screen.getByLabelText("Listing text"), {
      clipboardData: {
        files: [],
        getData: (type: string) =>
          type === "text/html" ? '<img src="https://photos.example.com/1.jpg"><img src="https://photos.example.com/2.jpg">' : "",
      },
    });
    fireEvent.click(screen.getByLabelText(/Also bring in the 2 photos from this listing\. It is my own listing/));
    expect(await screen.findByText("2 photos copied from the listing page")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id"));
    expect(state.calls.map((call) => call.name)).toEqual([
      "properties:create", "properties:generatePhotoUploadUrl", "properties:generatePhotoUploadUrl", "properties:addPhotos",
    ]);
    vi.unstubAllGlobals();
  });

  it("lets the agent drop the copied photos and use their own instead", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.results["properties:create"] = "new-id";
    render(
      <PropertyAddForm
        onCancel={() => {}}
        incoming={{ text: "t", photos: [new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" })], skipped: 0 }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove the copied photos" }));
    expect(screen.queryByText(/copied from the listing page/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalled());
    expect(state.calls.map((call) => call.name)).toEqual(["properties:create"]);
  });

  it("hides the add button from read-only members", () => {
    state.list = [];
    state.role = "viewer";
    render(<PropertiesList />);
    expect(screen.queryByRole("button", { name: "Add property" })).not.toBeInTheDocument();
  });
});

// Each stage shows only its own tools, and the details sit behind the Property info button.
// The page follows the property's stage, so a test looks at a stage by putting the property in it.
const STAGE_NUMBER: Record<string, string> = { prep: "2. Prep", marketing: "3. Marketing", live: "4. Live" };
function look(stage: string) {
  const current = state.workspace as { property: Record<string, unknown> };
  state.workspace = { ...current, property: { ...current.property, stage } };
  cleanup();
  render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
  expect(screen.getByRole("button", { name: STAGE_NUMBER[stage] })).toHaveAttribute("aria-current", "step");
}
const openInfo = () => fireEvent.click(screen.getByRole("button", { name: "Property info" }));

describe("Property page", () => {
  it("says when a property cannot be found", () => {
    state.workspace = null;
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByRole("heading", { name: "Property not found" })).toBeInTheDocument();
  });

  it("shows the current stage, its checklist, and which steps the data has already settled", () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByRole("button", { name: "1. Win the listing" })).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("1 of 4 done")).toBeInTheDocument();
    expect(screen.getByText("Set the asking price").closest("li")).toHaveTextContent("(done)");
    expect(screen.getByText("Link the seller").closest("li")).toHaveTextContent("(not done yet)");
    // The facts are one line under the address; the form is behind one button.
    expect(screen.getByText(/Cape Coral · \$400,000/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Street address")).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByText("Link the seller").closest("li") as HTMLElement).getByRole("button", { name: "Open property info" }));
    expect(screen.getByLabelText("Street address")).toBeInTheDocument();
  });

  it("shows each stage's own tools only, and a stage button moves the property there", async () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    const regions = () => ["Photos", "Listing description", "Flyer", "Social posts", "Promo video"].filter((name) => screen.queryByRole("region", { name }));
    expect(regions()).toEqual([]);
    look("prep");
    expect(regions()).toEqual(["Photos", "Listing description"]);
    look("marketing");
    expect(regions()).toEqual(["Flyer", "Social posts", "Promo video"]);
    look("live");
    expect(regions()).toEqual(["Social posts"]);
    fireEvent.click(screen.getByRole("button", { name: "6. Closed" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "properties:setStage", args: { id: "p1", stage: "closed" } }]));
  });

  it("ticks a manual step and moves to the next stage", async () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Listing agreement signed" }));
    fireEvent.click(screen.getByRole("button", { name: /Move to Prep/ }));
    await waitFor(() => expect(state.calls).toHaveLength(2));
    expect(state.calls).toEqual([
      { name: "properties:setStepDone", args: { id: "p1", key: "agreement_signed", done: true } },
      { name: "properties:setStage", args: { id: "p1", stage: "prep" } },
    ]);
  });

  it("saves details, clearing a field that was emptied and linking the seller", async () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    const details = within(screen.getByRole("region", { name: "Property info" }));
    fireEvent.change(details.getByLabelText("Asking price ($)"), { target: { value: "" } });
    fireEvent.change(details.getByLabelText("Beds"), { target: { value: "3" } });
    fireEvent.change(details.getByLabelText("Seller"), { target: { value: "c1" } });
    fireEvent.change(details.getByLabelText("More facts, one per line"), { target: { value: "Lot size:  0.23 acres\nnot a fact" } });
    fireEvent.click(details.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toEqual({
      name: "properties:update",
      args: {
        id: "p1", address: "12 Palm Way", city: "Cape Coral", beds: 3, sellerContactId: "c1",
        extraFacts: [{ label: "Lot size", value: "0.23 acres" }], clearFields: ["listPrice"],
      },
    });
  });

  it("refuses a price that is not a number", async () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    fireEvent.change(screen.getByLabelText("Asking price ($)"), { target: { value: "lots" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled());
    expect(state.calls).toEqual([]);
  });

  it("saves the description with one selling point per line", async () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    look("prep");
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Three bedrooms." } });
    fireEvent.change(screen.getByLabelText("Selling points, one per line"), { target: { value: "Pool\n\n New roof " } });
    fireEvent.click(screen.getByRole("button", { name: "Approve and save" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0].args).toEqual({
      id: "p1", headline: undefined, description: "Three bedrooms.", sellingPoints: ["Pool", "New roof"],
    });
  });

  const READING = {
    roomType: "kitchen", isExterior: false, fixedFeatures: ["island with sink"], materials: [], furniture: [],
    palette: [], light: "", exits: [], appeal: "hero", sceneDescription: "A white kitchen.",
    model: "m", readAt: 1, costUsd: 0.03,
  };
  function withPhotos(assistant: Record<string, unknown> = {}) {
    const base = workspace({ stage: "prep", photoCount: 2, photosReadCount: 1 });
    return {
      ...base,
      photos: [
        { _id: "ph1", position: 0, url: "https://files.test/1.jpg", reading: READING },
        { _id: "ph2", position: 1, url: "https://files.test/2.jpg" },
      ],
      assistant: {
        configured: true, unreadPhotos: 1, readEstimateUsd: 0.04, descriptionEstimateUsd: 0.08,
        spentUsd: 0.03, budgetUsd: 5, ...assistant,
      },
    };
  }

  it("shows the price before reading, reads only unread photos, and reports what was spent", async () => {
    const { toast } = await import("sonner");
    state.workspace = withPhotos();
    state.results["propertyAssistantActions:readPhoto"] = { ok: true, costUsd: 0.03 };
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByText(/Spent on this property so far: \$0.03 of a \$5 limit/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Read 1 photo for about $0.04" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("1 photo read for $0.03."));
    expect(state.calls).toEqual([{ name: "propertyAssistantActions:readPhoto", args: { photoId: "ph2" } }]);
  });

  it("shows the assistant's reason when it refuses, and offers no button when it is not connected", async () => {
    const { toast } = await import("sonner");
    state.workspace = withPhotos();
    state.results["propertyAssistantActions:readPhoto"] = { ok: false, message: "Budget reached." };
    const { unmount } = render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    fireEvent.click(screen.getByRole("button", { name: /Read 1 photo/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Budget reached."));
    unmount();

    state.workspace = withPhotos({ configured: false });
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByText("The assistant is not connected yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Read 1 photo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draft with the assistant/ })).not.toBeInTheDocument();
  });

  it("writes social posts for a shown price, needs the open house time, and lets each post be copied", async () => {
    const { toast } = await import("sonner");
    const base = workspace() as unknown as { property: Record<string, unknown>; assistant: Record<string, unknown> };
    state.workspace = {
      ...base,
      property: { ...base.property, description: "A canal-front home." },
      assistant: { ...base.assistant, configured: true, socialEstimateUsd: 0.04 },
    };
    state.results["propertyAssistantActions:draftSocialPosts"] = { ok: true, costUsd: 0.03 };
    const view = render(<PropertyWorkspace id={"p1" as never} />);
    // Marketing writes the launch posts and nothing else.
    look("marketing");
    const launch = within(screen.getByRole("region", { name: "Social posts" }));
    expect(launch.getByText("Just listed posts")).toBeInTheDocument();
    expect(launch.queryByLabelText("What is the post about?")).not.toBeInTheDocument();
    look("live");
    const social = within(screen.getByRole("region", { name: "Social posts" }));
    expect(within(social.getByLabelText("What is the post about?")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Open house", "Price change"]);
    fireEvent.click(social.getByRole("button", { name: "Write the posts for about $0.04" }));
    expect(toast.error).toHaveBeenCalledWith("Type the open house day and time first.");
    expect(state.calls).toEqual([]);
    fireEvent.change(social.getByLabelText("Details"), { target: { value: "Saturday 1 to 4 pm" } });
    fireEvent.click(social.getByRole("button", { name: "Write the posts for about $0.04" }));
    await waitFor(() => expect(state.calls).toEqual([
      { name: "propertyAssistantActions:draftSocialPosts", args: { propertyId: "p1", occasion: "open_house", note: "Saturday 1 to 4 pm" } },
    ]));
    view.unmount();

    state.workspace = {
      ...(state.workspace as object),
      property: { ...base.property, description: "A canal-front home.", socialPosts: {
        occasion: "open_house", facebook: "Facebook text", instagram: "Instagram text", short: "Short text", generatedAt: 1,
      } },
    };
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PropertyWorkspace id={"p1" as never} />);
    // Open house posts are not shown with the launch posts.
    look("marketing");
    expect(screen.queryByText("Instagram text")).not.toBeInTheDocument();
    expect(screen.getByText(/Writing new posts replaces your open house posts/)).toBeInTheDocument();
    look("live");
    const again = within(screen.getByRole("region", { name: "Social posts" }));
    expect(again.getByText("Instagram text")).toBeInTheDocument();
    fireEvent.click(again.getAllByRole("button", { name: "Copy" })[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Facebook text"));
  });

  it("shows the promo video's price before each paid step, its progress, and the finished film", async () => {
    const base = workspace({ stage: "marketing" }) as unknown as { property: Record<string, unknown>; video: Record<string, unknown> };
    const show = (property: Record<string, unknown>, video: Record<string, unknown> = {}) => {
      state.workspace = { ...base, property: { ...base.property, ...property }, video: { ...base.video, connected: true, ...video } };
      const view = render(<PropertyWorkspace id={"p1" as never} />);
      return { view, section: within(screen.getByRole("region", { name: "Promo video" })) };
    };
    const record = { slug: "s", phase: "planning", run: 1, photosTotal: 12, photosSent: 12, photosAdded: 12, updatedAt: 1 };

    // Not connected: no button that could spend.
    state.workspace = workspace({ stage: "marketing" });
    let view = render(<PropertyWorkspace id={"p1" as never} />);
    let section = within(screen.getByRole("region", { name: "Promo video" }));
    expect(section.getByText(/until the video maker is connected/)).toBeInTheDocument();
    expect(section.queryByRole("button")).toBeNull();
    view.unmount();

    // Too few photos: says how many are needed.
    ({ view, section } = show({ photoCount: 3 }));
    expect(section.getByText(/needs at least 8 photos. This property has 3/)).toBeInTheDocument();
    view.unmount();

    // Step 1 shows its price and starts the plan.
    state.results["propertyVideoActions:plan"] = { ok: true };
    ({ view, section } = show({ photoCount: 12 }));
    fireEvent.click(section.getByRole("button", { name: "Plan the video for about $3.00" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyVideoActions:plan", args: { propertyId: "p1" } }]));
    view.unmount();

    // Working: progress and time left, no button.
    ({ view, section } = show({ photoCount: 12, video: { ...record, state: "planning", label: "Sorting the photos into rooms", etaSeconds: 700, startedAt: Date.now() - 350_000, updatedAt: Date.now() } }));
    expect(section.getByText("Sorting the photos into rooms…")).toBeInTheDocument();
    // How long is left, when it will be done, how far along, and what is happening.
    expect(section.getByText(/About 12 minutes left, done around \d+:\d\d [AP]M/)).toBeInTheDocument();
    expect(section.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");
    expect(section.getByText(/Started 5 minutes ago\. The AI is sorting the photos into rooms/)).toBeInTheDocument();
    expect(within(section.getByRole("list", { name: "Steps to the film" })).getByText(/Plan the film/)).toHaveAttribute("aria-current", "step");
    expect(section.queryByRole("button")).toBeNull();
    view.unmount();

    // Step 2 shows the film's price and sends the price the agent saw.
    state.calls.length = 0;
    state.results["propertyVideoActions:make"] = { ok: true };
    ({ view, section } = show({ photoCount: 12, video: { ...record, state: "planned", scenes: 18, estimateUsd: 12.5, upToUsd: 14 } }));
    expect(section.getByText(/18 scenes/)).toBeInTheDocument();
    expect(section.getByText(/up to \$14.00/)).toBeInTheDocument();
    fireEvent.click(section.getByRole("button", { name: "Make the video for about $12.50" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyVideoActions:make", args: { propertyId: "p1", shownUsd: 12.5 } }]));
    view.unmount();

    // Stopped: the reason, and a free check.
    state.calls.length = 0;
    state.results["propertyVideoActions:refresh"] = { ok: true };
    ({ view, section } = show({ photoCount: 12, video: { ...record, state: "stopped", scenes: 18, message: "The video account is out of credits." } }));
    expect(section.getByRole("alert")).toHaveTextContent("out of credits");
    expect(section.queryByRole("button", { name: /Plan the video/ })).toBeNull();
    fireEvent.click(section.getByRole("button", { name: "Check again (free)" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyVideoActions:refresh", args: { propertyId: "p1" } }]));
    view.unmount();

    // Ready: the film plays here and downloads, with its phone reels.
    ({ view, section } = show(
      { photoCount: 12, video: { ...record, state: "ready" } },
      { filmUrl: "https://files.example/film.mp4", posterUrl: null, reels: [{ url: "https://files.example/r1.mp4", label: "Pool", seconds: 21 }] },
    ));
    expect(section.getByLabelText("Promo video of 12 Palm Way")).toHaveAttribute("src", "https://files.example/film.mp4");
    expect(section.getByRole("link", { name: "Download the video" })).toHaveAttribute("href", "https://files.example/film.mp4");
    expect(section.getByRole("link", { name: "Phone reel 1 (21s)" })).toHaveAttribute("href", "https://files.example/r1.mp4");
  });

  it("lets the agent correct what the assistant saw", async () => {
    state.workspace = withPhotos();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    fireEvent.change(screen.getByLabelText("Room"), { target: { value: "kitchen and dining" } });
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toEqual({
      name: "properties:editPhotoReading",
      args: { id: "ph1", roomType: "kitchen and dining", sceneDescription: "A white kitchen." },
    });
  });

  it("drafts a description for a stated price and warns about unread photos", async () => {
    const { toast } = await import("sonner");
    state.workspace = withPhotos();
    state.results["propertyAssistantActions:draftDescription"] = { ok: true, costUsd: 0.05 };
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByText(/1 photo has not been read yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Draft with the assistant for about $0.08" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Draft ready for $0.05. Review it below."));
    expect(state.calls).toEqual([{ name: "propertyAssistantActions:draftDescription", args: { propertyId: "p1" } }]);
  });

  it("moves a photo to where it is dropped", async () => {
    state.workspace = withPhotos();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByText(/Drag a photo to move it/)).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("img").map((img) => img.closest("li") as HTMLLIElement);
    const dataTransfer = { effectAllowed: "" };
    fireEvent.dragStart(second, { dataTransfer });
    fireEvent.dragOver(first, { dataTransfer });
    fireEvent.drop(first, { dataTransfer });
    await waitFor(() => expect(state.calls).toEqual([
      { name: "properties:reorderPhotos", args: { propertyId: "p1", orderedIds: ["ph2", "ph1"] } },
    ]));
  });

  it("is read-only for members who cannot edit", () => {
    state.workspace = workspace();
    state.role = "viewer";
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByRole("checkbox", { name: "Listing agreement signed" })).toHaveAttribute("aria-disabled", "true");
    openInfo();
    expect(screen.getByLabelText("Street address")).toBeDisabled();
    expect(screen.getByRole("button", { name: "2. Prep" })).toBeDisabled();
    for (const name of ["Save details", "Add photos", "Approve and save", "Archive this property"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });
});
