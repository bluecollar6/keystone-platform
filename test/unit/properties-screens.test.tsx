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
  // What Next says the address's query is (it can differ from window.location while a link is being followed).
  search: "",
  assistant: undefined as unknown,
  social: undefined as unknown,
  photoOrder: undefined as unknown,
  calls: [] as { name: string; args: unknown }[],
  results: {} as Record<string, unknown>,
  // The Seller picker's first 500 by name, and the search through everyone behind "Not in the list?".
  pick: { contacts: [{ _id: "c1", primaryName: "Dana Seller" }], more: false } as unknown,
  found: [] as unknown[],
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }), useSearchParams: () => new URLSearchParams(state.search) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "someone-else" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => {
  const call = (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    const name = getFunctionName(ref);
    state.calls.push({ name, args });
    return state.results[name] ?? null;
  };
  return {
    useMutation: call,
    useAction: call,
    useConvexAuth: () => ({ isAuthenticated: true }),
    usePaginatedQuery: (_ref: unknown, args: { search?: string }) => ({
      results: args.search === "zelda" ? state.found : [],
      status: "Exhausted",
      loadMore: () => {},
    }),
  };
});
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: state.role };
    if (name === "properties:list") return state.list;
    if (name === "properties:get") return state.workspace;
    if (name === "properties:assistantStatus") return state.assistant;
    if (name === "propertySocial:forProperty") return state.social;
    if (name === "personalize:photoOrder") return state.photoOrder;
    if (name === "contacts:pickList") return state.pick;
    if (name === "propertyRemove:keeps") return { showings: 0, offers: 0, archived: false };
    return undefined;
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.list = undefined;
  state.workspace = undefined;
  state.assistant = undefined;
  state.social = undefined;
  state.photoOrder = undefined;
  state.role = "owner";
  state.search = "";
  state.calls = [];
  state.results = {};
  state.pick = { contacts: [{ _id: "c1", primaryName: "Dana Seller" }], more: false };
  state.found = [];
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

  it("A17: a Live house shows the offers still standing after its count of steps; nothing when there are none", () => {
    const row = (overrides: Record<string, unknown>) => ({
      _id: "p1", address: "12 Palm Way", stage: "live", photoCount: 0, coverUrl: null, progress: { done: 1, total: 4 },
      nextStep: { label: "Log a showing" }, openOffers: null, ...overrides,
    });
    state.list = [
      row({ openOffers: 3 }),
      row({ _id: "p2", address: "2 One St", openOffers: 1 }),
      row({ _id: "p3", address: "3 None St", openOffers: 0 }),
    ];
    render(<PropertiesList />);
    expect(screen.getByRole("link", { name: /12 Palm Way/ })).toHaveTextContent("Live · 1 of 4 done · 3 offers · Next: Log a showing");
    expect(screen.getByRole("link", { name: /2 One St/ })).toHaveTextContent("Live · 1 of 4 done · 1 offer · Next: Log a showing");
    expect(screen.getByRole("link", { name: /3 None St/ })).toHaveTextContent("Live · 1 of 4 done · Next: Log a showing");
  });

  it("A3: the paid reading sits right under the address box, in outline, so Add property is the one dark button", () => {
    state.list = [];
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    render(<PropertiesList />);
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    const paid = screen.getByRole("button", { name: "Fill in the form for about $0.03" });
    // Inside the form, in the row straight after the Street address box.
    const addressRow = screen.getByLabelText("Street address").closest(".sm\\:col-span-2");
    expect(addressRow?.nextElementSibling).toBe(paid.parentElement);
    expect(paid).not.toHaveClass("bg-primary");
    const dark = Array.from(document.querySelectorAll("button.bg-primary")).map((button) => button.textContent);
    expect(dark).toEqual(["Add property"]);
    // The paste section no longer has it.
    expect(screen.getAllByRole("button", { name: /Fill in the form/ })).toHaveLength(1);
  });

  it("A2: More facts on the add form has no grey text; its example is a line under it", () => {
    state.list = [];
    render(<PropertiesList />);
    fireEvent.click(screen.getByRole("button", { name: "Add property" }));
    const box = screen.getByLabelText("More facts, one per line");
    expect(box).not.toHaveAttribute("placeholder");
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "For example: Lot size: 0.23 acres, then HOA fee: $120 a month on the next line.",
    );
  });

  it("A6: arriving by a link with ?new=true opens the add form, though the address bar has not changed yet", () => {
    // As when following Today's link: Next already says ?new=true; the browser's address still shows the old page.
    state.list = [];
    state.search = "new=true";
    window.history.pushState({}, "", "/dashboard");
    render(<PropertiesList />);
    expect(screen.getByRole("form", { name: "Add a property" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "Add a property" })).not.toBeInTheDocument();
    cleanup();
    // A viewer, who may not add, gets the plain list.
    state.role = "viewer";
    render(<PropertiesList />);
    expect(screen.queryByRole("form", { name: "Add a property" })).not.toBeInTheDocument();
    window.history.pushState({}, "", "/");
  });

  it("A6: ?new=true leaves the address at once, so neither Back from the house just added nor a reload opens the form again", () => {
    state.list = [];
    state.search = "new=true";
    window.history.pushState({}, "", "/dashboard/properties?new=true#top");
    render(<PropertiesList />);
    expect(screen.getByRole("form", { name: "Add a property" })).toBeInTheDocument();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/dashboard/properties#top");
    window.history.pushState({}, "", "/");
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
    // Brought in from a listing, Add waits for this answer (add-property-already-listed.test.tsx); No keeps today's start.
    fireEvent.click(screen.getByLabelText("No, not yet"));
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
    // A Zillow link can be opened for the agent, so that is offered first; the by-hand steps are one click away.
    expect(screen.getByText(/The address is filled in from your Zillow link\. Is this your own listing\?/)).toBeInTheDocument();
    expect(screen.queryByText(/Three quick steps/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Or copy the page in yourself" }));
    expect(screen.getByText(/The address is filled in from your Zillow link\. Three quick steps/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the listing" })).toHaveAttribute("href", ZILLOW);
    expect(state.calls).toEqual([]);

    // Clicking before anything is copied from the page spends nothing and says what to do.
    const clipboard = { read: vi.fn(async () => { throw new Error("no"); }), readText: vi.fn(async () => ZILLOW) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
    // F-2: a priced button is never the page's dark one; Add property is.
    expect(screen.getByRole("button", { name: /Paste and fill in for about \$0\.03/ })).not.toHaveClass("bg-primary");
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
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id?show=photos"));
    expect(state.calls.map((call) => call.name)).toEqual([
      "properties:create", "properties:generatePhotoUploadUrl", "properties:generatePhotoUploadUrl", "properties:addPhotos",
    ]);
    // The agent's tick goes with the new property as a record, with the link the photos came from.
    expect(state.calls[0].args).toEqual({
      address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", photoRights: { source: ZILLOW },
    });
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
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id?show=photos"));
    expect(state.calls.map((call) => call.name)).toEqual([
      "properties:create", "properties:generatePhotoUploadUrl", "properties:generatePhotoUploadUrl", "properties:addPhotos",
    ]);
    vi.unstubAllGlobals();
  });

  it("brings a listing in from its link once the agent ticks that it is their own", async () => {
    const { toast } = await import("sonner");
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["listingLinkActions:read"] = {
      ok: true, wholeGallery: true,
      facts: { address: "3609 Valle Santa Cir", city: "Cape Coral", state: "FL", zip: "33909", listPrice: "389900", beds: "4", description: "A lakeview pool home." },
      photoUrls: ["https://photos.example.com/fp/a.jpg", "https://photos.example.com/fp/b.jpg"],
    };
    const photo = new Blob([new Uint8Array(20_000)], { type: "image/jpeg" });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => photo })));
    render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });

    // Nothing is opened until the box is ticked.
    const button = screen.getByRole("button", { name: "Bring in the details and photos" });
    expect(button).toBeDisabled();
    // The grey button says why.
    expect(button).toHaveAccessibleDescription("Tick the box first.");
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use its photos."));
    expect(screen.queryByText("Tick the box first.")).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(await screen.findByText("2 photos copied from the listing page")).toBeInTheDocument();
    expect(state.calls).toEqual([{ name: "listingLinkActions:read", args: { url: ZILLOW, ownListing: true } }]);
    expect(screen.getByLabelText("Asking price ($)")).toHaveValue("389900");
    expect(screen.getByLabelText("Beds")).toHaveValue("4");
    expect(screen.getByLabelText("Listing description")).toHaveValue("A lakeview pool home.");
    expect(screen.getByLabelText("This is my own listing and I have the right to use these photos.")).toBeChecked();
    expect(screen.queryByText(/Is this your own listing/)).not.toBeInTheDocument();
    // The agent already said the listing is theirs: the pasted-page tick box is not asked a second time.
    expect(screen.queryByText(/Also bring in/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("checkbox", { name: /right to use/ })).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith("The details are filled in and 2 photos brought in, free. Check each field.");
    vi.unstubAllGlobals();
  });

  it("shows the by-hand steps when the link could not be opened, and never opens a site it does not know", async () => {
    const { toast } = await import("sonner");
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["listingLinkActions:read"] = { ok: false, message: "Zillow would not let its page be opened just now." };
    render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });
    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use its photos."));
    fireEvent.click(screen.getByRole("button", { name: "Bring in the details and photos" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Zillow would not let its page be opened just now."));
    expect(screen.getByText(/Three quick steps/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the listing" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: "https://www.homes.com/property/abc/" } });
    expect(screen.queryByRole("button", { name: "Bring in the details and photos" })).not.toBeInTheDocument();
    expect(screen.getByText("Three quick steps bring this listing in.")).toBeInTheDocument();
  });

  it("reads a saved listing page: every photo of the home and the details, without the assistant", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.calls.length = 0;
    const home = {
      zpid: 1, price: 389900, bedrooms: 4, bathrooms: 3, livingArea: 2032, streetAddress: "3609 Valle Santa Cir",
      city: "Cape Coral", state: "FL", zipcode: "33909",
      originalPhotos: ["a", "b"].map((n) => ({ url: `https://photos.example.com/fp/${n}.jpg` })),
    };
    const page = `<html><body><img src="https://photos.example.com/fp/nearby-home.jpg">
      <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { property: home } })}</script></body></html>`;
    render(<PropertyAddForm onCancel={() => {}} />);
    const saved = new File([page], "3609 Valle Santa Cir.html", { type: "text/html" });
    // jsdom's File has no text(); the browser's does.
    Object.defineProperty(saved, "text", { value: async () => page });
    fireEvent.change(screen.getByLabelText("Or the saved listing page, a PDF or screenshots"), { target: { files: [saved] } });
    await waitFor(() => expect(screen.getByLabelText("Asking price ($)")).toHaveValue("389900"));
    expect(screen.getByLabelText("Street address")).toHaveValue("3609 Valle Santa Cir");
    expect(screen.getByLabelText("Beds")).toHaveValue("4");
    expect(screen.getByLabelText(/Also bring in all 2 photos of this home\. It is my own listing/)).toBeInTheDocument();
    expect(screen.queryByText(/some may be of other homes/)).not.toBeInTheDocument();
    expect(screen.getByText(/Not found in what you gave it: year built, description/)).toBeInTheDocument();
    // Nothing was sent to the assistant, so nothing was spent.
    expect(state.calls).toEqual([]);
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

  it("shows the copied photos small, and an unticked one is not uploaded", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 2, rejected: [] };
    const uploaded: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      uploaded.push(init?.body);
      return { ok: true, json: async () => ({ storageId: "s1" }) };
    }));
    // jsdom has no object addresses for files; the browser does.
    const made: string[] = [];
    const revoked: string[] = [];
    vi.stubGlobal("URL", Object.assign(class extends URL {}, {
      createObjectURL: (file: File) => { made.push(`blob:${file.name}`); return `blob:${file.name}`; },
      revokeObjectURL: (url: string) => { revoked.push(url); },
    }));
    const photos = ["a.jpg", "b.jpg", "c.jpg"].map((name) => new File([new Uint8Array(10)], name, { type: "image/jpeg" }));
    const { unmount } = render(<PropertyAddForm onCancel={() => {}} incoming={{ text: "t", photos, skipped: 0 }} />);

    expect(screen.getByText("3 photos copied from the listing page")).toBeInTheDocument();
    expect(screen.getByText("3 of 3 will be added.")).toBeInTheDocument();
    const grid = within(screen.getByRole("list", { name: "Copied photos" }));
    expect(grid.getAllByRole("checkbox").map((box) => (box as HTMLInputElement).checked)).toEqual([true, true, true]);
    expect(made).toEqual(["blob:a.jpg", "blob:b.jpg", "blob:c.jpg"]);

    fireEvent.click(grid.getByRole("checkbox", { name: "Photo 2, keep" }));
    expect(grid.getByRole("checkbox", { name: "Photo 2, keep" })).not.toBeChecked();
    expect(screen.getByText("2 of 3 will be added.")).toBeInTheDocument();
    // Not by colour alone: the words change too.
    expect(grid.getByText("Left out")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use these photos."));
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id?show=photos"));
    expect(state.calls.map((call) => call.name)).toEqual([
      "properties:create", "properties:generatePhotoUploadUrl", "properties:generatePhotoUploadUrl", "properties:addPhotos",
    ]);
    // No link came with this listing, so the record says it was a copied page.
    expect(state.calls[0].args).toEqual({ address: "9 Bay St", photoRights: { source: "pasted page" } });
    expect(uploaded).toEqual([photos[0], photos[2]]);

    unmount();
    expect(revoked.sort()).toEqual(["blob:a.jpg", "blob:b.jpg", "blob:c.jpg"]);
    vi.unstubAllGlobals();
  });

  it("credits a pasted page to the link pasted before it only when the page names that link's address", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 1, rejected: [] };
    const photo = new Blob([new Uint8Array(20_000)], { type: "image/jpeg" });
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.startsWith("https://photos.") ? { ok: true, blob: async () => photo } : { ok: true, json: async () => ({ storageId: "s1" }) },
    ));
    const html = '<img src="https://photos.example.com/1.jpg">';
    async function pasteAfterLink(pageText: string) {
      cleanup();
      state.calls = [];
      state.push.mockClear();
      render(<PropertyAddForm onCancel={() => {}} />);
      // Link A first: its address is read from it.
      fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });
      fireEvent.paste(screen.getByLabelText("Listing text"), {
        clipboardData: { files: [], getData: (type: string) => (type === "text/html" ? html : pageText) },
      });
      fireEvent.click(screen.getByLabelText(/Also bring in the 1 photo from this listing/));
      await screen.findByText("1 photo copied from the listing page");
      fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
      await waitFor(() => expect(state.push).toHaveBeenCalled());
      return (state.calls[0].args as { photoRights?: { source: string } }).photoRights;
    }
    // Another listing's page, pasted after link A, is not credited to link A.
    expect(await pasteAfterLink("12 Other Rd, Fort Myers, FL 33901. 3 beds, 2 baths.")).toEqual({ source: "pasted page" });
    // The page of link A's own home is.
    expect(await pasteAfterLink("3609 Valle Santa Cir, Cape Coral, FL 33909. 4 beds, 3 baths.")).toEqual({ source: ZILLOW });
    vi.unstubAllGlobals();
  });

  it("says plainly when not every ticked photo fits, counting the agent's own photos first", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 60, rejected: [] };
    const uploaded: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      uploaded.push(init?.body);
      return { ok: true, json: async () => ({ storageId: "s1" }) };
    }));
    const file = (name: string) => new File([new Uint8Array(10)], name, { type: "image/jpeg" });
    const copied = Array.from({ length: 55 }, (_, i) => file(`copied-${i + 1}.jpg`));
    const own = Array.from({ length: 10 }, (_, i) => file(`own-${i + 1}.jpg`));
    render(<PropertyAddForm onCancel={() => {}} incoming={{ text: "t", photos: copied, skipped: 0 }} />);
    expect(screen.getByText("55 of 55 will be added.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Listing photos (optional)"), { target: { files: own } });
    expect(screen.getByText(
      "55 of 55 ticked, but only 50 will be added: a property holds 60 photos and your 10 own photos come first.",
    )).toBeInTheDocument();

    // Unticking five makes room for the rest.
    for (const n of [2, 4, 6, 8, 10]) fireEvent.click(screen.getByRole("checkbox", { name: `Photo ${n}, keep` }));
    expect(screen.getByText("50 of 55 will be added.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Photo 2, keep" }));
    expect(screen.getByText(/51 of 55 ticked, but only 50 will be added/)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use these photos."));
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalled());
    // Own photos first, then the ticked copied ones that fit: exactly 60, the last ticked one left off.
    expect(uploaded).toHaveLength(60);
    expect(uploaded.slice(0, 10)).toEqual(own);
    expect(uploaded).not.toContain(copied[54]);
    vi.unstubAllGlobals();
  });

  it("says when the house is already in Properties, links to it, and still lets the agent add it", async () => {
    const { PropertyAddForm, sameHouse } = await import("@/components/dashboard/property-add-form");
    state.list = [{ _id: "p9", address: "3609 Valle Santa Circle", zip: "33909-1234", stage: "live" }];
    state.results["properties:create"] = "new-id";
    render(<PropertyAddForm onCancel={() => {}} />);
    expect(screen.queryByText(/already in your properties/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "3609 valle santa cir." } });
    fireEvent.change(screen.getByLabelText("ZIP"), { target: { value: "33909" } });
    expect(screen.getByText(/3609 Valle Santa Circle is already in your properties/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open it" })).toHaveAttribute("href", "/dashboard/properties/p9");
    expect(screen.getByRole("status")).toHaveTextContent(/already in your properties/);
    // A relisting may still be added.
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id"));

    const homes = [{ _id: "p9", address: "3609 Valle Santa Circle", zip: "33909" }];
    expect(sameHouse({ address: "3609 Valle Santa Cir", zip: "" }, homes)?._id).toBe("p9");
    expect(sameHouse({ address: "3609 Valle Santa Cir", zip: "33990" }, homes)).toBeUndefined();
    expect(sameHouse({ address: "3611 Valle Santa Cir", zip: "33909" }, homes)).toBeUndefined();
    expect(sameHouse({ address: "", zip: "33909" }, homes)).toBeUndefined();
    expect(sameHouse({ address: "3609 Valle Santa Cir", zip: "33909" }, undefined)).toBeUndefined();
  });

  it("also says so at the top, under the link, as soon as the link gives the address", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    state.list = [{ _id: "p9", address: "3609 Valle Santa Cir", zip: "33909", stage: "live" }];
    render(<PropertyAddForm onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Listing text"), { target: { value: ZILLOW } });
    const notes = screen.getAllByText(/3609 Valle Santa Cir is already in your properties/);
    expect(notes).toHaveLength(2);
    // The first sits right under the bring-in block, before the listing text box; it alone is read out.
    expect(notes[0].compareDocumentPosition(screen.getByLabelText("Listing text")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("status").filter((el) => /already in your properties/.test(el.textContent ?? ""))).toHaveLength(1);
    // Bringing it in again is still allowed.
    expect(screen.getByRole("button", { name: "Bring in the details and photos" })).toBeInTheDocument();
  });

  it("never warns about the house it is adding while that house's photos upload", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.list = [];
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 2, rejected: [] };
    let release = () => {};
    let uploads = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      uploads += 1;
      // The new row is in the live list from the moment it is created.
      state.list = [{ _id: "new-id", address: "9 Bay St", zip: "33901", stage: "prospect" }];
      if (uploads === 2) await new Promise<void>((resolve) => { release = resolve; });
      return { ok: true, json: async () => ({ storageId: `s${uploads}` }) };
    }));
    const photos = ["a.jpg", "b.jpg"].map((name) => new File([new Uint8Array(10)], name, { type: "image/jpeg" }));
    render(<PropertyAddForm onCancel={() => {}} incoming={{ text: "t", photos, skipped: 0 }} />);
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.change(screen.getByLabelText("ZIP"), { target: { value: "33901" } });
    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use these photos."));
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    expect(await screen.findByText("Uploading 2 of 2…")).toBeInTheDocument();
    expect(screen.queryByText(/already in your properties/)).not.toBeInTheDocument();
    release();
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id?show=photos"));
    expect(screen.queryByText(/already in your properties/)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("leads with the listing's link in the introduction", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.assistant = { configured: true, importEstimateUsd: 0.03 };
    render(<PropertyAddForm onCancel={() => {}} />);
    const intro = screen.getByRole("heading", { name: /Already listed somewhere/ }).nextElementSibling;
    expect(intro?.textContent).toMatch(/^Paste the listing’s link in the box below\. For your own listing on Zillow, the link alone/);
  });

  it("asks the agent to keep the page open while the photos upload, and guards the tab until they are in", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    state.results["properties:addPhotos"] = { added: 2, rejected: [] };
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      n += 1;
      if (n === 1) await held;
      return { ok: true, json: async () => ({ storageId: `s${n}` }) };
    }));
    const added = vi.spyOn(window, "addEventListener");
    const removed = vi.spyOn(window, "removeEventListener");
    const photos = ["a.jpg", "b.jpg"].map((name) => new File([new Uint8Array(10)], name, { type: "image/jpeg" }));
    render(<PropertyAddForm onCancel={() => {}} incoming={{ text: "t", photos, skipped: 0 }} />);
    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use these photos."));
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));

    expect(await screen.findByText("Keep this page open until your 2 photos finish uploading.")).toHaveAttribute("role", "status");
    const warn = added.mock.calls.find(([type]) => type === "beforeunload")?.[1];
    expect(warn).toBeTypeOf("function");
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    release();
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard/properties/new-id?show=photos"));
    expect(removed.mock.calls.some(([type, listener]) => type === "beforeunload" && listener === warn)).toBe(true);
    expect(screen.queryByText(/Keep this page open/)).not.toBeInTheDocument();
    added.mockRestore();
    removed.mockRestore();
    vi.unstubAllGlobals();
  });

  it("says plainly when the house was added but its photos did not go in, with the way to them", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.results["properties:create"] = "new-id";
    state.results["properties:generatePhotoUploadUrl"] = "https://upload.test/u";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    const photos = ["a.jpg", "b.jpg"].map((name) => new File([new Uint8Array(10)], name, { type: "image/jpeg" }));
    render(<PropertyAddForm onCancel={() => {}} incoming={{ text: "t", photos, skipped: 0 }} />);
    fireEvent.click(screen.getByLabelText("This is my own listing and I have the right to use these photos."));
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The house was added, but without its photos: 0 of 2 went in. Open its photos and add them there.");
    expect(screen.getByRole("link", { name: "Open its photos" })).toHaveAttribute("href", "/dashboard/properties/new-id?show=photos");
    expect(state.push).not.toHaveBeenCalled();
    // A second press would only make a second copy.
    expect(screen.queryByRole("button", { name: "Add property" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    expect(screen.queryByText(/Keep this page open/)).not.toBeInTheDocument();
    // The upload is over, so leaving is no longer held up.
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
    expect(state.calls.some((call) => call.name === "properties:addPhotos")).toBe(false);
    vi.unstubAllGlobals();
  });

  it("needs no tick and keeps no record when every copied photo is unticked", async () => {
    const { PropertyAddForm } = await import("@/components/dashboard/property-add-form");
    state.results["properties:create"] = "new-id";
    render(
      <PropertyAddForm
        onCancel={() => {}}
        incoming={{ text: "t", photos: [new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" })], skipped: 0 }}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Photo 1, keep" }));
    expect(screen.getByText("0 of 1 will be added.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "9 Bay St" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a property" }));
    await waitFor(() => expect(state.push).toHaveBeenCalled());
    expect(state.calls).toEqual([{ name: "properties:create", args: { address: "9 Bay St" } }]);
  });

  it("keeps closed sales on their own list, and deletes a property only after asking", async () => {
    const { toast } = await import("sonner");
    const row = (over: Record<string, unknown>) => ({
      _id: "p1", address: "12 Palm Way", city: "Cape Coral", stage: "prep", photoCount: 0, coverUrl: null,
      progress: { done: 0, total: 3 }, nextStep: null, ...over,
    });
    state.list = [row({}), row({ _id: "p2", address: "9 Sold St", stage: "closed" })];
    state.results["propertyRemove:remove"] = { ok: true };
    render(<PropertiesList />);
    const which = within(screen.getByRole("group", { name: "Which properties to show" }));
    expect(which.getByRole("button", { name: "Active (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("12 Palm Way")).toBeInTheDocument();
    expect(screen.queryByText("9 Sold St")).not.toBeInTheDocument();
    fireEvent.click(which.getByRole("button", { name: "Closed (1)" }));
    expect(screen.getByText("9 Sold St")).toBeInTheDocument();
    expect(screen.queryByText("12 Palm Way")).not.toBeInTheDocument();

    // The bin asks first, says what goes with the property, and "Keep it" changes nothing.
    fireEvent.click(screen.getByRole("button", { name: "Delete 9 Sold St" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(/photos, description, social posts, flyer and promo video are deleted/)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Keep it" }));
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Delete 9 Sold St" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "propertyRemove:remove", args: { id: "p2" } }]));
    expect(toast.success).toHaveBeenCalledWith("9 Sold St was deleted.");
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
const STAGE_NUMBER: Record<string, string> = { prep: "2. Prep", marketing: "3. Marketing", live: "4. Live", under_contract: "5. Under contract", closed: "6. Closed" };
// `show` opens a tool the way the Content page does, which is how the posts of a later stage are reached.
function look(stage: string, show?: string) {
  const current = state.workspace as { property: Record<string, unknown> };
  state.workspace = { ...current, property: { ...current.property, stage } };
  cleanup();
  render(<PropertyWorkspace id={"p1" as Id<"properties">} show={show} />);
  expect(screen.getByRole("button", { name: STAGE_NUMBER[stage] })).toHaveAttribute("aria-current", "step");
}
/** A stage with several tools shows one at a time; this presses a tool's button in the row. */
const tool = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Tools for this stage" })).getByRole("button", { name }));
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
    const buttons = () => within(screen.getByRole("group", { name: "Tools for this stage" })).getAllByRole("button").map((button) => button.textContent);
    expect(regions()).toEqual([]);
    expect(screen.queryByRole("group", { name: "Tools for this stage" })).toBeNull();
    // A stage with several tools has a row of buttons, and one tool is on screen at a time.
    look("prep");
    expect(buttons()).toEqual(["Photos", "Description"]);
    expect(regions()).toEqual(["Photos"]);
    tool("Description");
    expect(regions()).toEqual(["Listing description"]);
    look("marketing");
    expect(buttons()).toEqual(["Promo video", "Social posts", "Flyer"]);
    expect(regions()).toEqual(["Promo video"]);
    tool("Social posts");
    expect(regions()).toEqual(["Social posts"]);
    tool("Flyer");
    expect(regions()).toEqual(["Flyer"]);
    expect(screen.getByRole("button", { name: "Flyer" })).toHaveAttribute("aria-pressed", "true");
    // After Marketing the page is the checklist alone: no posts, video or flyer.
    for (const stage of ["live", "under_contract", "closed"]) {
      look(stage);
      expect(screen.queryByRole("group", { name: "Tools for this stage" }) && buttons()).toEqual(stage === "live" ? ["Showings", "Net sheet", "Offers", "Open house"] : null);
      expect(regions()).toEqual([]);
    }
    // The posts written for those stages are opened from the Content page.
    look("live", "social");
    expect(regions()).toEqual(["Social posts"]);
    fireEvent.click(screen.getByRole("button", { name: "6. Closed" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Move to Closed" }));
    await waitFor(() => expect(state.calls).toEqual([{ name: "properties:setStage", args: { id: "p1", stage: "closed" } }]));
  });

  it("opens the tool the Content page asked for, even one from another stage", () => {
    const base = workspace() as unknown as { property: Record<string, unknown> };
    state.workspace = { ...base, property: { ...base.property, stage: "marketing" } };
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="flyer" />);
    expect(screen.getByRole("button", { name: "Flyer" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Flyer" })).toBeInTheDocument();
    // Live has no flyer of its own, so it is added to the row for this visit.
    cleanup();
    state.workspace = { ...base, property: { ...base.property, stage: "live" } };
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="flyer" />);
    expect(screen.getByRole("region", { name: "Flyer" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Social posts" })).toBeNull();
    // A name that is not a tool is ignored.
    cleanup();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="nonsense" />);
    expect(screen.queryByRole("region", { name: "Social posts" })).toBeNull();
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

  it("A2: More facts has no grey text; its example and what it is for are a line under it", () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    const box = within(screen.getByRole("region", { name: "Property info" })).getByLabelText("More facts, one per line");
    expect(box).not.toHaveAttribute("placeholder");
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "For example: Lot size: 0.23 acres, then HOA fee: $120 a month on the next line. The assistant uses these when it drafts the description.",
    );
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

  it("offers a search for a seller past the first 500 contacts only, and saves the one chosen", async () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    let details = within(screen.getByRole("region", { name: "Property info" }));
    expect(details.queryByRole("button", { name: "Not in the list? Search all your contacts" })).not.toBeInTheDocument();
    cleanup();

    state.pick = { contacts: [{ _id: "c1", primaryName: "Dana Seller" }], more: true };
    state.found = [{ _id: "zelda", _creationTime: 1, primaryName: "Zelda Young", primaryEmail: "zelda@example.com" }];
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    details = within(screen.getByRole("region", { name: "Property info" }));
    fireEvent.click(details.getByRole("button", { name: "Not in the list? Search all your contacts" }));
    fireEvent.change(details.getByLabelText("Search for the seller"), { target: { value: "zelda" } });
    fireEvent.click(details.getByRole("button", { name: "Zelda Young · zelda@example.com" }));
    expect(details.getByLabelText("Seller")).toHaveValue("zelda");
    expect(details.getByLabelText("Seller")).toHaveFocus();
    expect(details.getByRole("option", { name: "Zelda Young" })).toBeInTheDocument();
    expect(details.queryByLabelText("Search for the seller")).not.toBeInTheDocument();
    fireEvent.click(details.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(state.calls).toHaveLength(1));
    expect(state.calls[0]).toMatchObject({ name: "properties:update", args: { sellerContactId: "zelda" } });
  });

  it("shows, under Property info, who confirmed the listing's photos are theirs, only when someone did", () => {
    const at = new Date(2026, 11, 7, 12).getTime();
    const confirmed = (photoRights: Record<string, unknown> | null) => ({ ...workspace(), photoRights });
    state.workspace = confirmed({ at, source: "https://www.zillow.com/homedetails/1_zpid/", byYou: true, by: "You" });
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.queryByText(/confirmed on/)).not.toBeInTheDocument();
    openInfo();
    expect(within(screen.getByRole("region", { name: "Property info" })).getByText(
      "You confirmed on Dec 7, 2026 that this is your listing and you may use its photos (from zillow.com).",
    )).toBeInTheDocument();

    // A teammate looking at the same property is not told they confirmed it.
    cleanup();
    state.workspace = confirmed({ at, source: "saved page", byYou: false, by: "Sam Carter" });
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    expect(screen.getByText(
      "Sam Carter confirmed on Dec 7, 2026 that this is their listing and they may use its photos (from a saved page).",
    )).toBeInTheDocument();
    expect(screen.queryByText(/You confirmed/)).not.toBeInTheDocument();

    cleanup();
    state.workspace = confirmed(null);
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    openInfo();
    expect(screen.queryByText(/confirmed on/)).not.toBeInTheDocument();
  });

  it("opens on the photos when the add form sends the agent here with them, without moving the stage", () => {
    state.workspace = workspace();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
    expect(screen.getByRole("button", { name: "1. Win the listing" })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("region", { name: "Photos" })).toBeInTheDocument();
    expect(state.calls).toEqual([]);
  });

  it("starts at the tool a link asked for, once, and stays put without one", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    state.workspace = workspace();
    const { rerender } = render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
    expect(scrolled.mock.contexts[0]).toBe(document.getElementById("tools"));
    expect(screen.getByRole("region", { name: "Photos" })).toBeInTheDocument();
    rerender(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
    expect(scrolled).toHaveBeenCalledTimes(1);
    cleanup();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(scrolled).toHaveBeenCalledTimes(1);
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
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
    tool("Description");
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
    // E-i: the paid button is in outline, not the dark one.
    expect(screen.getByRole("button", { name: "Read 1 photo for about $0.04" })).not.toHaveClass("bg-primary");
    fireEvent.click(screen.getByRole("button", { name: "Read 1 photo for about $0.04" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("1 photo read for $0.03."));
    expect(state.calls).toEqual([{ name: "propertyAssistantActions:readPhoto", args: { photoId: "ph2" } }]);
  });

  describe("walkthrough order", () => {
    const STANDARD = ["front", "entry", "living", "kitchen", "dining", "primary", "bedrooms", "extras", "outside", "air"];
    const read = (roomType: string, isExterior = false) => ({ ...READING, roomType, isExterior });
    /** Photos in the order given: a room name, or null for one not read yet. */
    function withRooms(rooms: ([string, boolean] | null)[], video?: unknown) {
      const base = withPhotos();
      return {
        ...base,
        property: { ...base.property, photoCount: rooms.length, video },
        photos: rooms.map((room, index) => ({
          _id: `ph${index + 1}`, position: index, url: `https://files.test/${index + 1}.jpg`,
          ...(room ? { reading: read(room[0], room[1]) } : {}),
        })),
      };
    }
    const press = () => fireEvent.click(screen.getByRole("button", { name: "Put in walkthrough order" }));
    const show = () => render(<PropertyWorkspace id={"p1" as Id<"properties">} />);

    it("says reading comes first when nothing is read, with no button and nothing called", () => {
      state.photoOrder = { order: STANDARD, own: false };
      state.workspace = withRooms([null, null]);
      show();
      expect(screen.getByText(/Walkthrough order comes after the photos are read: then one free click/)).toBeInTheDocument();
      expect(screen.getByText("Until then you can move photos yourself: drag one, or use the arrows under it.")).toBeInTheDocument();
      // The arrows it names are there, under each photo.
      expect(screen.getByRole("button", { name: "Move photo 1 later" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Put in walkthrough order" })).not.toBeInTheDocument();
      expect(state.calls).toEqual([]);
    });

    it("orders at once when the cover stays, tells what happened, and puts the previous order back", async () => {
      const { toast } = await import("sonner");
      state.photoOrder = { order: STANDARD, own: false };
      state.workspace = withRooms([["front exterior", true], ["pool", true], ["kitchen", false], null]);
      state.results["propertyPhotoOrder:putInWalkthroughOrder"] = {
        ok: true, changed: true, before: ["ph1", "ph2", "ph3", "ph4"], coverChanged: false, cover: "ph1", unread: 1,
      };
      state.results["propertyPhotoOrder:putBack"] = { ok: true };
      show();
      expect(screen.getByText(/1 photo is not read yet, so it goes last, where it is now\./)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Set your own usual order" })).toHaveAttribute("href", "/dashboard/personalize?show=photo-order");
      press();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(await screen.findByText(/Your photos are in walkthrough order\. The cover is the same\. The 1 not read yet is at the end\./)).toBeInTheDocument();
      // The cover stays, so the server is told to keep it.
      expect(state.calls).toEqual([{ name: "propertyPhotoOrder:putInWalkthroughOrder", args: { propertyId: "p1", keepCover: true } }]);
      fireEvent.click(screen.getByRole("button", { name: "Put back the previous order" }));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("The previous order is back."));
      expect(state.calls[1]).toEqual({ name: "propertyPhotoOrder:putBack", args: { propertyId: "p1", orderedIds: ["ph1", "ph2", "ph3", "ph4"] } });
    });

    it("asks with both covers when the cover would change, and does what the agent picks", async () => {
      state.photoOrder = { order: STANDARD, own: false };
      state.workspace = withRooms([["pool", true], ["front exterior", true]]);
      state.results["propertyPhotoOrder:putInWalkthroughOrder"] = { ok: true, changed: true, before: ["ph1", "ph2"], coverChanged: false, cover: "ph1", unread: 0 };
      show();
      press();
      let dialog = within(await screen.findByRole("alertdialog"));
      expect(dialog.getByRole("img", { name: "Cover now · Pool" })).toBeInTheDocument();
      expect(dialog.getByRole("img", { name: "Cover after · Front exterior" })).toBeInTheDocument();
      fireEvent.click(dialog.getByRole("button", { name: "Leave the photos as they are" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(state.calls).toEqual([]);

      press();
      dialog = within(await screen.findByRole("alertdialog"));
      fireEvent.click(dialog.getByRole("button", { name: "Change the cover too" }));
      await waitFor(() => expect(state.calls).toHaveLength(1));
      press();
      dialog = within(await screen.findByRole("alertdialog"));
      fireEvent.click(dialog.getByRole("button", { name: "Keep my cover first" }));
      await waitFor(() => expect(state.calls).toHaveLength(2));
      expect(state.calls.map((call) => call.args)).toEqual([{ propertyId: "p1", keepCover: false }, { propertyId: "p1", keepCover: true }]);
    });

    it("says so when the photos are already in order, calling nothing", () => {
      state.photoOrder = { order: STANDARD, own: false };
      state.workspace = withRooms([["front exterior", true], ["kitchen", false]]);
      show();
      press();
      expect(screen.getByText("Your photos are already in walkthrough order. Nothing was changed.")).toBeInTheDocument();
      expect(state.calls).toEqual([]);
    });

    it("shows why instead of the button while a promo video's photos are being sent, and leaves the arrows", () => {
      state.photoOrder = { order: STANDARD, own: false };
      state.workspace = withRooms([["pool", true], ["front exterior", true]], { state: "sending", photosSent: 1, photosTotal: 2 });
      show();
      expect(screen.getByText(/being sent to the video maker in the order they are in, so walkthrough order has to wait until they have all gone\. Please do not move or remove photos until then\./)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Put in walkthrough order" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Move photo 1 later" })).toBeInTheDocument();
    });

    it("is not offered to someone who may only look", () => {
      state.role = "assistant";
      state.photoOrder = { order: STANDARD, own: false };
      state.workspace = withRooms([["pool", true], ["front exterior", true]]);
      show();
      expect(screen.queryByRole("button", { name: "Put in walkthrough order" })).not.toBeInTheDocument();
    });

    it("names the agent's own usual order and links to change it", () => {
      state.photoOrder = { order: ["kitchen", ...STANDARD.filter((group) => group !== "kitchen")], own: true };
      state.workspace = withRooms([["pool", true], ["front exterior", true]]);
      show();
      expect(screen.getByText(/In your usual order from Personalize, starting with the kitchen\./)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Change your usual order" })).toBeInTheDocument();
    });
  });

  describe("replacing all the photos", () => {
    const image = (name: string) => new File([new Uint8Array(10)], name, { type: "image/jpeg" });
    function stubUploads(failOn?: number) {
      let n = 0;
      vi.stubGlobal("fetch", vi.fn(async () => {
        n += 1;
        return n === failOn ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => ({ storageId: `new${n}` }) };
      }));
    }
    const choose = (files: File[]) => fireEvent.change(screen.getByLabelText("Choose the new photos"), { target: { files } });

    it("shows the new photos and what goes and stays, then swaps them in one step", async () => {
      const { toast } = await import("sonner");
      state.workspace = withPhotos();
      state.results["propertyPhotoReplace:generateUploadUrl"] = { ok: true, url: "https://upload.test/u" };
      state.results["propertyPhotoReplace:replaceAll"] = { ok: true, removed: 2, added: 2 };
      stubUploads();
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      choose([image("a.jpg"), image("b.jpg"), new File(["x"], "notes.pdf", { type: "application/pdf" })]);
      expect(await screen.findByText("Replace all 2 photos with these 2?")).toBeInTheDocument();
      expect(screen.getByText("notes.pdf is not a photo and is left out.")).toBeInTheDocument();
      expect(screen.getByText(/and what the assistant wrote about the 1 it read/)).toBeInTheDocument();
      expect(screen.getByText("This stays as it is")).toBeInTheDocument();
      expect(within(screen.getByRole("list", { name: "New photos" })).getAllByRole("checkbox")).toHaveLength(2);
      expect(state.calls).toEqual([]);

      fireEvent.click(screen.getByRole("button", { name: "Use these instead" }));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("2 new photos are in. The 2 old ones were removed."));
      const replace = state.calls.find((call) => call.name === "propertyPhotoReplace:replaceAll");
      expect(replace?.args).toEqual({
        propertyId: "p1", oldPhotoIds: ["ph1", "ph2"], storageIds: ["new1", "new2"], smallStorageIds: [null, null],
      });
      vi.unstubAllGlobals();
    });

    it("changes nothing when a new photo does not upload, and keeps the choice for another try", async () => {
      state.workspace = withPhotos();
      state.results["propertyPhotoReplace:generateUploadUrl"] = { ok: true, url: "https://upload.test/u" };
      stubUploads(2);
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      choose([image("a.jpg"), image("b.jpg")]);
      fireEvent.click(await screen.findByRole("button", { name: "Use these instead" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("b.jpg did not upload, so nothing was changed.");
      expect(state.calls.find((call) => call.name === "propertyPhotoReplace:discardUploads")?.args).toEqual({
        propertyId: "p1", storageIds: ["new1"],
      });
      expect(state.calls.some((call) => call.name === "propertyPhotoReplace:replaceAll")).toBe(false);
      expect(screen.getByRole("button", { name: "Use these instead" })).toBeEnabled();
      vi.unstubAllGlobals();
    });

    it("is not offered once the property has a promo video, and says truthfully why for its state", () => {
      const base = withPhotos();
      for (const [videoState, sentence] of [
        ["ready", "This property's promo video was made from these photos, so they cannot all be replaced at once."],
        ["making", "A promo video is being made from these photos, so they cannot all be replaced."],
        ["sending", "A promo video is being made from these photos, so they cannot all be replaced."],
        ["planned", "A promo video has been planned from these photos, so they cannot all be replaced at once."],
        ["planning", "A promo video has been planned from these photos, so they cannot all be replaced at once."],
        ["stopped", "A promo video was started from these photos, so they cannot all be replaced at once."],
      ]) {
        cleanup();
        state.workspace = { ...base, property: { ...base.property, video: { state: videoState } } };
        render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
        expect(screen.queryByRole("button", { name: "Replace all photos" })).not.toBeInTheDocument();
        const said = screen.getByText(sentence);
        // The upload hint still sits right after "Add photos"; the sentence comes after it.
        const hint = screen.getByText("JPG or PNG, up to 25 MB each.");
        expect(screen.getByRole("button", { name: "Add photos" }).nextElementSibling).toBe(hint);
        expect(hint.nextElementSibling).toBe(said);
      }
    });

    it("refuses, and removes nothing, when a teammate adds a photo during the upload", async () => {
      const { toast } = await import("sonner");
      const base = withPhotos();
      state.workspace = base;
      state.results["propertyPhotoReplace:generateUploadUrl"] = { ok: true, url: "https://upload.test/u" };
      const refusal = "The photos on this property changed while the new ones were uploading. Nothing was changed. Look at them again and try once more.";
      state.results["propertyPhotoReplace:replaceAll"] = { ok: false, message: refusal };
      let n = 0;
      vi.stubGlobal("fetch", vi.fn(async () => {
        n += 1;
        // A teammate's photo arrives while these upload; the page shows it straight away.
        state.workspace = { ...base, photos: [...base.photos, { _id: "ph3", position: 2, url: "https://files.test/3.jpg" }] };
        return { ok: true, json: async () => ({ storageId: `new${n}` }) };
      }));
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      choose([image("a.jpg"), image("b.jpg")]);
      fireEvent.click(await screen.findByRole("button", { name: "Use these instead" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(refusal);
      // Exactly the photos the agent was looking at when they pressed, not the ones that arrived after.
      expect(state.calls.find((call) => call.name === "propertyPhotoReplace:replaceAll")?.args).toMatchObject({
        oldPhotoIds: ["ph1", "ph2"],
      });
      expect(toast.success).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    });

    it("holds the ticks as they were while the new photos upload", async () => {
      state.workspace = withPhotos();
      state.results["propertyPhotoReplace:generateUploadUrl"] = { ok: true, url: "https://upload.test/u" };
      state.results["propertyPhotoReplace:replaceAll"] = { ok: true, removed: 2, added: 2 };
      let release = () => {};
      const held = new Promise<void>((resolve) => { release = resolve; });
      let n = 0;
      vi.stubGlobal("fetch", vi.fn(async () => {
        n += 1;
        if (n === 1) await held;
        return { ok: true, json: async () => ({ storageId: `new${n}` }) };
      }));
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      choose([image("a.jpg"), image("b.jpg")]);
      fireEvent.click(await screen.findByRole("button", { name: "Use these instead" }));
      const box = await screen.findByRole("checkbox", { name: "Photo 2, keep" });
      await waitFor(() => expect(box).toBeDisabled());
      fireEvent.click(box);
      expect(box).toBeChecked();
      expect(screen.getByText("Replace all 2 photos with these 2?")).toBeInTheDocument();
      release();
      // Both go in, as ticked when the button was pressed.
      await waitFor(() => expect(state.calls.find((call) => call.name === "propertyPhotoReplace:replaceAll")?.args).toMatchObject({
        storageIds: ["new1", "new2"],
      }));
      vi.unstubAllGlobals();
    });

    it("says how many of the new photos the assistant limit can still read", async () => {
      state.workspace = withPhotos({ spentUsd: 4.9 });
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      choose(["a", "b", "c", "d", "e"].map((n) => image(`${n}.jpg`)));
      expect(await screen.findByText(/Reading them is a separate step, about \$0\.20\./)).toBeInTheDocument();
      expect(screen.getByText(/enough to read about 2 of them/)).toBeInTheDocument();
    });

    it("names only what this property has under what stays", async () => {
      const stays = async () => {
        choose([image("a.jpg")]);
        const heading = await screen.findByText("This stays as it is");
        return heading.parentElement?.querySelector("li")?.textContent;
      };
      // A bare property: nothing written, no posts, no flyer.
      state.workspace = withPhotos();
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      expect(await stays()).toBe("The facts.");

      // Only a draft of the description.
      cleanup();
      const base = withPhotos();
      state.workspace = { ...base, property: { ...base.property, descriptionDraft: { headline: "h", description: "d", sellingPoints: [], generatedAt: 1, model: "m" } } };
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      expect(await stays()).toBe("The facts and the description draft.");

      // Everything: an approved description, posts and a saved flyer.
      cleanup();
      state.workspace = { ...base, property: { ...base.property, description: "A pool home.", flyer: { headline: "Lakeview", updatedAt: 5 } } };
      state.social = { choices: { tone: "plain", length: "medium", showPrice: true, emoji: false }, reviseEstimateUsd: 0.02, posts: [{ occasion: "just_listed", platform: "facebook", text: "x" }] };
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      expect(await stays()).toBe("The facts, the approved description, the social posts, and the flyer's words and design.");
    });

    it("keeps its title as it was while it closes, and starts afresh next time", async () => {
      state.workspace = withPhotos();
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      choose([image("a.jpg"), image("b.jpg")]);
      expect(await screen.findByText("Replace all 2 photos with these 2?")).toBeInTheDocument();
      const original = "Replace all 2 photos with these 2?";
      const titles = new Set<string>();
      // Every title the page shows while the box closes, read from the changes themselves (removed parts included).
      const titlesIn = (node: Node | null) => {
        const el = node instanceof Element ? node : node?.parentElement;
        if (!el) return;
        for (const h of [el, ...Array.from(el.querySelectorAll("h2"))]) {
          if (h.tagName === "H2" && /^Replace all \d+ photos? with/.test(h.textContent ?? "")) titles.add(h.textContent ?? "");
        }
      };
      const watch = new MutationObserver((records) => {
        for (const record of records) {
          titlesIn(record.target);
          record.removedNodes.forEach(titlesIn);
        }
      });
      watch.observe(document.body, { subtree: true, childList: true, characterData: true });
      fireEvent.click(screen.getByRole("button", { name: "Keep the current photos" }));
      await waitFor(() => expect(screen.queryByText(/^Replace all \d+ photos? with/)).not.toBeInTheDocument());
      watch.disconnect();
      // Never a different title (such as "with these 0") on the way out.
      expect([...titles].filter((title) => title !== original)).toEqual([]);
      choose([image("c.jpg")]);
      expect(await screen.findByText("Replace all 2 photos with this 1?")).toBeInTheDocument();
      expect(within(screen.getByRole("list", { name: "New photos" })).getAllByRole("checkbox")).toHaveLength(1);
    });

    it("is not offered to someone who may only look", () => {
      state.workspace = withPhotos();
      state.role = "viewer";
      render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
      expect(screen.queryByRole("button", { name: "Replace all photos" })).not.toBeInTheDocument();
    });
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

  it("E-e: the price list's link (?show=social&for=price_change) starts the picture maker on Price change, with the price in it", () => {
    const base = workspace() as unknown as { property: Record<string, unknown>; assistant: Record<string, unknown> };
    state.workspace = {
      ...base,
      property: { ...base.property, stage: "live", description: "A canal-front home." },
      assistant: { ...base.assistant, configured: true, socialEstimateUsd: 0.04 },
    };
    state.social = { choices: { tone: "plain", length: "medium", showPrice: true, emoji: false }, reviseEstimateUsd: 0.02, posts: [] };
    // Arriving by the link's address.
    render(<PropertyWorkspace id={"p1" as never} show="social" forPriceChange />);
    const social = within(screen.getByRole("region", { name: "Social posts" }));
    expect(social.getByLabelText("What is the post about?")).toHaveValue("price_change");
    expect(social.getByRole("button", { name: "Close the picture maker" })).toHaveAttribute("aria-expanded", "true");
    expect(social.getByLabelText("What is the picture about?")).toHaveValue("price_change");
    expect(social.getByLabelText("The new price")).toHaveValue("Now $400,000");
    cleanup();

    // Without it, Social posts opens as before: the picture maker shut.
    const { rerender } = render(<PropertyWorkspace id={"p1" as never} show="social" />);
    expect(screen.queryByLabelText("What is the picture about?")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Social posts" })).getByLabelText("What is the post about?")).toHaveValue("open_house");
    // Following the link in the app, already on the page: the page gets the new address and starts it the same way.
    rerender(<PropertyWorkspace id={"p1" as never} show="social" forPriceChange />);
    expect(screen.getByLabelText("What is the picture about?")).toHaveValue("price_change");
    expect(screen.getByLabelText("The new price")).toHaveValue("Now $400,000");
  });

  it("E-e: changing the occasion in Social never restarts an open picture maker, which starts as before; the price link restarts it", () => {
    const base = workspace() as unknown as { property: Record<string, unknown>; assistant: Record<string, unknown> };
    state.workspace = {
      ...base,
      property: { ...base.property, stage: "live", description: "A canal-front home.", socialPosts: { occasion: "price_change", note: "Now only $389,000" } },
      photos: [
        { _id: "ph1", position: 0, url: "https://files.test/1.jpg" },
        { _id: "ph2", position: 1, url: "https://files.test/2.jpg" },
      ],
      assistant: { ...base.assistant, configured: true, socialEstimateUsd: 0.04 },
    };
    state.social = { choices: { tone: "plain", length: "medium", showPrice: true, emoji: false }, reviseEstimateUsd: 0.02, posts: [] };
    const { rerender } = render(<PropertyWorkspace id={"p1" as never} show="social" />);
    const social = () => within(screen.getByRole("region", { name: "Social posts" }));
    // As before: Social is on Open house, and the maker starts on the occasion of the saved note, with that note.
    expect(social().getByLabelText("What is the post about?")).toHaveValue("open_house");
    fireEvent.click(social().getByRole("button", { name: "Make a picture post" }));
    expect(social().getByLabelText("What is the picture about?")).toHaveValue("price_change");
    expect(social().getByLabelText("The new price")).toHaveValue("Now only $389,000");
    // A photo chosen and a line typed stay when the occasion above changes.
    fireEvent.click(social().getByRole("radio", { name: "Photo 2" }));
    fireEvent.change(social().getByLabelText("The new price"), { target: { value: "Now $385,000" } });
    fireEvent.change(social().getByLabelText("What is the post about?"), { target: { value: "price_change" } });
    fireEvent.change(social().getByLabelText("What is the post about?"), { target: { value: "open_house" } });
    expect(social().getByLabelText("The new price")).toHaveValue("Now $385,000");
    expect(social().getByRole("radio", { name: "Photo 2" })).toBeChecked();
    // The price link followed with the maker already open: it starts again, on Price change.
    fireEvent.change(social().getByLabelText("What is the picture about?"), { target: { value: "open_house" } });
    rerender(<PropertyWorkspace id={"p1" as never} show="social" forPriceChange />);
    expect(social().getByLabelText("What is the post about?")).toHaveValue("price_change");
    expect(social().getByLabelText("What is the picture about?")).toHaveValue("price_change");
    expect(social().getByLabelText("The new price")).toHaveValue("Now only $389,000");
    expect(social().getByRole("radio", { name: "Photo 1" })).toBeChecked();
  });

  it("writes social posts with the agent's choices, and needs the open house time", async () => {
    const { toast } = await import("sonner");
    const base = workspace() as unknown as { property: Record<string, unknown>; assistant: Record<string, unknown> };
    state.workspace = {
      ...base,
      property: { ...base.property, description: "A canal-front home." },
      assistant: { ...base.assistant, configured: true, socialEstimateUsd: 0.04 },
    };
    const choices = { tone: "plain", length: "medium", showPrice: true, emoji: false };
    state.social = { choices, reviseEstimateUsd: 0.02, posts: [] };
    state.results["propertyAssistantActions:draftSocialPosts"] = { ok: true, costUsd: 0.03 };
    render(<PropertyWorkspace id={"p1" as never} />);
    // Marketing writes the launch posts and nothing else.
    look("marketing");
    tool("Social posts");
    const launch = within(screen.getByRole("region", { name: "Social posts" }));
    expect(launch.getByText("Just listed posts")).toBeInTheDocument();
    expect(launch.queryByLabelText("What is the post about?")).not.toBeInTheDocument();
    // The box's label already says it is optional; the line under it does not say so again.
    expect(document.getElementById(launch.getByLabelText("Details (optional)").getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Anything to mention?",
    );
    // Emoji start off, the price starts shown.
    expect(launch.getByLabelText("Emoji")).toHaveValue("no");
    expect(launch.getByLabelText("Price")).toHaveValue("show");
    // The choices are tucked away, with what they are set to on the line that opens them.
    expect(launch.getByText(/plain, medium, price shown, no emoji/)).toBeInTheDocument();
    look("live", "social");
    const social = within(screen.getByRole("region", { name: "Social posts" }));
    expect(within(social.getByLabelText("What is the post about?")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Open house", "Price change"]);
    fireEvent.click(social.getByRole("button", { name: "Write the posts for about $0.04" }));
    expect(toast.error).toHaveBeenCalledWith("Type the open house day and time first.");
    expect(state.calls).toEqual([]);
    // E-c: no grey text in the box; the hint is a line under it.
    expect(social.getByLabelText("Details")).not.toHaveAttribute("placeholder");
    expect(document.getElementById(social.getByLabelText("Details").getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Day and time, for example: Saturday 14 June, 1 to 4 pm",
    );
    fireEvent.change(social.getByLabelText("Details"), { target: { value: "Saturday 1 to 4 pm" } });
    fireEvent.change(social.getByLabelText("Tone"), { target: { value: "upbeat" } });
    fireEvent.change(social.getByLabelText("Length"), { target: { value: "short" } });
    fireEvent.change(social.getByLabelText("Price"), { target: { value: "hide" } });
    // An open house post is there to prompt a visit, unless the agent says otherwise.
    expect(social.getByLabelText("Why are you posting?")).toHaveValue("prompt");
    fireEvent.change(social.getByLabelText("Why are you posting?"), { target: { value: "engage" } });
    fireEvent.click(social.getByRole("button", { name: "Write the posts for about $0.04" }));
    await waitFor(() => expect(state.calls).toEqual([
      {
        name: "propertyAssistantActions:draftSocialPosts",
        args: {
          propertyId: "p1", occasion: "open_house", note: "Saturday 1 to 4 pm",
          choices: { tone: "upbeat", length: "short", showPrice: false, emoji: false },
          purpose: "engage",
        },
      },
    ]));
    // A price change post is about the price: the switch is on and cannot be turned off.
    fireEvent.change(social.getByLabelText("What is the post about?"), { target: { value: "price_change" } });
    expect(social.getByLabelText("Price")).toHaveValue("show");
    expect(social.getByLabelText("Price")).toBeDisabled();
  });

  it("keeps Facebook and Instagram apart: each has its own tab, format, edit, change box and undo", async () => {
    const { toast } = await import("sonner");
    const base = workspace({ stage: "live" }) as unknown as { property: Record<string, unknown>; assistant: Record<string, unknown>; video: Record<string, unknown> };
    state.workspace = {
      ...base,
      property: { ...base.property, description: "A canal-front home." },
      assistant: { ...base.assistant, configured: true, socialEstimateUsd: 0.04 },
      video: { ...base.video, reels: [{ label: "Inside", seconds: 15, url: "https://files.example/reel.mp4" }] },
    };
    const post = (occasion: string, platform: string, text: string, canUndo = false) => ({ occasion, platform, text, note: "Saturday 1 to 4 pm", purpose: "prompt", canUndo, updatedAt: 1 });
    state.social = {
      choices: { tone: "plain", length: "medium", showPrice: true, emoji: false },
      reviseEstimateUsd: 0.02,
      posts: [
        post("just_listed", "facebook", "Launch Facebook text"),
        post("open_house", "facebook", "Facebook text"),
        post("open_house", "instagram", "Instagram text", true),
        post("open_house", "short", "Short text"),
      ],
    };
    state.results["propertySocial:saveEdit"] = { ok: true };
    state.results["propertySocial:undo"] = { ok: true };
    state.results["propertyAssistantActions:reviseSocialPost"] = { ok: true, costUsd: 0.01 };
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PropertyWorkspace id={"p1" as never} show="social" />);
    const social = within(screen.getByRole("region", { name: "Social posts" }));

    // The open house posts, with the details they were written from. The launch posts stay in Marketing.
    expect(social.getByLabelText("Details")).toHaveValue("Saturday 1 to 4 pm");
    expect(social.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Facebook", "Instagram", "Short post or text"]);
    expect(social.getByRole("tab", { name: "Facebook" })).toHaveAttribute("aria-selected", "true");
    // A post starts as two lines with Copy and a note of what to look at; the rest opens when asked for.
    expect(social.queryByLabelText("Facebook post")).not.toBeInTheDocument();
    expect(social.getByText("Facebook text")).toBeInTheDocument();
    expect(social.getByText("2 to look at before you post")).toBeInTheDocument();
    expect(social.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Read or change it" }));
    expect(social.getByLabelText("Facebook post")).toHaveValue("Facebook text");
    expect(social.queryByDisplayValue("Instagram text")).not.toBeInTheDocument();
    expect(social.queryByDisplayValue("Launch Facebook text")).not.toBeInTheDocument();
    expect(social.getByText(/No hashtags\. Web links can be clicked on Facebook/)).toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Facebook text"));
    // The check follows the reason the post was written for, and changes as the agent types.
    const check = () => within(social.getByText("Check before you post: a post to prompt").parentElement as HTMLElement);
    expect(check().getAllByText("To fix:", { selector: ".sr-only" }).map((mark) => mark.nextElementSibling?.textContent)).toEqual(["Asks for one thing", "Broken into short paragraphs"]);
    // The assistant can put right what the check found, at the price on the button.
    state.results["propertyAssistantActions:reviseSocialPost"] = { ok: true, costUsd: 0.01 };
    const before = state.calls.length;
    fireEvent.click(social.getByRole("button", { name: "Fix these for me for about $0.02" }));
    await waitFor(() => expect(state.calls.slice(before)).toEqual([{
      name: "propertyAssistantActions:reviseSocialPost",
      args: {
        propertyId: "p1", occasion: "open_house", platform: "facebook",
        instruction: "Change as little as you can. Say the one thing to do: message you, come on Saturday, book a showing. Split it into two short paragraphs.",
      },
    }]));
    state.calls.length = before;
    await waitFor(() => expect(social.getByRole("button", { name: "Fix these for me for about $0.02" })).toBeEnabled());
    fireEvent.change(social.getByLabelText("Facebook post"), { target: { value: "Open house on Saturday.\n\nCome by from 1 to 4 pm." } });
    expect(check().getByText("Everything on this list is in place.")).toBeInTheDocument();
    fireEvent.change(social.getByLabelText("Facebook post"), { target: { value: "Facebook text" } });

    // Instagram: its own format, its own words, and the reels already made for the house.
    fireEvent.click(social.getByRole("tab", { name: "Instagram" }));
    const caption = social.getByLabelText("Instagram post");
    expect(caption).toHaveValue("Instagram text");
    expect(social.getByText(/hashtags on the last line/)).toBeInTheDocument();
    expect(social.getByText("14 of 2,200 characters")).toBeInTheDocument();
    // A reel that has been made can be watched and downloaded, in one place.
    expect(social.getByLabelText("Reel 1")).toHaveAttribute("src", "https://files.example/reel.mp4");
    expect(within(social.getByRole("heading", { name: "Your reels" }).parentElement as HTMLElement).getByText("Inside")).toBeInTheDocument();
    expect(social.getByRole("link", { name: "Download" })).toHaveAttribute("href", "https://files.example/reel.mp4");
    expect(social.getByRole("button", { name: "Make the picture" })).toBeInTheDocument();

    // Undo is offered until the agent starts typing; then their own words are saved first.
    fireEvent.click(social.getByRole("button", { name: "Undo the last change" }));
    await waitFor(() => expect(state.calls).toEqual([
      { name: "propertySocial:undo", args: { propertyId: "p1", occasion: "open_house", platform: "instagram" } },
    ]));
    fireEvent.change(caption, { target: { value: "My own caption" } });
    expect(social.queryByRole("button", { name: "Undo the last change" })).not.toBeInTheDocument();
    expect(social.getByRole("button", { name: "Change it for about $0.02" })).toBeDisabled();
    fireEvent.click(social.getByRole("button", { name: "Save my changes" }));
    await waitFor(() => expect(state.calls[1]).toEqual({
      name: "propertySocial:saveEdit",
      args: { propertyId: "p1", occasion: "open_house", platform: "instagram", text: "My own caption" },
    }));
    // Too long for Instagram: said plainly, and it cannot be saved.
    fireEvent.change(caption, { target: { value: "x".repeat(2201) } });
    expect(social.getByText(/Too long for Instagram/)).toBeInTheDocument();
    expect(social.getByRole("button", { name: "Save my changes" })).toBeDisabled();

    // Asking the assistant for a change touches only the post on this tab.
    fireEvent.click(social.getByRole("tab", { name: "Short post or text" }));
    expect(social.queryByText("What to post with it")).not.toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Change it for about $0.02" }));
    expect(toast.error).toHaveBeenCalledWith("Type the change you want first.");
    fireEvent.change(social.getByLabelText("Or pick a common change"), { target: { value: "Make it shorter" } });
    expect(social.getByLabelText("Tell the assistant what to change in the short post")).toHaveValue("Make it shorter");
    expect(social.getByLabelText("Tell the assistant what to change in the short post")).not.toHaveAttribute("placeholder");
    expect(social.getByText("For example: lead with the pool")).toHaveAttribute("id", "social-change-hint");
    fireEvent.click(social.getByRole("button", { name: "Change it for about $0.02" }));
    await waitFor(() => expect(state.calls[2]).toEqual({
      name: "propertyAssistantActions:reviseSocialPost",
      args: { propertyId: "p1", occasion: "open_house", platform: "short", instruction: "Make it shorter" },
    }));
  });

  it("has a Make a picture post button and a reel maker: suggested shots, a check, music, a free reel, and one shot filmed again at its price", async () => {
    const { toast } = await import("sonner");
    const base = workspace({ stage: "marketing" }) as unknown as { property: Record<string, unknown>; assistant: Record<string, unknown>; video: Record<string, unknown> };
    const show = (video: Record<string, unknown>) => {
      cleanup();
      state.workspace = { ...base, assistant: { ...base.assistant, configured: true, socialEstimateUsd: 0.04 }, video: { ...base.video, ...video } };
      render(<PropertyWorkspace id={"p1" as never} />);
      tool("Social posts");
      return within(screen.getByRole("region", { name: "Social posts" }));
    };
    state.social = { choices: { tone: "plain", length: "medium", showPrice: true, emoji: false }, reviseEstimateUsd: 0.02, posts: [] };

    // No film yet: the button is there and says what comes first. Nothing is asked of the video maker.
    let social = show({ connected: true });
    // The picture maker is in one place, and stays shut until it is asked for.
    expect(screen.queryByRole("heading", { name: "Picture posts" })).not.toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Make a picture post" }));
    expect(social.getByRole("heading", { name: "Picture posts" })).toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Close the picture maker" }));
    expect(screen.queryByRole("heading", { name: "Picture posts" })).not.toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Make a reel" }));
    expect(social.getByText(/the video comes first/)).toBeInTheDocument();
    expect(state.calls).toEqual([]);

    const shot = (id: string, number: number, room: string, more: Record<string, unknown>) => ({
      id, number, photo: `listing-0${number}.jpg`, photoUrl: null, againUsd: 0, room, inside: true, weak: false, suggested: false, why: "", ...more,
    });
    state.results["propertyReelActions:view"] = {
      ok: true, busy: false, making: false, doing: "", why: "", ranked: true,
      shots: [
        shot("s01", 1, "Front of house", { inside: false, suggested: true, why: "opens the reel", againUsd: 1.12, photoUrl: "https://files.example/1.jpg" }),
        shot("s02", 2, "Kitchen", { suggested: true, why: "best kitchen shot (must-see room)", againUsd: 0.69 }),
        shot("s04", 3, "Guest bath 3", { weak: true, why: "left out: never on its own" }),
        shot("s05", 4, "Living room", { suggested: true, why: "best living room shot (must-see room)" }),
      ],
      reels: [{ number: 1, label: "The tour", chosen: [], music: "deep-house" }, { number: 2, label: "Inside", chosen: ["s02", "s04"], music: "piano-pop" }, { number: 3, label: "Outside", chosen: [], music: "tropical-house" }],
      tracks: [{ name: "deep-house", words: "Luxury deep house" }, { name: "piano-pop", words: "Bright piano pop" }],
    };
    state.results["propertyReelActions:make"] = { ok: true };
    state.results["propertyVideoStudioActions:remakeScenes"] = { ok: true };
    social = show({ connected: true, filmUrl: "https://files.example/film.mp4", reels: [{ label: "The tour", seconds: 14, url: "https://files.example/reel-1.mp4" }] });
    state.calls = [];
    fireEvent.click(social.getByRole("button", { name: "Make a reel" }));
    await waitFor(() => expect(social.getByLabelText("Shot 1")).toBeInTheDocument());
    // A launch post is there to engage: a reel of about 20 seconds, which wants seven shots.
    expect(state.calls[0]).toEqual({ name: "propertyReelActions:view", args: { propertyId: "p1", count: 7 } });
    expect(social.getByLabelText("How long?")).toHaveValue("20");
    expect(social.getByLabelText("Reel 1 as it is now")).toHaveAttribute("src", "https://files.example/reel-1.mp4");

    // The suggested shots start ticked, each with its room and the reason.
    expect(social.getByText(/Suggested for a post to engage:/).parentElement).toHaveTextContent("3 shots");
    expect(social.getByLabelText("Shot 1")).toBeChecked();
    expect(social.getByLabelText("Shot 3")).not.toBeChecked();
    expect(social.getByText("Suggested: best kitchen shot (must-see room)")).toBeInTheDocument();
    expect(social.getByText("Not suggested: never on its own")).toBeInTheDocument();
    expect(social.queryByRole("button", { name: "Use the suggested shots" })).not.toBeInTheDocument();

    // The check says what to fix as the ticks change.
    const check = () => within(social.getByText("Check before you make it: a reel to engage").parentElement as HTMLElement);
    const fixes = () => check().getAllByText("To fix:", { selector: ".sr-only" }).map((mark) => mark.nextElementSibling?.textContent);
    expect(fixes()).toEqual(["About 7 shots"]);
    fireEvent.click(social.getByLabelText("Shot 3"));
    fireEvent.click(social.getByLabelText("Shot 1"));
    expect(fixes()).toEqual(["Opens on the film’s first shot", "About 7 shots", "No room that rarely helps"]);
    expect(check().getByText(/Shot 3 is guest bath 3/)).toBeInTheDocument();
    fireEvent.click(social.getByRole("button", { name: "Use the suggested shots" }));
    expect(fixes()).toEqual(["About 7 shots"]);

    // Music: the reel's own track, or another from the library. The reel is made in the film's order.
    expect(social.getByLabelText("Music for reel 1")).toHaveValue("deep-house");
    fireEvent.change(social.getByLabelText("Music for reel 1"), { target: { value: "piano-pop" } });
    fireEvent.click(social.getByLabelText("Shot 4"));
    fireEvent.click(social.getByLabelText("Shot 4"));
    state.calls = [];
    fireEvent.click(social.getByRole("button", { name: "Make reel 1 from these shots (free)" }));
    await waitFor(() => expect(state.calls[0]).toEqual({
      name: "propertyReelActions:make", // The graphics are filled in from the kind of post and the reason for it: a launch post to engage.
      args: {
        propertyId: "p1", reel: 1, shots: ["s01", "s02", "s05"], music: "piano-pop", seconds: 20,
        graphics: expect.objectContaining({ banner: "Just listed", hook: "Which room would you pick?", rooms: true, bar: true }),
      },
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Making reel 1 from your 3 shots. It takes a few minutes and costs nothing."));

    // Reel 2 already has the agent's choice, and can be handed back to the video maker.
    fireEvent.change(social.getByLabelText("Which reel?"), { target: { value: "2" } });
    expect(social.getByLabelText("Shot 2")).toBeChecked();
    expect(social.getByLabelText("Shot 3")).toBeChecked();
    expect(social.getByLabelText("Shot 1")).not.toBeChecked();
    expect(social.getByLabelText("Music for reel 2")).toHaveValue("piano-pop");
    await waitFor(() => expect(social.getByRole("button", { name: "Let the video maker choose again" })).toBeEnabled());
    state.calls = [];
    fireEvent.click(social.getByRole("button", { name: "Let the video maker choose again" }));
    await waitFor(() => expect(state.calls[0]).toEqual({ name: "propertyReelActions:make", args: expect.objectContaining({ propertyId: "p1", reel: 2, shots: [], seconds: 20 }) }));

    // Filming a shot again costs money: the price is on the button, and it asks once more before spending.
    expect(social.queryByRole("button", { name: /Film shot 3 again/ })).not.toBeInTheDocument();
    await waitFor(() => expect(social.getByRole("button", { name: "Film shot 1 again for about $1.12" })).toBeEnabled());
    const filmed = () => state.calls.filter((call) => call.name === "propertyVideoStudioActions:remakeScenes");
    fireEvent.click(social.getByRole("button", { name: "Film shot 1 again for about $1.12" }));
    expect(filmed()).toEqual([]);
    fireEvent.click(social.getByRole("button", { name: "Yes, film it again for about $1.12" }));
    await waitFor(() => expect(filmed()).toEqual([{
      name: "propertyVideoStudioActions:remakeScenes", args: { propertyId: "p1", photos: ["listing-01.jpg"], shownUsd: 1.12 },
    }]));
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
    // The phone reels live under Social posts, not under the film.
    expect(section.queryByRole("link", { name: /Phone reel/ })).toBeNull();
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
    tool("Description");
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

describe("A5: the photos on every stage", () => {
  const sevenPhotos = (stage: string, property: Record<string, unknown> = {}) => {
    const base = workspace({ stage, photoCount: 7, photosReadCount: 0, ...property });
    return {
      ...base,
      photos: Array.from({ length: 7 }, (_, at) => ({ _id: `ph${at}`, position: at, url: `https://files.test/${at}.jpg` })),
    };
  };
  const strip = () => screen.queryByRole("link", { name: "Open photos" });
  const STRIP = { name: "This property's photos" };

  it("past Prep, a small strip: at most 6 photos in one row (3 on a phone), the count, and a link that opens the photo tool", () => {
    state.workspace = sevenPhotos("live");
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    const shown = within(screen.getByRole("region", STRIP)).getAllByRole("img");
    expect(shown.map((photo) => photo.getAttribute("alt"))).toEqual(["Photo 1", "Photo 2", "Photo 3", "Photo 4", "Photo 5", "Photo 6"]);
    expect(shown.map((photo) => photo.closest("li")?.classList.contains("hidden"))).toEqual([false, false, false, true, true, true]);
    // No small copy here (older photos have none): the photo itself.
    expect(shown[0]).toHaveAttribute("src", "https://files.test/0.jpg");
    expect(screen.getByText("7 photos")).toBeInTheDocument();
    // It sits just above the tools row.
    expect(screen.getByRole("region", STRIP).nextElementSibling).toBe(document.getElementById("tools"));
    // The photo tool itself is not on screen.
    expect(screen.queryByRole("region", { name: "Photos" })).not.toBeInTheDocument();
    fireEvent.click(strip()!);
    expect(state.push).toHaveBeenCalledWith("/dashboard/properties/p1?show=photos", { scroll: false });
  });

  it("draws the small copy where there is one, and names each photo as the Photos tool does", () => {
    const base = sevenPhotos("live");
    state.workspace = {
      ...base,
      photos: [
        { ...base.photos[0], caption: "Front of the house", smallUrl: "https://files.test/0-small.jpg" },
        { ...base.photos[1], reading: { roomType: "Kitchen" }, smallUrl: "https://files.test/1-small.jpg" },
        ...base.photos.slice(2),
      ],
    };
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    const shown = within(screen.getByRole("region", STRIP)).getAllByRole("img");
    expect(shown.slice(0, 3).map((photo) => [photo.getAttribute("alt"), photo.getAttribute("src")])).toEqual([
      ["Front of the house", "https://files.test/0-small.jpg"],
      ["Kitchen", "https://files.test/1-small.jpg"],
      ["Photo 3", "https://files.test/2.jpg"],
    ]);
  });

  it("with Photos open past Prep and no row of tools, one link goes back to the stage's own tools, named; on Closed it closes", () => {
    for (const [stage, words] of [
      ["live", "Back to Showings, Net sheet, Offers and Open house"],
      ["under_contract", "Back to Net sheet"],
      ["closed", "Close photos"],
    ] as const) {
      cleanup();
      state.push.mockClear();
      state.workspace = sevenPhotos(stage);
      render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
      fireEvent.click(screen.getByRole("link", { name: words }));
      expect(state.push).toHaveBeenCalledWith("/dashboard/properties/p1", { scroll: false });
    }
    // Not there when the stage's tools are already in view.
    cleanup();
    state.workspace = sevenPhotos("live");
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.queryByRole("link", { name: /^Back to / })).not.toBeInTheDocument();
    // On Marketing the row stays, with Photos in it, so no link is needed.
    cleanup();
    state.workspace = sevenPhotos("marketing");
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
    expect(screen.getByRole("group", { name: "Tools for this stage" })).toHaveTextContent("Promo video");
    expect(screen.queryByRole("link", { name: /^Back to |^Close photos$/ })).not.toBeInTheDocument();
  });

  it("is not on Prep, where Photos is a tool of its own", () => {
    state.workspace = sevenPhotos("prep");
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(strip()).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Photos/ })).toBeInTheDocument();
  });

  it("with no photos says so, with a link to add them for those who can, and nothing to press for a viewer", () => {
    state.workspace = workspace({ stage: "closed" });
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByRole("region", STRIP)).toHaveTextContent("No photos yet. Add photos");
    fireEvent.click(screen.getByRole("link", { name: "Add photos" }));
    expect(state.push).toHaveBeenCalledWith("/dashboard/properties/p1?show=photos", { scroll: false });
    cleanup();
    state.role = "viewer";
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(screen.getByRole("region", STRIP)).toHaveTextContent(/^No photos yet\.$/);
    expect(screen.queryByRole("link", { name: "Add photos" })).not.toBeInTheDocument();
  });

  it("?show=photos on Live, Under contract and Closed opens the whole photo tool, and the strip steps aside", () => {
    for (const stage of ["live", "under_contract", "closed"]) {
      cleanup();
      state.workspace = sevenPhotos(stage);
      render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
      expect(strip()).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: /Photos/ })).toBeInTheDocument();
      expect(screen.getByText(/7 of \d+\. The first photo is the cover\./)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add photos" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Replace all photos" })).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /Move .* (earlier|later)|Delete/ }).length).toBeGreaterThan(0);
    }
  });

  it("on Live with a promo video, replacing them all is refused just as on Prep", () => {
    state.workspace = sevenPhotos("live", { video: { state: "ready" } });
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
    expect(screen.queryByRole("button", { name: "Replace all photos" })).not.toBeInTheDocument();
    expect(screen.getByText("This property's promo video was made from these photos, so they cannot all be replaced at once.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add photos" })).toBeInTheDocument();
  });

  it("a viewer can open the photos on Live and see them, with nothing to change", () => {
    state.role = "viewer";
    state.workspace = sevenPhotos("live");
    render(<PropertyWorkspace id={"p1" as Id<"properties">} />);
    expect(strip()).toBeInTheDocument();
    cleanup();
    render(<PropertyWorkspace id={"p1" as Id<"properties">} show="photos" />);
    expect(screen.getByText(/7 of \d+\. The first photo is the cover\./)).toBeInTheDocument();
    for (const name of ["Add photos", "Replace all photos"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
  });
});
